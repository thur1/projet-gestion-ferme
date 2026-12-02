from django.db import transaction
from django.db.models import Max, OuterRef, Subquery
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.core import audit
from apps.core.models import AuditLog
from apps.core.roles import Role
from apps.core.viewsets import FarmScopedViewSet
from apps.finance.models import Transaction
from apps.inventory.services import sync_consumption

from .models import Batch, DailyLog, HealthEvent, ReproductionEvent, Species, withdrawal_blocking
from .serializers import (
    BatchCloseSerializer,
    BatchSaleSerializer,
    BatchSerializer,
    DailyLogSerializer,
    HealthEventSerializer,
    ReproductionEventSerializer,
    SpeciesSerializer,
)


class SpeciesViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = SpeciesSerializer
    queryset = Species.objects.all()
    pagination_class = None
    filterset_fields = ["category", "production"]


class BatchViewSet(FarmScopedViewSet):
    serializer_class = BatchSerializer
    queryset = Batch.objects.all()
    batch_field = "self"
    write_role = Role.MANAGER
    filterset_fields = ["status", "species", "building", "species__category"]
    search_fields = ["code", "name", "breed"]
    ordering_fields = ["start_date", "code", "current_count"]

    def perform_create(self, serializer):
        purchase_cost = serializer.validated_data.pop("purchase_cost", None)
        with transaction.atomic():
            super().perform_create(serializer)
            batch = serializer.instance
            if purchase_cost:
                Transaction.objects.create(
                    farm=batch.farm, batch=batch, date=batch.start_date, kind=Transaction.Kind.EXPENSE,
                    category=Transaction.Category.ANIMALS, label=f"Achat des animaux — lot {batch.code}",
                    amount=purchase_cost, quantity=batch.initial_count, created_by=self.request.user,
                )

    def perform_update(self, serializer):
        serializer.validated_data.pop("purchase_cost", None)
        super().perform_update(serializer)

    def get_queryset(self):
        last_log = DailyLog.objects.filter(batch=OuterRef("pk")).order_by("-date").values("date")[:1]
        return (
            super().get_queryset()
            .with_headcount()
            .select_related("species", "building")
            .annotate(last_log_date=Subquery(last_log))
        )

    @action(detail=True, methods=["post"])
    def sell(self, request, pk=None):
        """Vente guidée : recette imputée au lot, sortie des animaux, clôture éventuelle."""
        batch = self.get_object()
        self.check_role(batch.farm, Role.MANAGER, batch)
        if not self.scope.can_finance(batch.farm.organization_id):
            raise PermissionDenied("Votre accès ne comprend pas les finances : vente impossible.")
        serializer = BatchSaleSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if batch.status == Batch.Status.CLOSED:
            raise ValidationError({"detail": "Ce lot est clôturé."})
        if data["date"] < batch.start_date:
            raise ValidationError({"date": "Date antérieure à l'entrée du lot."})

        blocking = withdrawal_blocking(batch, data["date"])
        if blocking:
            raise ValidationError({"detail": (
                f"Vente impossible : délai d'attente en cours jusqu'au {blocking.withdrawal_end:%d/%m/%Y} "
                f"({blocking.product or blocking.title}). Les produits de ce lot ne peuvent pas être commercialisés."
            )})

        heads = int(data["quantity"]) if data["kind"] == "animals" else None
        current = Batch.objects.with_headcount().get(pk=batch.pk).current_count
        if heads is not None and heads > current:
            raise ValidationError({"quantity": f"Seuls {current} animaux sont présents dans le lot."})
        if data["close_batch"] and heads != current:
            raise ValidationError({"close_batch": "Pour clôturer, vendez tous les animaux restants."})

        labels = {"animals": "Vente d'animaux", "eggs": "Vente d'œufs", "milk": "Vente de lait", "other": "Vente"}
        notes = data["notes"]
        if data.get("avg_weight_kg"):
            notes = f"Poids vif moyen : {data['avg_weight_kg']} kg. {notes}".strip()
        with transaction.atomic():
            sale = Transaction.objects.create(
                farm=batch.farm, batch=batch, date=data["date"], kind=Transaction.Kind.INCOME,
                category=BatchSaleSerializer.KINDS[data["kind"]], label=f"{labels[data['kind']]} — lot {batch.code}",
                amount=data["amount"], quantity=data["quantity"], animals_out=heads,
                counterparty=data["counterparty"], reference=data["reference"], notes=notes,
                created_by=request.user,
            )
            audit.record(user=request.user, action=AuditLog.Action.CREATE, instance=sale, farm=batch.farm,
                         changes=audit.snapshot(sale))
            if data["close_batch"]:
                batch.status, batch.end_date = Batch.Status.CLOSED, data["date"]
                batch.closing_reason = data["closing_reason"]
                batch.save()
                audit.record(user=request.user, action=AuditLog.Action.UPDATE, instance=batch, farm=batch.farm,
                             changes={"status": {"from": "active", "to": "closed"}})
        return Response(self.get_serializer(self.get_queryset().get(pk=batch.pk)).data, status=201)

    @action(detail=True, methods=["post"])
    def close(self, request, pk=None):
        batch = self.get_object()
        self.check_role(batch.farm, Role.MANAGER, batch)
        if batch.status == Batch.Status.CLOSED:
            raise ValidationError({"detail": "Ce lot est déjà clôturé."})
        serializer = BatchCloseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if data["end_date"] < batch.start_date:
            raise ValidationError({"end_date": "Date antérieure à l'entrée du lot."})
        batch.status = Batch.Status.CLOSED
        batch.end_date = data["end_date"]
        batch.closing_reason = data["closing_reason"]
        if data.get("notes"):
            batch.notes = f"{batch.notes}\n{data['notes']}".strip()
        batch.save()
        audit.record(user=request.user, action=AuditLog.Action.UPDATE, instance=batch, farm=batch.farm,
                     changes={"status": {"from": "active", "to": "closed"}})
        return Response(self.get_serializer(self.get_queryset().get(pk=batch.pk)).data)

    @action(detail=True, methods=["post"])
    def reopen(self, request, pk=None):
        batch = self.get_object()
        self.check_role(batch.farm, Role.MANAGER, batch)
        batch.status, batch.end_date, batch.closing_reason = Batch.Status.ACTIVE, None, ""
        batch.save()
        audit.record(user=request.user, action=AuditLog.Action.UPDATE, instance=batch, farm=batch.farm,
                     changes={"status": {"from": "closed", "to": "active"}})
        return Response(self.get_serializer(self.get_queryset().get(pk=batch.pk)).data)


class DailyLogViewSet(FarmScopedViewSet):
    serializer_class = DailyLogSerializer
    queryset = DailyLog.objects.select_related("batch", "feed_item", "created_by")
    farm_field = "batch__farm"
    batch_field = "batch"
    filterset_fields = {"batch": ["exact"], "date": ["gte", "lte", "exact"]}
    ordering_fields = ["date"]

    def farm_from_data(self, data, instance=None):
        if "batch" in data:
            return data["batch"].farm
        return super().farm_from_data(data, instance)

    def _sync_stock(self, log):
        sync_consumption(
            source=log, field="daily_log", item=log.feed_item, quantity=log.feed_kg, date=log.date,
            batch=log.batch, reason=f"Consommation lot {log.batch.code}", user=self.request.user,
        )

    def perform_create(self, serializer):
        with transaction.atomic():
            super().perform_create(serializer)
            self._sync_stock(serializer.instance)

    def perform_update(self, serializer):
        with transaction.atomic():
            super().perform_update(serializer)
            self._sync_stock(serializer.instance)

    def perform_destroy(self, instance):
        with transaction.atomic():
            sync_consumption(source=instance, field="daily_log", item=None, quantity=0, date=instance.date,
                             batch=instance.batch, reason="")
            super().perform_destroy(instance)

    @action(detail=False, methods=["get"])
    def latest(self, request):
        """Dernière date saisie par lot (aide à la saisie rapide)."""
        data = self.filter_queryset(self.get_queryset()).values("batch").annotate(last=Max("date"))
        return Response({str(row["batch"]): row["last"] for row in data})


class HealthEventViewSet(FarmScopedViewSet):
    serializer_class = HealthEventSerializer
    queryset = HealthEvent.objects.select_related("batch", "stock_item", "created_by")
    batch_field = "batch"
    filterset_fields = {"kind": ["exact"], "status": ["exact"], "batch": ["exact"], "date": ["gte", "lte"]}
    search_fields = ["title", "product", "veterinarian", "notes"]
    ordering_fields = ["date"]

    def _sync_stock(self, event):
        done = event.status == HealthEvent.Status.DONE
        sync_consumption(
            source=event, field="health_event", item=event.stock_item if done else None,
            quantity=event.stock_quantity, date=event.date, batch=event.batch,
            reason=f"{event.get_kind_display()} · {event.title}", user=self.request.user,
        )

    def perform_create(self, serializer):
        with transaction.atomic():
            super().perform_create(serializer)
            self._sync_stock(serializer.instance)

    def perform_update(self, serializer):
        with transaction.atomic():
            super().perform_update(serializer)
            self._sync_stock(serializer.instance)

    def perform_destroy(self, instance):
        with transaction.atomic():
            sync_consumption(source=instance, field="health_event", item=None, quantity=0, date=instance.date,
                             batch=instance.batch, reason="")
            super().perform_destroy(instance)


class ReproductionEventViewSet(FarmScopedViewSet):
    serializer_class = ReproductionEventSerializer
    queryset = ReproductionEvent.objects.select_related("batch", "batch__species")
    farm_field = "batch__farm"
    batch_field = "batch"
    filterset_fields = {"kind": ["exact"], "batch": ["exact"], "date": ["gte", "lte"]}
    search_fields = ["female_id", "male_id", "notes"]

    def farm_from_data(self, data, instance=None):
        if "batch" in data:
            return data["batch"].farm
        return super().farm_from_data(data, instance)
