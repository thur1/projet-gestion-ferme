import secrets

from django.contrib.auth import get_user_model
from rest_framework import serializers

from apps.core.models import AuditLog
from apps.core.roles import Role

from .models import Building, Farm, Membership, Organization

User = get_user_model()


class OrganizationSerializer(serializers.ModelSerializer):
    role = serializers.SerializerMethodField()
    farms_count = serializers.IntegerField(read_only=True)
    members_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Organization
        fields = ["id", "name", "currency", "legal_id", "address", "is_demo", "role", "farms_count",
                  "members_count", "created_at"]
        read_only_fields = ["is_demo"]

    def get_role(self, obj):
        return getattr(obj, "my_role", None)


class MemberSerializer(serializers.ModelSerializer):
    email = serializers.EmailField(source="user.email", read_only=True)
    full_name = serializers.CharField(source="user.full_name", read_only=True)
    last_login = serializers.DateTimeField(source="user.last_login", read_only=True)

    class Meta:
        model = Membership
        fields = ["id", "email", "full_name", "role", "last_login", "created_at"]


class MemberInviteSerializer(serializers.Serializer):
    email = serializers.EmailField()
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    role = serializers.ChoiceField(choices=[r for r in Role.choices if r[0] != Role.OWNER])

    def create(self, data):
        organization = self.context["organization"]
        temporary_password = None
        user = User.objects.filter(email=data["email"].lower()).first()
        if user is None:
            temporary_password = secrets.token_urlsafe(9)
            user = User.objects.create_user(
                email=data["email"], password=temporary_password,
                first_name=data.get("first_name", ""), last_name=data.get("last_name", ""),
            )
        if Membership.objects.filter(user=user, organization=organization).exists():
            raise serializers.ValidationError({"email": "Cette personne est déjà membre."})
        membership = Membership.objects.create(user=user, organization=organization, role=data["role"])
        membership.temporary_password = temporary_password
        return membership


class FarmSerializer(serializers.ModelSerializer):
    organization_name = serializers.CharField(source="organization.name", read_only=True)
    currency = serializers.CharField(source="organization.currency", read_only=True)
    is_demo = serializers.BooleanField(source="organization.is_demo", read_only=True)
    role = serializers.SerializerMethodField()
    buildings_count = serializers.IntegerField(read_only=True)
    active_batches = serializers.IntegerField(read_only=True)

    class Meta:
        model = Farm
        fields = ["id", "organization", "organization_name", "currency", "is_demo", "name", "code", "location",
                  "area_ha", "description", "is_active", "role", "buildings_count", "active_batches", "created_at"]

    def get_role(self, obj):
        roles = self.context.get("roles", {})
        return roles.get(str(obj.organization_id))


class BuildingSerializer(serializers.ModelSerializer):
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    occupancy = serializers.IntegerField(read_only=True)
    active_batches = serializers.IntegerField(read_only=True)

    class Meta:
        model = Building
        fields = ["id", "farm", "name", "code", "kind", "kind_label", "capacity", "area_m2", "is_active", "notes",
                  "occupancy", "active_batches", "created_at"]

    def validate(self, attrs):
        farm = attrs.get("farm") or getattr(self.instance, "farm", None)
        name = attrs.get("name") or getattr(self.instance, "name", None)
        qs = Building.objects.filter(farm=farm, name__iexact=name)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError({"name": "Un bâtiment porte déjà ce nom dans cette ferme."})
        return attrs


class AuditLogSerializer(serializers.ModelSerializer):
    user_name = serializers.CharField(source="user.full_name", default=None, read_only=True)
    action_label = serializers.CharField(source="get_action_display", read_only=True)
    farm_name = serializers.CharField(source="farm.name", default=None, read_only=True)

    class Meta:
        model = AuditLog
        fields = ["id", "timestamp", "user_name", "action", "action_label", "model", "object_id", "object_repr",
                  "farm", "farm_name", "changes"]
