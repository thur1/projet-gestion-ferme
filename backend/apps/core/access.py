"""Résolution des droits d'accès.

Un utilisateur est membre d'une organisation avec :
- un **rôle** (propriétaire, gestionnaire, opérateur, lecteur) : ce qu'il peut faire ;
- un **périmètre** : toute l'organisation, certaines fermes, ou certains lots ;
- un **accès aux finances** (montants, ventes, opérations) ;
- une **date d'expiration** optionnelle.

Règles :
- périmètre « lots » : il ne voit que ces lots et leurs données ; les fermes correspondantes apparaissent,
  mais les éléments de niveau ferme (bâtiments, livraisons, charges générales) restent en lecture seule ;
- périmètre « fermes » : accès complet à ces fermes ;
- toutes les vérifications sont faites côté serveur.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from django.db.models import Q
from django.utils import timezone

from .roles import Role, has_role


@dataclass
class OrgAccess:
    organization_id: str
    role: str
    farm_ids: set = field(default_factory=set)  # vide = toutes les fermes
    batch_ids: set = field(default_factory=set)  # vide = tous les lots des fermes autorisées
    finance: bool = True

    @property
    def org_wide(self) -> bool:
        return not self.farm_ids and not self.batch_ids

    @property
    def lot_scoped(self) -> bool:
        return bool(self.batch_ids)


def active_memberships(user):
    from apps.farms.models import Membership

    today = timezone.localdate()
    return Membership.objects.filter(user=user).filter(Q(expires_at__isnull=True) | Q(expires_at__gte=today))


class AccessScope:
    """Droits d'un utilisateur, calculés une fois par requête."""

    def __init__(self, user):
        self.user = user
        self.orgs: dict[str, OrgAccess] = {}
        if not user or not user.is_authenticated:
            return
        for m in active_memberships(user).prefetch_related("farms", "batches"):
            self.orgs[str(m.organization_id)] = OrgAccess(
                organization_id=str(m.organization_id),
                role=m.role,
                farm_ids={f.pk for f in m.farms.all()},
                batch_ids={b.pk for b in m.batches.all()},
                finance=m.role == Role.OWNER or m.can_view_finances,
            )

    # -- Requêtes ---------------------------------------------------------------
    def _org_ids(self, predicate) -> list[str]:
        return [org_id for org_id, a in self.orgs.items() if predicate(a)]

    def farms_q(self, prefix: str = "") -> Q:
        """Fermes visibles (accès complet ou via un lot autorisé)."""
        q = Q(**{f"{prefix}organization_id__in": self._org_ids(lambda a: a.org_wide)})
        explicit = {fid for a in self.orgs.values() if not a.lot_scoped for fid in a.farm_ids}
        lots = {bid for a in self.orgs.values() for bid in a.batch_ids}
        q |= Q(**{f"{prefix}id__in": explicit}) | Q(**{f"{prefix}batches__id__in": lots})
        return q

    def full_farms_q(self, prefix: str = "") -> Q:
        """Fermes sur lesquelles l'utilisateur a un accès complet (hors périmètre « lots »)."""
        q = Q(**{f"{prefix}organization_id__in": self._org_ids(lambda a: a.org_wide)})
        explicit = {fid for a in self.orgs.values() if not a.lot_scoped for fid in a.farm_ids}
        return q | Q(**{f"{prefix}id__in": explicit})

    def batches_q(self, prefix: str = "") -> Q:
        """Lots visibles."""
        q = Q(**{f"{prefix}farm__organization_id__in": self._org_ids(lambda a: a.org_wide)})
        explicit_farms = {fid for a in self.orgs.values() if not a.lot_scoped for fid in a.farm_ids}
        lots = {bid for a in self.orgs.values() for bid in a.batch_ids}
        return q | Q(**{f"{prefix}farm_id__in": explicit_farms}) | Q(**{f"{prefix}id__in": lots})

    def finance_orgs(self) -> list[str]:
        return self._org_ids(lambda a: a.finance)

    # -- Vérifications unitaires --------------------------------------------------
    def access(self, organization_id) -> OrgAccess | None:
        return self.orgs.get(str(organization_id))

    def role(self, organization_id) -> str | None:
        a = self.access(organization_id)
        return a.role if a else None

    def has_full_farm(self, farm) -> bool:
        a = self.access(farm.organization_id)
        if a is None or a.lot_scoped:
            return False
        return a.org_wide or farm.pk in a.farm_ids

    def has_batch(self, batch) -> bool:
        a = self.access(batch.farm.organization_id)
        if a is None:
            return False
        if a.lot_scoped:
            return batch.pk in a.batch_ids
        return a.org_wide or batch.farm_id in a.farm_ids

    def has_farm(self, farm) -> bool:
        a = self.access(farm.organization_id)
        if a is None:
            return False
        if a.lot_scoped:
            from apps.livestock.models import Batch

            return Batch.objects.filter(pk__in=a.batch_ids, farm=farm).exists()
        return a.org_wide or farm.pk in a.farm_ids

    def can_finance(self, organization_id) -> bool:
        a = self.access(organization_id)
        return bool(a and a.finance)

    def allowed_batch_ids(self, farm) -> set | None:
        """Lots autorisés dans une ferme (None = tous)."""
        a = self.access(farm.organization_id)
        if a is None:
            return set()
        return set(a.batch_ids) if a.lot_scoped else None

    def summary(self, farm) -> dict:
        """Résumé exposé à l'interface pour adapter l'affichage."""
        a = self.access(farm.organization_id)
        if a is None:
            return {"full": False, "batches": [], "finance": False}
        return {
            "full": self.has_full_farm(farm),
            "batches": sorted(str(b) for b in a.batch_ids) if a.lot_scoped else None,
            "finance": a.finance,
        }


def get_scope(request) -> AccessScope:
    scope = getattr(request, "_access_scope", None)
    if scope is None or scope.user is not request.user:
        scope = AccessScope(request.user)
        request._access_scope = scope
    return scope


# --- API historique (conservée) -------------------------------------------------
def accessible_farms(user, request=None):
    from apps.farms.models import Farm

    scope = get_scope(request) if request is not None else AccessScope(user)
    return Farm.objects.filter(scope.farms_q()).distinct()


def role_for_organization(request, organization_id) -> str | None:
    return get_scope(request).role(organization_id)


def role_for_farm(request, farm) -> str | None:
    return role_for_organization(request, farm.organization_id)


def user_can(request, farm, required: str) -> bool:
    return has_role(role_for_farm(request, farm), required)
