from rest_framework import serializers

from apps.livestock.serializers import ensure_same_farm

from .models import Transaction

INCOME_CATEGORIES = {
    Transaction.Category.SALE_ANIMALS, Transaction.Category.SALE_EGGS, Transaction.Category.SALE_MILK,
    Transaction.Category.SALE_OTHER, Transaction.Category.SUBSIDY, Transaction.Category.OTHER,
}


class TransactionSerializer(serializers.ModelSerializer):
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    category_label = serializers.CharField(source="get_category_display", read_only=True)
    batch_code = serializers.CharField(source="batch.code", default=None, read_only=True)
    is_automatic = serializers.SerializerMethodField()
    employee_name = serializers.CharField(source="employee.__str__", default=None, read_only=True)
    origin_label = serializers.CharField(source="get_origin_display", read_only=True)

    class Meta:
        model = Transaction
        fields = ["id", "farm", "batch", "batch_code", "date", "kind", "kind_label", "category",
                  "category_label", "label", "amount", "quantity", "animals_out", "employee", "employee_name",
                  "counterparty", "reference", "notes", "origin", "origin_label", "is_automatic", "created_at"]

    def get_is_automatic(self, obj) -> bool:
        return obj.is_automatic

    def validate(self, attrs):
        farm = attrs.get("farm") or getattr(self.instance, "farm", None)
        ensure_same_farm(farm, batch=attrs.get("batch"))
        kind = attrs.get("kind") or self.instance.kind
        category = attrs.get("category") or self.instance.category
        if kind == Transaction.Kind.INCOME and category not in INCOME_CATEGORIES:
            raise serializers.ValidationError({"category": "Catégorie incompatible avec une recette."})
        if kind == Transaction.Kind.EXPENSE and category in INCOME_CATEGORIES - {Transaction.Category.OTHER}:
            raise serializers.ValidationError({"category": "Catégorie incompatible avec une dépense."})
        return attrs
