from django.db.models import Count, IntegerField, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.core import audit
from apps.core.access import accessible_farms, get_scope, role_for_organization
from apps.core.models import AuditLog
from apps.core.roles import Role, has_role
from apps.core.viewsets import FarmScopedViewSet
from apps.livestock.models import Batch

from .models import Building, Membership, Organization
from .serializers import (
    AuditLogSerializer,
    BuildingSerializer,
    FarmSerializer,
    MemberSerializer,
    MemberWriteSerializer,
    OrganizationSerializer,
)


class OrganizationViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.UpdateModelMixin,
                          viewsets.GenericViewSet):
    serializer_class = OrganizationSerializer

    def get_queryset(self):
        my_role = Membership.objects.filter(organization=OuterRef("pk"), user=self.request.user).values("role")
        return (
            Organization.objects.filter(pk__in=list(get_scope(self.request).orgs))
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

    def _members_manager(self, org):
        """Gérer les membres : propriétaire, ou gestionnaire ayant accès à toute l'organisation."""
        access = get_scope(self.request).access(org.pk)
        if access is None or not has_role(access.role, Role.MANAGER) or not access.org_wide:
            raise PermissionDenied("Seuls les propriétaires et les gestionnaires de toute l'organisation gèrent "
                                   "les membres.")
        return access.role

    @action(detail=True, methods=["get", "post"])
    def members(self, request, pk=None):
        org = self.get_object()
        if request.method == "GET":
            qs = org.memberships.select_related("user", "invited_by").prefetch_related("farms", "batches")
            return Response(MemberSerializer(qs.order_by("user__email"), many=True).data)
        actor_role = self._members_manager(org)
        serializer = MemberWriteSerializer(
            data=request.data, context={"organization": org, "actor_role": actor_role, "actor": request.user}
        )
        serializer.is_valid(raise_exception=True)
        membership = serializer.save()
        audit.record(user=request.user, action=AuditLog.Action.CREATE, instance=membership, organization=org,
                     changes={"role": membership.role, "périmètre": MemberSerializer(membership).data["scope"]})
        data = MemberSerializer(membership).data
        data["temporary_password"] = membership.temporary_password
        return Response(data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["patch", "delete"], url_path=r"members/(?P<member_id>[0-9a-f-]+)")
    def member(self, request, pk=None, member_id=None):
        org = self.get_object()
        actor_role = self._members_manager(org)
        membership = org.memberships.filter(pk=member_id).select_related("user").first()
        if membership is None:
            raise ValidationError({"detail": "Membre introuvable."})
        if membership.user_id == request.user.id:
            raise ValidationError({"detail": "Vous ne pouvez pas modifier vos propres droits."})
        if actor_role != Role.OWNER and membership.role in (Role.OWNER, Role.MANAGER):
            raise PermissionDenied("Seul un propriétaire peut modifier un gestionnaire ou un propriétaire.")
        owners = org.memberships.filter(role=Role.OWNER).count()
        if request.method == "DELETE":
            if membership.role == Role.OWNER and owners <= 1:
                raise ValidationError({"detail": "Impossible de retirer le dernier propriétaire."})
            audit.record(user=request.user, action=AuditLog.Action.DELETE, instance=membership, organization=org)
            membership.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)

        before = MemberSerializer(membership).data
        payload = {
            "role": membership.role, "can_view_finances": membership.can_view_finances,
            "expires_at": membership.expires_at,
            "farms": [str(f) for f in membership.farms.values_list("pk", flat=True)],
            "batches": [str(b) for b in membership.batches.values_list("pk", flat=True)],
            **request.data,
        }
        serializer = MemberWriteSerializer(
            membership, data=payload, context={"organization": org, "actor_role": actor_role, "actor": request.user}
        )
        serializer.is_valid(raise_exception=True)
        if membership.role == Role.OWNER and serializer.validated_data["role"] != Role.OWNER and owners <= 1:
            raise ValidationError({"role": "L'organisation doit garder au moins un propriétaire."})
        membership = serializer.save()
        after = MemberSerializer(membership).data
        changes = {k: {"from": before[k], "to": after[k]} for k in ("role", "scope", "can_view_finances",
                                                                     "expires_at") if before[k] != after[k]}
        audit.record(user=request.user, action=AuditLog.Action.UPDATE, instance=membership, organization=org,
                     changes=changes)
        return Response(after)


class FarmViewSet(viewsets.ModelViewSet):
    serializer_class = FarmSerializer
    search_fields = ["name", "location", "code"]

    def get_queryset(self):
        return (
            accessible_farms(self.request.user, self.request)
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
            ctx["scope"] = get_scope(self.request)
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
        scope = get_scope(self.request)
        orgs = [org for org, a in scope.orgs.items() if a.org_wide and a.role in (Role.OWNER, Role.MANAGER)]
        return AuditLog.objects.filter(organization__in=orgs).select_related("user", "farm")
