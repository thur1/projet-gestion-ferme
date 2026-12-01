"""ViewSets de base : périmètre par ferme, contrôle des rôles et audit."""

import uuid

from django.db import transaction
from rest_framework import viewsets
from rest_framework.exceptions import PermissionDenied, ValidationError

from . import audit
from .access import accessible_farms, user_can
from .models import AuditLog
from .roles import Role


class FarmScopedViewSet(viewsets.ModelViewSet):
    """
    ViewSet dont les objets appartiennent (directement ou non) à une ferme.

    - `farm_field` : chemin ORM vers la ferme (ex. "batch__farm").
    - `write_role` / `delete_role` : rôle minimal pour écrire / supprimer.
    - `?farm=<uuid>` filtre sur une ferme.
    """

    farm_field = "farm"
    write_role = Role.WORKER
    delete_role = Role.MANAGER

    def get_queryset(self):
        qs = super().get_queryset()
        farm_ids = accessible_farms(self.request.user).values("id")
        qs = qs.filter(**{f"{self.farm_field}__in": farm_ids})
        farm = self.request.query_params.get("farm")
        if farm:
            try:
                qs = qs.filter(**{f"{self.farm_field}_id": uuid.UUID(farm)})
            except ValueError as exc:
                raise ValidationError({"farm": "Identifiant de ferme invalide."}) from exc
        return qs

    # -- Résolution de la ferme ------------------------------------------------
    def get_farm(self, obj):
        target = obj
        for part in self.farm_field.split("__"):
            target = getattr(target, part)
        return target

    def farm_from_data(self, data: dict, instance=None):
        """Ferme concernée par une écriture (surchargée si besoin)."""
        if "farm" in data:
            return data["farm"]
        return self.get_farm(instance) if instance is not None else None

    def check_role(self, farm, required):
        if farm is None or not user_can(self.request, farm, required):
            raise PermissionDenied("Vos droits ne permettent pas cette action sur cette ferme.")

    # -- Écritures auditées ----------------------------------------------------
    def perform_create(self, serializer):
        farm = self.farm_from_data(serializer.validated_data)
        self.check_role(farm, self.write_role)
        with transaction.atomic():
            extra = {}
            if hasattr(serializer.Meta.model, "created_by"):
                extra["created_by"] = self.request.user
            instance = serializer.save(**extra)
            audit.record(
                user=self.request.user, action=AuditLog.Action.CREATE, instance=instance,
                farm=self.get_farm(instance), changes=audit.snapshot(instance),
            )

    def perform_update(self, serializer):
        instance = serializer.instance
        self.check_role(self.get_farm(instance), self.write_role)
        new_farm = self.farm_from_data(serializer.validated_data, instance)
        self.check_role(new_farm, self.write_role)
        before = audit.snapshot(instance)
        with transaction.atomic():
            instance = serializer.save()
            changes = audit.diff(before, audit.snapshot(instance))
            if changes:
                audit.record(
                    user=self.request.user, action=AuditLog.Action.UPDATE, instance=instance,
                    farm=self.get_farm(instance), changes=changes,
                )

    def perform_destroy(self, instance):
        farm = self.get_farm(instance)
        self.check_role(farm, self.delete_role)
        with transaction.atomic():
            audit.record(
                user=self.request.user, action=AuditLog.Action.DELETE, instance=instance,
                farm=farm, changes=audit.snapshot(instance),
            )
            instance.delete()
