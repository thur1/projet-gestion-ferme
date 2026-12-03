from django.core.validators import MinValueValidator
from django.db import models

from apps.core.models import TrackedModel


class Transaction(TrackedModel):
    class Origin(models.TextChoices):
        MANUAL = "manual", "Saisie manuelle"
        STOCK_PURCHASE = "stock_purchase", "Achat de stock"
        BATCH_PURCHASE = "batch_purchase", "Achat des animaux du lot"
        HEALTH = "health", "Soin / visite vétérinaire"
        PAYROLL = "payroll", "Paye du personnel"
        SALE = "sale", "Vente guidée"

    class Kind(models.TextChoices):
        EXPENSE = "expense", "Dépense"
        INCOME = "income", "Recette"

    class Category(models.TextChoices):
        # Dépenses
        FEED = "feed", "Alimentation"
        HEALTH = "health", "Santé / vétérinaire"
        ANIMALS = "animals", "Achat d'animaux"
        LABOR = "labor", "Main-d'œuvre"
        ENERGY = "energy", "Énergie / eau"
        EQUIPMENT = "equipment", "Matériel / entretien"
        TRANSPORT = "transport", "Transport"
        SUPPLIES = "supplies", "Fournitures"
        # Recettes
        SALE_ANIMALS = "sale_animals", "Vente d'animaux"
        SALE_EGGS = "sale_eggs", "Vente d'œufs"
        SALE_MILK = "sale_milk", "Vente de lait"
        SALE_OTHER = "sale_other", "Autres ventes"
        SUBSIDY = "subsidy", "Subvention / aide"
        OTHER = "other", "Divers"

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="transactions")
    batch = models.ForeignKey(
        "livestock.Batch", on_delete=models.SET_NULL, null=True, blank=True, related_name="transactions"
    )
    date = models.DateField()
    kind = models.CharField("sens", max_length=10, choices=Kind.choices)
    category = models.CharField("catégorie", max_length=15, choices=Category.choices)
    label = models.CharField("libellé", max_length=160)
    amount = models.DecimalField("montant", max_digits=14, decimal_places=2, validators=[MinValueValidator(0)])
    quantity = models.DecimalField("quantité", max_digits=14, decimal_places=3, null=True, blank=True)
    animals_out = models.PositiveIntegerField(
        "animaux sortis du lot", null=True, blank=True, editable=False,
        help_text="Vente d'animaux : têtes retirées de l'effectif (restituées si l'opération est supprimée).",
    )
    counterparty = models.CharField("client / fournisseur", max_length=120, blank=True)
    reference = models.CharField("référence", max_length=60, blank=True)
    origin = models.CharField("origine", max_length=15, choices=Origin.choices, default=Origin.MANUAL,
                              editable=False)
    health_event = models.OneToOneField(
        "livestock.HealthEvent", on_delete=models.CASCADE, null=True, blank=True, related_name="transaction",
        editable=False,
    )
    employee = models.ForeignKey(
        "staff.Employee", on_delete=models.SET_NULL, null=True, blank=True, related_name="payments",
        editable=False, verbose_name="salarié",
    )
    stock_movement = models.OneToOneField(
        "inventory.StockMovement", on_delete=models.CASCADE, null=True, blank=True,
        related_name="transaction", editable=False,
    )
    notes = models.TextField(blank=True)

    class Meta:
        verbose_name = "opération financière"
        verbose_name_plural = "opérations financières"
        ordering = ["-date", "-created_at"]
        indexes = [models.Index(fields=["farm", "date"])]

    def __str__(self) -> str:
        return f"{self.label} ({self.amount})"

    @property
    def is_automatic(self) -> bool:
        """Opération générée par l'application : se modifie depuis sa source (lot, stock, soin…)."""
        return self.origin in {self.Origin.STOCK_PURCHASE, self.Origin.BATCH_PURCHASE, self.Origin.HEALTH}

    @property
    def signed_amount(self):
        return self.amount if self.kind == self.Kind.INCOME else -self.amount
