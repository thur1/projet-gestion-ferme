from decimal import Decimal

from rest_framework import serializers

from apps.inventory.models import StockItem

from .models import Batch, DailyLog, HealthEvent, ReproductionEvent, Species


def ensure_same_farm(farm, **related):
    errors = {}
    for field, obj in related.items():
        if obj is not None and farm is not None and obj.farm_id != farm.id:
            errors[field] = "Cet élément n'appartient pas à la même ferme."
    if errors:
        raise serializers.ValidationError(errors)


class SpeciesSerializer(serializers.ModelSerializer):
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    production_label = serializers.CharField(source="get_production_display", read_only=True)

    class Meta:
        model = Species
        fields = ["id", "code", "name", "category", "category_label", "production", "production_label",
                  "gestation_days", "typical_cycle_days"]


class BatchSerializer(serializers.ModelSerializer):
    species_name = serializers.CharField(source="species.name", read_only=True)
    species_category = serializers.CharField(source="species.category", read_only=True)
    species_production = serializers.CharField(source="species.production", read_only=True)
    building_name = serializers.CharField(source="building.name", default=None, read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    current_count = serializers.IntegerField(read_only=True)
    losses = serializers.IntegerField(read_only=True)
    sold = serializers.IntegerField(read_only=True)
    age_days = serializers.SerializerMethodField()
    last_log_date = serializers.DateField(read_only=True)
    purchase_cost = serializers.DecimalField(
        max_digits=14, decimal_places=2, min_value=0, required=False, allow_null=True, write_only=True,
        help_text="Coût total d'achat (converti en prix par tête). Préférer purchase_unit_cost.",
    )
    purchase_total = serializers.SerializerMethodField()

    def get_purchase_total(self, obj):
        if obj.purchase_unit_cost is None:
            return None
        return float(obj.purchase_unit_cost * obj.initial_count)

    class Meta:
        model = Batch
        fields = ["id", "farm", "building", "building_name", "species", "species_name", "species_category",
                  "species_production", "code", "name", "breed", "start_date", "initial_count",
                  "initial_age_days", "initial_avg_weight_kg", "target_end_date", "status", "status_label",
                  "end_date", "closing_reason", "notes", "current_count", "losses", "sold", "age_days",
                  "last_log_date", "purchase_cost", "purchase_unit_cost", "purchase_total", "created_at"]
        read_only_fields = ["status", "end_date", "closing_reason"]

    def get_age_days(self, obj):
        from django.utils import timezone

        end = obj.end_date or timezone.localdate()
        return (end - obj.start_date).days + obj.initial_age_days

    def validate(self, attrs):
        farm = attrs.get("farm") or getattr(self.instance, "farm", None)
        ensure_same_farm(farm, building=attrs.get("building"))
        code = attrs.get("code") or getattr(self.instance, "code", None)
        qs = Batch.objects.filter(farm=farm, code__iexact=code)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError({"code": "Ce code de lot est déjà utilisé dans la ferme."})
        total = attrs.pop("purchase_cost", None)
        if total is not None and not attrs.get("purchase_unit_cost"):
            count = attrs.get("initial_count") or getattr(self.instance, "initial_count", 0)
            attrs["purchase_unit_cost"] = (total / count).quantize(Decimal("0.01")) if count else None
        if self.instance and "farm" in attrs and attrs["farm"] != self.instance.farm:
            raise serializers.ValidationError({"farm": "Un lot ne peut pas changer de ferme."})
        return attrs


class BatchSaleSerializer(serializers.Serializer):
    KINDS = {"animals": "sale_animals", "eggs": "sale_eggs", "milk": "sale_milk", "other": "sale_other"}

    kind = serializers.ChoiceField(choices=list(KINDS))
    date = serializers.DateField()
    quantity = serializers.DecimalField(max_digits=14, decimal_places=3, min_value=Decimal("0.001"))
    amount = serializers.DecimalField(max_digits=14, decimal_places=2, min_value=Decimal("0.01"))
    counterparty = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    reference = serializers.CharField(max_length=60, required=False, allow_blank=True, default="")
    avg_weight_kg = serializers.DecimalField(max_digits=8, decimal_places=3, required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    close_batch = serializers.BooleanField(required=False, default=False)
    closing_reason = serializers.ChoiceField(choices=Batch.ClosingReason.choices, required=False, default="sold")

    def validate(self, attrs):
        if attrs["kind"] == "animals" and attrs["quantity"] != int(attrs["quantity"]):
            raise serializers.ValidationError({"quantity": "Le nombre d'animaux doit être un entier."})
        if attrs["close_batch"] and attrs["kind"] != "animals":
            raise serializers.ValidationError({"close_batch": "Seule une vente d'animaux peut clôturer le lot."})
        return attrs


class BatchCloseSerializer(serializers.Serializer):
    end_date = serializers.DateField()
    closing_reason = serializers.ChoiceField(choices=Batch.ClosingReason.choices)
    notes = serializers.CharField(required=False, allow_blank=True)


class DailyLogSerializer(serializers.ModelSerializer):
    batch_code = serializers.CharField(source="batch.code", read_only=True)
    feed_item_name = serializers.CharField(source="feed_item.name", default=None, read_only=True)
    recorded_by = serializers.CharField(source="created_by.full_name", default=None, read_only=True)

    class Meta:
        model = DailyLog
        fields = ["id", "batch", "batch_code", "date", "mortality", "culls", "feed_kg", "feed_item",
                  "feed_item_name", "water_l", "eggs", "milk_l", "avg_weight_kg", "temperature_c", "notes",
                  "recorded_by", "created_at"]
        validators = []

    def validate(self, attrs):
        batch = attrs.get("batch") or self.instance.batch
        date = attrs.get("date") or self.instance.date
        if batch.status == Batch.Status.CLOSED:
            raise serializers.ValidationError({"batch": "Ce lot est clôturé."})
        if date < batch.start_date:
            raise serializers.ValidationError({"date": "Date antérieure à l'entrée du lot."})
        qs = DailyLog.objects.filter(batch=batch, date=date)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError({"date": "Une saisie existe déjà pour ce lot à cette date."})
        feed_item = attrs.get("feed_item", getattr(self.instance, "feed_item", None))
        if feed_item is not None:
            ensure_same_farm(batch.farm, feed_item=feed_item)
            if feed_item.category not in {StockItem.Category.FEED, StockItem.Category.SUPPLEMENT}:
                raise serializers.ValidationError({"feed_item": "Sélectionnez un article de type aliment."})
            if feed_item.unit.strip().lower() != "kg":
                raise serializers.ValidationError({
                    "feed_item": f"« {feed_item.name} » est suivi en {feed_item.unit} : seul un aliment géré en kg "
                                 "peut être décompté d'une saisie en kg."
                })
        losses = attrs.get("mortality", 0) + attrs.get("culls", 0)
        if losses:
            current = Batch.objects.with_headcount().get(pk=batch.pk).current_count
            if self.instance:
                current += self.instance.mortality + self.instance.culls
            if losses > current:
                raise serializers.ValidationError(
                    {"mortality": f"Pertes supérieures à l'effectif présent ({current})."}
                )
        return attrs


class HealthEventSerializer(serializers.ModelSerializer):
    cost = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False, allow_null=True)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    batch_code = serializers.CharField(source="batch.code", default=None, read_only=True)
    stock_item_name = serializers.CharField(source="stock_item.name", default=None, read_only=True)
    withdrawal_end = serializers.DateField(read_only=True)
    recorded_by = serializers.CharField(source="created_by.full_name", default=None, read_only=True)

    class Meta:
        model = HealthEvent
        fields = ["id", "farm", "batch", "batch_code", "date", "kind", "kind_label", "status", "status_label",
                  "title", "product", "dose", "animals_count", "veterinarian", "withdrawal_days",
                  "withdrawal_end", "next_due_date", "stock_item", "stock_item_name", "stock_quantity", "cost", "notes",
                  "recorded_by", "created_at"]

    def validate(self, attrs):
        farm = attrs.get("farm") or getattr(self.instance, "farm", None)
        batch = attrs.get("batch", getattr(self.instance, "batch", None))
        stock_item = attrs.get("stock_item", getattr(self.instance, "stock_item", None))
        ensure_same_farm(farm, batch=batch, stock_item=stock_item)
        if stock_item is not None and not attrs.get("stock_quantity", getattr(self.instance, "stock_quantity", None)):
            raise serializers.ValidationError({"stock_quantity": "Indiquez la quantité prélevée du stock."})
        return attrs


class ReproductionEventSerializer(serializers.ModelSerializer):
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    result_label = serializers.CharField(source="get_result_display", read_only=True)
    batch_code = serializers.CharField(source="batch.code", read_only=True)
    farm = serializers.UUIDField(source="batch.farm_id", read_only=True)

    class Meta:
        model = ReproductionEvent
        fields = ["id", "farm", "batch", "batch_code", "date", "kind", "kind_label", "female_id", "male_id",
                  "result", "result_label", "expected_date", "born_alive", "stillborn", "weaned", "notes",
                  "created_at"]
