from django.db import transaction
from django.db.models import Q, Sum
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.core import audit
from apps.core.models import AuditLog
from apps.core.roles import Role
from apps.core.viewsets import FarmScopedViewSet
from apps.finance.models import Transaction

from . import services
from .models import StockItem, StockMovement
from .serializers import StockItemSerializer, StockMovementSerializer

EXPENSE_CATEGORY = {
    StockItem.Category.FEED: Transaction.Category.FEED,
    StockItem.Category.SUPPLEMENT: Transaction.Category.FEED,
    StockItem.Category.MEDICINE: Transaction.Category.HEALTH,
    StockItem.Category.VACCINE: Transaction.Category.HEALTH,
    StockItem.Category.EQUIPMENT: Transaction.Category.EQUIPMENT,
}


class StockItemViewSet(FarmScopedViewSet):
    serializer_class = StockItemSerializer
    queryset = StockItem.objects.all()
    write_role = Role.MANAGER
    filterset_fields = ["category", "is_active"]
    search_fields = ["name", "supplier"]
    ordering_fields = ["name", "quantity"]

    def perform_create(self, serializer):
        initial_qty = serializer.validated_data.pop("initial_quantity", None)
        initial_cost = serializer.validated_data.pop("initial_unit_cost", None)
        serializer.validated_data.pop("set_unit_cost", None)
        with transaction.atomic():
            super().perform_create(serializer)
            if initial_qty:
                services.create_movement(
                    item=serializer.instance, kind=StockMovement.Kind.IN, quantity=initial_qty,
                    date=serializer.instance.created_at.date(), unit_cost=initial_cost,
                    reason="Stock initial", user=self.request.user,
                )
                serializer.instance.refresh_from_db()

    def get_queryset(self):
        unpriced = Sum("movements__delta", filter=Q(
            movements__kind__in=[StockMovement.Kind.OUT, StockMovement.Kind.LOSS]
        ) & (Q(movements__unit_cost__isnull=True) | Q(movements__unit_cost=0)))
        return super().get_queryset().annotate(unpriced_total=unpriced).order_by("name")

    def perform_update(self, serializer):
        serializer.validated_data.pop("initial_quantity", None)
        serializer.validated_data.pop("initial_unit_cost", None)
        unit_cost = serializer.validated_data.pop("set_unit_cost", None)
        with transaction.atomic():
            super().perform_update(serializer)
            if unit_cost is not None:
                services.set_unit_cost(serializer.instance, unit_cost, user=self.request.user)
                serializer.instance.refresh_from_db()
                serializer.instance.unpriced_total = None  # recalculé après revalorisation


class StockMovementViewSet(FarmScopedViewSet):
    http_method_names = ["get", "post", "delete", "head", "options"]
    serializer_class = StockMovementSerializer
    queryset = StockMovement.objects.select_related("item", "batch", "created_by")
    farm_field = "item__farm"
    batch_field = "batch"
    filterset_fields = {"item": ["exact"], "kind": ["exact"], "batch": ["exact"], "date": ["gte", "lte"],
                        "item__category": ["exact"]}
    search_fields = ["item__name", "reason", "reference"]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        item = data.pop("item")
        self.check_role(item.farm, Role.WORKER, data.get("batch"))
        record_expense = data.pop("record_expense", False)
        with transaction.atomic():
            movement = services.create_movement(item=item, user=request.user, **data)
            if record_expense:
                Transaction.objects.create(
                    origin=Transaction.Origin.STOCK_PURCHASE,
                    farm=item.farm, date=movement.date, kind=Transaction.Kind.EXPENSE,
                    category=EXPENSE_CATEGORY.get(item.category, Transaction.Category.SUPPLIES),
                    label=f"Achat {item.name}", amount=round(movement.quantity * movement.unit_cost, 2),
                    quantity=movement.quantity, reference=movement.reference, stock_movement=movement,
                    counterparty=item.supplier, created_by=request.user,
                )
            audit.record(user=request.user, action=AuditLog.Action.CREATE, instance=movement, farm=item.farm,
                         changes=audit.snapshot(movement))
        return Response(self.get_serializer(movement).data, status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance):
        self.check_role(instance.item.farm, Role.MANAGER, instance.batch)
        if instance.daily_log_id or instance.health_event_id:
            raise ValidationError({"detail": "Mouvement automatique : modifiez la saisie d'origine."})
        with transaction.atomic():
            audit.record(user=self.request.user, action=AuditLog.Action.DELETE, instance=instance,
                         farm=instance.item.farm, changes=audit.snapshot(instance))
            services.cancel_movement(instance)
