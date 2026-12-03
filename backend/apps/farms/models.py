from django.conf import settings
from django.db import models

from apps.core.models import BaseModel
from apps.core.roles import Role


class Organization(BaseModel):
    """Entreprise agricole (locataire). Regroupe fermes et membres."""

    name = models.CharField("nom", max_length=160)
    currency = models.CharField("devise", max_length=3, default="EUR")
    legal_id = models.CharField("identifiant légal", max_length=60, blank=True)
    address = models.CharField("adresse", max_length=255, blank=True)
    is_demo = models.BooleanField("données de démonstration", default=False, editable=False)

    class Meta:
        verbose_name = "organisation"
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class Membership(BaseModel):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="memberships")
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="memberships")
    role = models.CharField("rôle", max_length=10, choices=Role.choices, default=Role.WORKER)
    # Périmètre : vide = toute l'organisation. Des lots → accès limité à ces lots (et leurs fermes, en lecture).
    farms = models.ManyToManyField("farms.Farm", blank=True, related_name="scoped_memberships",
                                   verbose_name="fermes autorisées")
    batches = models.ManyToManyField("livestock.Batch", blank=True, related_name="scoped_memberships",
                                     verbose_name="lots autorisés")
    can_view_finances = models.BooleanField("accès aux finances", default=True)
    expires_at = models.DateField("accès jusqu'au", null=True, blank=True)
    invited_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
                                   related_name="+")

    class Meta:
        verbose_name = "membre"
        constraints = [models.UniqueConstraint(fields=["user", "organization"], name="uniq_membership")]
        ordering = ["organization", "user__email"]

    def __str__(self) -> str:
        return f"{self.user} · {self.organization} ({self.get_role_display()})"


class Farm(BaseModel):
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name="farms")
    name = models.CharField("nom", max_length=160)
    code = models.CharField("code", max_length=30, blank=True)
    location = models.CharField("localisation", max_length=200, blank=True)
    area_ha = models.DecimalField("surface (ha)", max_digits=10, decimal_places=2, null=True, blank=True)
    description = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        verbose_name = "ferme"
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name

    @property
    def farm(self):  # uniformise la résolution de ferme
        return self


class Building(BaseModel):
    """Unité d'élevage : bâtiment, parc, étable, bassin…"""

    class Kind(models.TextChoices):
        POULTRY_HOUSE = "poultry_house", "Poulailler"
        PIGSTY = "pigsty", "Porcherie"
        BARN = "barn", "Étable / stabulation"
        SHEEPFOLD = "sheepfold", "Bergerie / chèvrerie"
        HUTCH = "hutch", "Clapier"
        POND = "pond", "Bassin"
        PASTURE = "pasture", "Pâturage / parc"
        OTHER = "other", "Autre"

    farm = models.ForeignKey(Farm, on_delete=models.CASCADE, related_name="buildings")
    name = models.CharField("nom", max_length=120)
    code = models.CharField("code", max_length=30, blank=True)
    kind = models.CharField("type", max_length=20, choices=Kind.choices, default=Kind.OTHER)
    capacity = models.PositiveIntegerField("capacité (têtes)")
    area_m2 = models.DecimalField("surface (m²)", max_digits=10, decimal_places=2, null=True, blank=True)
    is_active = models.BooleanField(default=True)
    notes = models.TextField(blank=True)

    class Meta:
        verbose_name = "bâtiment"
        ordering = ["farm", "name"]
        constraints = [models.UniqueConstraint(fields=["farm", "name"], name="uniq_building_name")]

    def __str__(self) -> str:
        return self.name
