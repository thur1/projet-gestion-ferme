"""Résolution des droits d'accès (multi-tenant par organisation)."""

from __future__ import annotations

from typing import TYPE_CHECKING

from .roles import has_role

if TYPE_CHECKING:
    from apps.farms.models import Farm


def accessible_farms(user):
    from apps.farms.models import Farm

    return Farm.objects.filter(organization__memberships__user=user)


def role_for_organization(request, organization_id) -> str | None:
    """Rôle de l'utilisateur dans l'organisation (mis en cache par requête)."""
    from apps.farms.models import Membership

    cache = getattr(request, "_role_cache", None)
    if cache is None:
        cache = {}
        request._role_cache = cache
    key = str(organization_id)
    if key not in cache:
        cache[key] = (
            Membership.objects.filter(user=request.user, organization_id=organization_id)
            .values_list("role", flat=True)
            .first()
        )
    return cache[key]


def role_for_farm(request, farm: Farm) -> str | None:
    return role_for_organization(request, farm.organization_id)


def user_can(request, farm: Farm, required: str) -> bool:
    return has_role(role_for_farm(request, farm), required)
