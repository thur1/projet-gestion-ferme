"""ViewSets de base : périmètre par ferme, contrôle des rôles et audit."""

import uuid

from django.db import transaction
from django.db.models import Q
from rest_framework import viewsets
from rest_framework.exceptions import PermissionDenied, ValidationError

from . import audit
from .access import get_scope
from .models import AuditLog
from .roles import Role, has_role


class FarmScopedViewSet(viewsets.ModelViewSet):
    """
    ViewSet dont les objets appartiennent (directement ou non) à une ferme.

    - `farm_field` : chemin ORM vers la ferme (ex. "batch__farm").
    - `batch_field` : chemin vers le lot (None : ressource de niveau ferme ; "self" : le lot lui-même).
      Un membre limité à des lots ne voit que les objets de ces lots ; les objets de niveau ferme
      (sans lot) exigent un accès complet à la ferme.
    - `write_role` / `delete_role` : rôle minimal pour écrire / supprimer.
    - `?farm=<uuid>` filtre sur une ferme.
    """

    farm_field = "farm"
    batch_field: str | None = None
    write_role = Role.WORKER
    delete_role = Role.MANAGER

    @property
    def scope(self):
        return get_scope(self.request)

    def get_queryset(self):
        from apps.farms.models import Farm
        from apps.livestock.models import Batch

        qs = super().get_queryset()
        visible_batches = Batch.objects.filter(self.scope.batches_q()).values("id")
        full_farms = Farm.objects.filter(self.scope.full_farms_q()).values("id")
        if self.batch_field == "self":
            qs = qs.filter(pk__in=visible_batches)
        elif self.batch_field:
            qs = qs.filter(
                Q(**{f"{self.batch_field}__in": visible_batches})
                | Q(**{f"{self.batch_field}__isnull": True, f"{self.farm_field}__in": full_farms})
            )
        else:
            visible_farms = Farm.objects.filter(self.scope.farms_q()).values("id")
            qs = qs.filter(**{f"{self.farm_field}__in": visible_farms})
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

    def get_batch(self, obj):
        if self.batch_field == "self":
            return obj
        return getattr(obj, self.batch_field) if self.batch_field else None

    def batch_from_data(self, data: dict, instance=None):
        if not self.batch_field or self.batch_field == "self":
            return instance if self.batch_field == "self" else None
        if self.batch_field in data:
            return data[self.batch_field]
        return getattr(instance, self.batch_field) if instance is not None else None

    def check_role(self, farm, required, batch=None):
        """Rôle suffisant ET objet dans le périmètre (lot autorisé, ou ferme entière si sans lot)."""
        if farm is None or not has_role(self.scope.role(farm.organization_id), required):
            raise PermissionDenied("Vos droits ne permettent pas cette action sur cette ferme.")
        if batch is not None:
            if not self.scope.has_batch(batch):
                raise PermissionDenied(f"Le lot {batch.code} ne fait pas partie de votre périmètre.")
        elif not self.scope.has_full_farm(farm):
            raise PermissionDenied(
                "Votre accès est limité à certains lots : action réservée aux responsables de la ferme."
            )

    # -- Écritures auditées ----------------------------------------------------
    def perform_create(self, serializer):
        farm = self.farm_from_data(serializer.validated_data)
        self.check_role(farm, self.write_role, self.batch_from_data(serializer.validated_data))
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
        self.check_role(self.get_farm(instance), self.write_role, self.get_batch(instance))
        new_farm = self.farm_from_data(serializer.validated_data, instance)
        self.check_role(new_farm, self.write_role, self.batch_from_data(serializer.validated_data, instance))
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
        self.check_role(farm, self.delete_role, self.get_batch(instance))
        with transaction.atomic():
            audit.record(
                user=self.request.user, action=AuditLog.Action.DELETE, instance=instance,
                farm=farm, changes=audit.snapshot(instance),
            )
            instance.delete()
