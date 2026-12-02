from django.core.validators import MinValueValidator
from django.db import models

from apps.core.models import BaseModel


class Employee(BaseModel):
    """Membre du personnel de la ferme (avec ou sans compte dans l'application)."""

    class PayBasis(models.TextChoices):
        MONTHLY = "monthly", "Salaire mensuel"
        DAILY = "daily", "Paye à la journée"

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="employees")
    first_name = models.CharField("prénom", max_length=80)
    last_name = models.CharField("nom", max_length=80, blank=True)
    position = models.CharField("poste", max_length=80, blank=True)
    phone = models.CharField("téléphone", max_length=30, blank=True)
    pay_basis = models.CharField("mode de paye", max_length=10, choices=PayBasis.choices, default=PayBasis.MONTHLY)
    pay_rate = models.DecimalField(
        "montant (par mois ou par jour)", max_digits=12, decimal_places=2, validators=[MinValueValidator(0)]
    )
    start_date = models.DateField("date d'embauche", null=True, blank=True)
    end_date = models.DateField("date de départ", null=True, blank=True)
    is_active = models.BooleanField("en poste", default=True)
    batches = models.ManyToManyField(
        "livestock.Batch", related_name="employees", blank=True, verbose_name="lots suivis",
        help_text="Sa paye est répartie à parts égales entre ses lots en cours.",
    )
    notes = models.TextField(blank=True)

    class Meta:
        verbose_name = "salarié"
        ordering = ["-is_active", "first_name", "last_name"]

    def __str__(self) -> str:
        return f"{self.first_name} {self.last_name}".strip()
