from django.db.models import Q, Sum
from django.db.models.functions import TruncMonth
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.core.roles import Role
from apps.core.viewsets import FarmScopedViewSet

from .models import Transaction
from .serializers import TransactionSerializer


class TransactionViewSet(FarmScopedViewSet):
    serializer_class = TransactionSerializer
    queryset = Transaction.objects.select_related("batch", "employee")
    batch_field = "batch"
    write_role = Role.MANAGER

    def get_queryset(self):
        # Montants visibles uniquement des membres ayant l'accès aux finances
        return super().get_queryset().filter(farm__organization_id__in=self.scope.finance_orgs())

    def check_role(self, farm, required, batch=None):
        super().check_role(farm, required, batch)
        if not self.scope.can_finance(farm.organization_id):
            raise PermissionDenied("Votre accès ne comprend pas les finances.")
    filterset_fields = {"kind": ["exact"], "category": ["exact"], "batch": ["exact"], "date": ["gte", "lte"]}
    search_fields = ["label", "counterparty", "reference"]
    ordering_fields = ["date", "amount"]

    def perform_update(self, serializer):
        tx = serializer.instance
        if tx.is_automatic:
            raise ValidationError({"detail": f"Opération automatique ({tx.get_origin_display().lower()}) : "
                                             "modifiez-la depuis sa source."})
        data = serializer.validated_data
        if tx.animals_out and (data.get("batch", tx.batch) != tx.batch or data.get("kind", tx.kind) != tx.kind):
            raise ValidationError({"detail": (
                "Vente d'animaux : le lot et le sens ne peuvent pas changer. Supprimez la vente pour la refaire."
            )})
        super().perform_update(serializer)

    def perform_destroy(self, instance):
        if instance.is_automatic:
            raise ValidationError({"detail": f"Opération automatique ({instance.get_origin_display().lower()}) : "
                                             "supprimez ou modifiez sa source."})
        super().perform_destroy(instance)

    @action(detail=False, methods=["get"])
    def summary(self, request):
        qs = self.filter_queryset(self.get_queryset())
        income = Sum("amount", filter=Q(kind=Transaction.Kind.INCOME))
        expense = Sum("amount", filter=Q(kind=Transaction.Kind.EXPENSE))
        totals = qs.aggregate(income=income, expense=expense)
        totals = {k: float(v or 0) for k, v in totals.items()}
        monthly = (
            qs.annotate(month=TruncMonth("date")).values("month")
            .annotate(income=income, expense=expense).order_by("month")
        )
        by_category = qs.values("kind", "category").annotate(total=Sum("amount")).order_by("-total")
        labels = dict(Transaction.Category.choices)
        return Response({
            "income": totals["income"],
            "expense": totals["expense"],
            "margin": totals["income"] - totals["expense"],
            "monthly": [
                {"month": row["month"].strftime("%Y-%m"), "income": float(row["income"] or 0),
                 "expense": float(row["expense"] or 0)}
                for row in monthly
            ],
            "by_category": [
                {"kind": row["kind"], "category": row["category"], "label": labels[row["category"]],
                 "total": float(row["total"])}
                for row in by_category
            ],
        })
