from django.core.validators import MinValueValidator
from django.db import models

from apps.core.models import BaseModel, TrackedModel


class StockItem(BaseModel):
    class Category(models.TextChoices):
        FEED = "feed", "Aliment"
        MEDICINE = "medicine", "Médicament"
        VACCINE = "vaccine", "Vaccin"
        SUPPLEMENT = "supplement", "Complément / minéraux"
        LITTER = "litter", "Litière"
        EQUIPMENT = "equipment", "Matériel"
        HYGIENE = "hygiene", "Hygiène / désinfection"
        OTHER = "other", "Autre"

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="stock_items")
    name = models.CharField("article", max_length=120)
    category = models.CharField("catégorie", max_length=12, choices=Category.choices)
    unit = models.CharField("unité", max_length=12, default="kg")
    target_category = models.CharField(
        "espèce cible", max_length=10, blank=True, choices=[("", "Toutes espèces")] + [
            ("poultry", "Volaille"), ("pig", "Porcin"), ("cattle", "Bovin"), ("sheep", "Ovin"), ("goat", "Caprin"),
            ("rabbit", "Lapin"), ("fish", "Poisson"), ("other", "Autre"),
        ],
        help_text="Pour les aliments : espèce à laquelle l'aliment est destiné.",
    )
    quantity = models.DecimalField("quantité en stock", max_digits=14, decimal_places=3, default=0, editable=False)
    reorder_level = models.DecimalField("seuil d'alerte", max_digits=14, decimal_places=3, default=0)
    avg_unit_cost = models.DecimalField(
        "coût moyen unitaire", max_digits=12, decimal_places=4, default=0, editable=False
    )
    supplier = models.CharField("fournisseur", max_length=120, blank=True)
    notes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        verbose_name = "article de stock"
        ordering = ["name"]
        constraints = [models.UniqueConstraint(fields=["farm", "name"], name="uniq_stock_item")]

    def __str__(self) -> str:
        return self.name

    @property
    def is_low(self) -> bool:
        return self.reorder_level > 0 and self.quantity <= self.reorder_level

    @property
    def stock_value(self):
        return self.quantity * self.avg_unit_cost


class StockMovement(TrackedModel):
    """Mouvement de stock — journal immuable (suppression = annulation)."""

    class Kind(models.TextChoices):
        IN = "in", "Entrée / achat"
        OUT = "out", "Sortie / consommation"
        LOSS = "loss", "Perte / casse"
        ADJUSTMENT = "adjustment", "Inventaire (ajustement)"

    item = models.ForeignKey(StockItem, on_delete=models.CASCADE, related_name="movements")
    kind = models.CharField("type", max_length=12, choices=Kind.choices)
    date = models.DateField()
    quantity = models.DecimalField(
        "quantité", max_digits=14, decimal_places=3, validators=[MinValueValidator(0)],
        help_text="Pour un inventaire : quantité comptée.",
    )
    delta = models.DecimalField("variation", max_digits=14, decimal_places=3, editable=False, default=0)
    unit_cost = models.DecimalField("coût unitaire", max_digits=12, decimal_places=4, null=True, blank=True)
    batch = models.ForeignKey(
        "livestock.Batch", on_delete=models.SET_NULL, null=True, blank=True, related_name="stock_movements"
    )
    daily_log = models.OneToOneField(
        "livestock.DailyLog", on_delete=models.CASCADE, null=True, blank=True, related_name="stock_movement",
        editable=False,
    )
    health_event = models.OneToOneField(
        "livestock.HealthEvent", on_delete=models.CASCADE, null=True, blank=True,
        related_name="stock_movement", editable=False,
    )
    reference = models.CharField("référence (BL, facture)", max_length=60, blank=True)
    reason = models.CharField("motif", max_length=200, blank=True)

    class Meta:
        verbose_name = "mouvement de stock"
        ordering = ["-date", "-created_at"]

    def __str__(self) -> str:
        return f"{self.get_kind_display()} {self.quantity} {self.item.unit} · {self.item.name}"

    @property
    def farm(self):
        return self.item.farm

    @property
    def total_cost(self):
        if self.unit_cost is None:
            return None
        return abs(self.delta) * self.unit_cost


# Sorties de stock enregistrées sans prix : leur coût n'est pas imputé aux lots.
UNPRICED_OUT = models.Q(kind__in=[StockMovement.Kind.OUT, StockMovement.Kind.LOSS]) & (
    models.Q(unit_cost__isnull=True) | models.Q(unit_cost=0)
)
