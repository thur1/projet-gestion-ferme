from django.db.models import Sum
from rest_framework import serializers

from apps.livestock.serializers import ensure_same_farm

from .models import UNPRICED_OUT, StockItem, StockMovement


class StockItemSerializer(serializers.ModelSerializer):
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    is_low = serializers.BooleanField(read_only=True)
    stock_value = serializers.DecimalField(max_digits=16, decimal_places=2, read_only=True)
    initial_quantity = serializers.DecimalField(
        max_digits=14, decimal_places=3, write_only=True, required=False, min_value=0
    )
    initial_unit_cost = serializers.DecimalField(
        max_digits=12, decimal_places=4, write_only=True, required=False, min_value=0
    )
    set_unit_cost = serializers.DecimalField(
        max_digits=12, decimal_places=4, write_only=True, required=False, min_value=0,
        help_text="Fixe le coût unitaire et valorise les sorties passées enregistrées sans prix.",
    )
    unpriced_outflows = serializers.SerializerMethodField()

    class Meta:
        model = StockItem
        fields = ["id", "farm", "name", "category", "category_label", "unit", "target_category", "quantity",
                  "reorder_level", "avg_unit_cost", "stock_value", "is_low", "supplier", "notes", "is_active",
                  "initial_quantity", "initial_unit_cost", "set_unit_cost", "unpriced_outflows", "created_at"]
        read_only_fields = ["quantity", "avg_unit_cost"]

    def get_unpriced_outflows(self, obj) -> float:
        """Quantité sortie du stock sans prix connu (coût non imputé aux lots)."""
        total = getattr(obj, "unpriced_total", None)
        if total is None:
            total = obj.movements.filter(UNPRICED_OUT).aggregate(t=Sum("delta"))["t"]
        return float(abs(total or 0))

    def validate(self, attrs):
        farm = attrs.get("farm") or getattr(self.instance, "farm", None)
        name = attrs.get("name") or getattr(self.instance, "name", None)
        qs = StockItem.objects.filter(farm=farm, name__iexact=name)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError({"name": "Un article porte déjà ce nom."})
        return attrs


class StockMovementSerializer(serializers.ModelSerializer):
    item_name = serializers.CharField(source="item.name", read_only=True)
    item_unit = serializers.CharField(source="item.unit", read_only=True)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    batch_code = serializers.CharField(source="batch.code", default=None, read_only=True)
    total_cost = serializers.DecimalField(max_digits=16, decimal_places=2, read_only=True)
    source = serializers.SerializerMethodField()
    recorded_by = serializers.CharField(source="created_by.full_name", default=None, read_only=True)
    record_expense = serializers.BooleanField(write_only=True, required=False, default=False)

    class Meta:
        model = StockMovement
        fields = ["id", "item", "item_name", "item_unit", "kind", "kind_label", "date", "quantity", "delta",
                  "unit_cost", "total_cost", "batch", "batch_code", "reference", "reason", "source",
                  "recorded_by", "record_expense", "created_at"]
        read_only_fields = ["delta"]

    def get_source(self, obj):
        if obj.daily_log_id:
            return "daily_log"
        if obj.health_event_id:
            return "health_event"
        return "manual"

    def validate(self, attrs):
        ensure_same_farm(attrs["item"].farm, batch=attrs.get("batch"))
        if attrs["kind"] != StockMovement.Kind.ADJUSTMENT and attrs["quantity"] <= 0:
            raise serializers.ValidationError({"quantity": "La quantité doit être positive."})
        if attrs.get("record_expense") and (attrs["kind"] != StockMovement.Kind.IN or not attrs.get("unit_cost")):
            raise serializers.ValidationError(
                {"unit_cost": "Un coût unitaire est requis pour enregistrer la dépense."}
            )
        return attrs
