from decimal import ROUND_DOWN, Decimal

from django.db import transaction
from django.db.models import Max, Sum
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.core import audit
from apps.core.models import AuditLog
from apps.core.roles import Role
from apps.core.viewsets import FarmScopedViewSet
from apps.finance.models import Transaction
from apps.finance.serializers import TransactionSerializer
from apps.livestock.models import Batch

from .models import Employee
from .serializers import EmployeeSerializer, PaySerializer


class EmployeeViewSet(FarmScopedViewSet):
    """Personnel : données salariales réservées aux propriétaires et gestionnaires."""

    serializer_class = EmployeeSerializer
    queryset = Employee.objects.prefetch_related("batches")
    write_role = Role.MANAGER
    filterset_fields = ["is_active", "pay_basis"]
    search_fields = ["first_name", "last_name", "position"]

    def get_queryset(self):
        from apps.farms.models import Farm

        managed = [org for org, a in self.scope.orgs.items() if a.role in (Role.OWNER, Role.MANAGER) and a.finance]
        full_farms = Farm.objects.filter(self.scope.full_farms_q()).values("id")
        return (
            super().get_queryset().filter(farm__organization_id__in=managed, farm__in=full_farms)
            .annotate(total_paid=Sum("payments__amount"), last_paid=Max("payments__date"))
            .order_by("-is_active", "first_name", "last_name")
        )

    @action(detail=True, methods=["post"])
    def pay(self, request, pk=None):
        """Enregistre une paye : dépense « main-d'œuvre », répartie sur les lots suivis ou sur la ferme."""
        employee = self.get_object()
        self.check_role(employee.farm, Role.MANAGER)
        serializer = PaySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        amount = data.get("amount")
        if amount is None:
            if employee.pay_basis == Employee.PayBasis.DAILY:
                if not data.get("days"):
                    raise ValidationError({"days": "Indiquez le nombre de jours travaillés."})
                amount = employee.pay_rate * data["days"]
            else:
                amount = employee.pay_rate
        amount = Decimal(amount).quantize(Decimal("0.01"))
        if amount <= 0:
            raise ValidationError({"amount": "Montant nul."})

        targets: list[Batch | None] = [None]
        if data["allocation"] == "batches":
            targets = list(employee.batches.filter(status=Batch.Status.ACTIVE).order_by("code"))
            if not targets:
                raise ValidationError({"allocation": "Ce salarié ne suit aucun lot en cours : imputez à la ferme."})

        # Parts égales ; l'arrondi est reporté sur la dernière part
        share = (amount / len(targets)).quantize(Decimal("0.01"), rounding=ROUND_DOWN)
        shares = [share] * (len(targets) - 1) + [amount - share * (len(targets) - 1)]
        days = f" · {data['days'].normalize():f} j" if data.get("days") else ""
        created = []
        with transaction.atomic():
            for batch, part in zip(targets, shares, strict=True):
                tx = Transaction.objects.create(
                    farm=employee.farm, batch=batch, date=data["date"], kind=Transaction.Kind.EXPENSE,
                    category=Transaction.Category.LABOR, amount=part, employee=employee,
                    label=f"Salaire {employee} — {data['period']}{days}", counterparty=str(employee),
                    created_by=request.user,
                )
                audit.record(user=request.user, action=AuditLog.Action.CREATE, instance=tx, farm=employee.farm,
                             changes=audit.snapshot(tx))
                created.append(tx)
        return Response(TransactionSerializer(created, many=True).data, status=201)
