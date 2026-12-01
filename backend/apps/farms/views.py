from django.db.models import Count, IntegerField, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.core import audit
from apps.core.access import accessible_farms, role_for_organization
from apps.core.models import AuditLog
from apps.core.roles import Role, has_role
from apps.core.viewsets import FarmScopedViewSet
from apps.livestock.models import Batch

from .models import Building, Membership, Organization
from .serializers import (
    AuditLogSerializer,
    BuildingSerializer,
    FarmSerializer,
    MemberInviteSerializer,
    MemberSerializer,
    OrganizationSerializer,
)


class OrganizationViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.UpdateModelMixin,
                          viewsets.GenericViewSet):
    serializer_class = OrganizationSerializer

    def get_queryset(self):
        my_role = Membership.objects.filter(organization=OuterRef("pk"), user=self.request.user).values("role")
        return (
            Organization.objects.filter(memberships__user=self.request.user)
            .annotate(
                my_role=Subquery(my_role),
                farms_count=Count("farms", distinct=True),
                members_count=Count("memberships", distinct=True),
            )
        )

    def _require(self, org, role):
        if not has_role(role_for_organization(self.request, org.pk), role):
            raise PermissionDenied("Action réservée aux gestionnaires de l'organisation.")

    def perform_update(self, serializer):
        org = serializer.instance
        self._require(org, Role.OWNER)
        currency = serializer.validated_data.get("currency")
        if currency and currency.upper() != org.currency and self._has_amounts(org):
            raise ValidationError({"currency": (
                "La devise ne peut plus être changée : des montants sont déjà enregistrés et ne seraient pas "
                "convertis. Créez une nouvelle organisation pour travailler dans une autre devise."
            )})
        serializer.save(**({"currency": currency.upper()} if currency else {}))

    @staticmethod
    def _has_amounts(org) -> bool:
        from apps.finance.models import Transaction
        from apps.inventory.models import StockMovement

        return (
            Transaction.objects.filter(farm__organization=org).exists()
            or StockMovement.objects.filter(item__farm__organization=org, unit_cost__isnull=False).exists()
        )

    @action(detail=True, methods=["get", "post"])
    def members(self, request, pk=None):
        org = self.get_object()
        if request.method == "GET":
            qs = org.memberships.select_related("user").order_by("user__email")
            return Response(MemberSerializer(qs, many=True).data)
        self._require(org, Role.MANAGER)
        serializer = MemberInviteSerializer(data=request.data, context={"organization": org})
        serializer.is_valid(raise_exception=True)
        membership = serializer.save()
        audit.record(user=request.user, action=AuditLog.Action.CREATE, instance=membership, organization=org,
                     changes={"role": membership.role})
        data = MemberSerializer(membership).data
        data["temporary_password"] = membership.temporary_password
        return Response(data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["patch", "delete"], url_path=r"members/(?P<member_id>[0-9a-f-]+)")
    def member(self, request, pk=None, member_id=None):
        org = self.get_object()
        self._require(org, Role.OWNER if request.method == "DELETE" else Role.MANAGER)
        membership = org.memberships.filter(pk=member_id).select_related("user").first()
        if membership is None:
            raise ValidationError({"detail": "Membre introuvable."})
        if membership.role == Role.OWNER:
            raise ValidationError({"detail": "Le rôle du propriétaire ne peut pas être modifié."})
        if request.method == "DELETE":
            audit.record(user=request.user, action=AuditLog.Action.DELETE, instance=membership, organization=org)
            membership.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        role = request.data.get("role")
        if role not in {Role.MANAGER, Role.WORKER, Role.VIEWER}:
            raise ValidationError({"role": "Rôle invalide."})
        membership.role = role
        membership.save(update_fields=["role", "updated_at"])
        audit.record(user=request.user, action=AuditLog.Action.UPDATE, instance=membership, organization=org,
                     changes={"role": role})
        return Response(MemberSerializer(membership).data)


class FarmViewSet(viewsets.ModelViewSet):
    serializer_class = FarmSerializer
    search_fields = ["name", "location", "code"]

    def get_queryset(self):
        return (
            accessible_farms(self.request.user)
            .select_related("organization")
            .annotate(
                buildings_count=Count("buildings", distinct=True),
                active_batches=Count("batches", filter=Q(batches__status=Batch.Status.ACTIVE), distinct=True),
            )
            .order_by("organization__name", "name")
        )

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        if self.request.user.is_authenticated:
            ctx["roles"] = {
                str(org_id): role
                for org_id, role in Membership.objects.filter(user=self.request.user).values_list(
                    "organization_id", "role"
                )
            }
        return ctx

    def _require(self, organization_id, role):
        if not has_role(role_for_organization(self.request, organization_id), role):
            raise PermissionDenied("Action réservée aux gestionnaires de l'organisation.")

    def perform_create(self, serializer):
        self._require(serializer.validated_data["organization"].pk, Role.MANAGER)
        farm = serializer.save()
        audit.record(user=self.request.user, action=AuditLog.Action.CREATE, instance=farm, farm=farm,
                     changes=audit.snapshot(farm))

    def perform_update(self, serializer):
        self._require(serializer.instance.organization_id, Role.MANAGER)
        if "organization" in serializer.validated_data:
            self._require(serializer.validated_data["organization"].pk, Role.MANAGER)
        before = audit.snapshot(serializer.instance)
        farm = serializer.save()
        audit.record(user=self.request.user, action=AuditLog.Action.UPDATE, instance=farm, farm=farm,
                     changes=audit.diff(before, audit.snapshot(farm)))

    def perform_destroy(self, instance):
        self._require(instance.organization_id, Role.OWNER)
        audit.record(user=self.request.user, action=AuditLog.Action.DELETE, instance=instance,
                     organization=instance.organization)
        instance.delete()


class BuildingViewSet(FarmScopedViewSet):
    serializer_class = BuildingSerializer
    queryset = Building.objects.all()
    write_role = Role.MANAGER
    filterset_fields = ["kind", "is_active"]
    search_fields = ["name", "code"]

    def get_queryset(self):
        active = Batch.objects.with_headcount().filter(building=OuterRef("pk"), status=Batch.Status.ACTIVE)
        occupancy = active.values("building").annotate(t=Sum("current_count")).values("t")
        return (
            super().get_queryset()
            .annotate(
                occupancy=Coalesce(Subquery(occupancy, output_field=IntegerField()), Value(0)),
                active_batches=Count("batches", filter=Q(batches__status=Batch.Status.ACTIVE), distinct=True),
            )
            .order_by("name")
        )


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = AuditLogSerializer
    filterset_fields = ["action", "farm", "model"]
    search_fields = ["object_repr", "model", "user__email"]

    def get_queryset(self):
        orgs = Membership.objects.filter(
            user=self.request.user, role__in=[Role.OWNER, Role.MANAGER]
        ).values("organization")
        return AuditLog.objects.filter(organization__in=orgs).select_related("user", "farm")
