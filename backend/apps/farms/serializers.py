import secrets

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework import serializers

from apps.core.models import AuditLog
from apps.core.roles import Role
from apps.livestock.models import Batch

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
    role_label = serializers.CharField(source="get_role_display", read_only=True)
    farms = serializers.PrimaryKeyRelatedField(many=True, read_only=True)
    batches = serializers.PrimaryKeyRelatedField(many=True, read_only=True)
    scope = serializers.SerializerMethodField()
    is_expired = serializers.SerializerMethodField()
    invited_by_name = serializers.CharField(source="invited_by.full_name", default=None, read_only=True)

    class Meta:
        model = Membership
        fields = ["id", "user", "email", "full_name", "role", "role_label", "farms", "batches", "scope",
                  "can_view_finances", "expires_at", "is_expired", "last_login", "invited_by_name", "created_at"]

    def get_scope(self, obj) -> str:
        """Résumé lisible du périmètre."""
        lots = sorted(b.code for b in obj.batches.all())
        if lots:
            return "Lots : " + ", ".join(lots)
        farms = sorted(f.name for f in obj.farms.all())
        return ("Fermes : " + ", ".join(farms)) if farms else "Toute l'organisation"

    def get_is_expired(self, obj) -> bool:
        return bool(obj.expires_at and obj.expires_at < timezone.localdate())


class MemberWriteSerializer(serializers.Serializer):
    """Ajout ou modification d'un membre : rôle, périmètre, finances, expiration."""

    email = serializers.EmailField(required=False)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    role = serializers.ChoiceField(choices=Role.choices)
    farms = serializers.PrimaryKeyRelatedField(many=True, queryset=Farm.objects.all(), required=False)
    batches = serializers.PrimaryKeyRelatedField(many=True, queryset=Batch.objects.all(), required=False)
    can_view_finances = serializers.BooleanField(required=False, allow_null=True, default=None)
    expires_at = serializers.DateField(required=False, allow_null=True)

    def validate(self, attrs):
        org = self.context["organization"]
        actor_role = self.context["actor_role"]
        if not self.instance and not attrs.get("email"):
            raise serializers.ValidationError({"email": "Adresse e-mail requise."})
        # Délégation : un gestionnaire ne peut nommer que des opérateurs ou des lecteurs
        if actor_role != Role.OWNER and attrs["role"] in (Role.OWNER, Role.MANAGER):
            raise serializers.ValidationError({"role": "Seul un propriétaire peut nommer un gestionnaire ou "
                                                       "un propriétaire."})
        foreign = [f.name for f in attrs.get("farms", []) if f.organization_id != org.pk]
        foreign += [b.code for b in attrs.get("batches", []) if b.farm.organization_id != org.pk]
        if foreign:
            raise serializers.ValidationError({"farms": f"Hors de l'organisation : {', '.join(foreign)}."})
        if attrs["role"] == Role.OWNER and (attrs.get("farms") or attrs.get("batches")):
            raise serializers.ValidationError({"role": "Un propriétaire a toujours accès à toute l'organisation."})
        if attrs.get("expires_at") and attrs["expires_at"] < timezone.localdate():
            raise serializers.ValidationError({"expires_at": "Date passée."})
        if attrs.get("can_view_finances") is None:
            # Par défaut : finances visibles des propriétaires et gestionnaires seulement
            attrs["can_view_finances"] = attrs["role"] in (Role.OWNER, Role.MANAGER)
        return attrs

    def _apply_scope(self, membership, data):
        membership.role = data["role"]
        membership.can_view_finances = data["can_view_finances"]
        membership.expires_at = data.get("expires_at")
        membership.save()
        batches = data.get("batches", [])
        membership.batches.set(batches)
        # Un périmètre « lots » prime : les fermes correspondantes sont déduites
        membership.farms.set([] if batches else data.get("farms", []))
        return membership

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
        membership = Membership(user=user, organization=organization, invited_by=self.context["actor"])
        self._apply_scope(membership, data)
        membership.temporary_password = temporary_password
        return membership

    def update(self, membership, data):
        return self._apply_scope(membership, data)


class FarmSerializer(serializers.ModelSerializer):
    organization_name = serializers.CharField(source="organization.name", read_only=True)
    currency = serializers.CharField(source="organization.currency", read_only=True)
    is_demo = serializers.BooleanField(source="organization.is_demo", read_only=True)
    role = serializers.SerializerMethodField()
    access = serializers.SerializerMethodField()
    buildings_count = serializers.IntegerField(read_only=True)
    active_batches = serializers.IntegerField(read_only=True)

    class Meta:
        model = Farm
        fields = ["id", "organization", "organization_name", "currency", "is_demo", "name", "code", "location",
                  "area_ha", "description", "is_active", "role", "access", "buildings_count", "active_batches",
                  "created_at"]

    def get_role(self, obj):
        scope = self.context.get("scope")
        return scope.role(obj.organization_id) if scope else None

    def get_access(self, obj):
        scope = self.context.get("scope")
        return scope.summary(obj) if scope else None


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
