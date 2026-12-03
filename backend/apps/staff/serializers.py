from rest_framework import serializers

from apps.livestock.models import Batch

from .models import Employee


class EmployeeSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(source="__str__", read_only=True)
    pay_basis_label = serializers.CharField(source="get_pay_basis_display", read_only=True)
    batches = serializers.PrimaryKeyRelatedField(many=True, queryset=Batch.objects.all(), required=False)
    batch_codes = serializers.SerializerMethodField()
    total_paid = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)
    last_paid = serializers.DateField(read_only=True)

    class Meta:
        model = Employee
        fields = ["id", "farm", "first_name", "last_name", "full_name", "position", "phone", "pay_basis",
                  "pay_basis_label", "pay_rate", "start_date", "is_active", "batches", "batch_codes", "notes",
                  "total_paid", "last_paid", "created_at"]

    def get_batch_codes(self, obj):
        return sorted(b.code for b in obj.batches.all())

    def validate(self, attrs):
        farm = attrs.get("farm") or getattr(self.instance, "farm", None)
        foreign = [b.code for b in attrs.get("batches", []) if b.farm_id != farm.id]
        if foreign:
            raise serializers.ValidationError({"batches": f"Lots d'une autre ferme : {', '.join(foreign)}."})
        return attrs


class PaySerializer(serializers.Serializer):
    date = serializers.DateField()
    period = serializers.CharField(max_length=60, help_text="Ex. « novembre 2026 »")
    days = serializers.DecimalField(max_digits=6, decimal_places=2, required=False, allow_null=True, min_value=0)
    amount = serializers.DecimalField(max_digits=14, decimal_places=2, required=False, allow_null=True,
                                      min_value=0)
    allocation = serializers.CharField(required=False, help_text="Obsolète : la paye est une opération de trésorerie.")
