from datetime import timedelta

from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import F, OuterRef, Subquery, Sum, Value
from django.db.models.functions import Coalesce

from apps.core.models import BaseModel, TrackedModel


class Species(BaseModel):
    """Référentiel global des espèces / productions."""

    class Category(models.TextChoices):
        POULTRY = "poultry", "Volaille"
        PIG = "pig", "Porcin"
        CATTLE = "cattle", "Bovin"
        SHEEP = "sheep", "Ovin"
        GOAT = "goat", "Caprin"
        RABBIT = "rabbit", "Lapin"
        FISH = "fish", "Poisson"
        OTHER = "other", "Autre"

    class Production(models.TextChoices):
        MEAT = "meat", "Viande"
        EGGS = "eggs", "Œufs"
        MILK = "milk", "Lait"
        BREEDING = "breeding", "Reproduction"
        MIXED = "mixed", "Mixte"

    code = models.SlugField(max_length=40, unique=True)
    name = models.CharField("nom", max_length=100)
    category = models.CharField("catégorie", max_length=10, choices=Category.choices)
    production = models.CharField("production", max_length=10, choices=Production.choices)
    gestation_days = models.PositiveIntegerField("durée de gestation/incubation (j)", null=True, blank=True)
    typical_cycle_days = models.PositiveIntegerField("durée de cycle type (j)", null=True, blank=True)

    class Meta:
        verbose_name = "espèce"
        verbose_name_plural = "espèces"
        ordering = ["category", "name"]

    def __str__(self) -> str:
        return self.name


class BatchQuerySet(models.QuerySet):
    def with_headcount(self):
        from apps.finance.models import Transaction

        losses = (
            DailyLog.objects.filter(batch=OuterRef("pk"))
            .values("batch")
            .annotate(total=Sum(F("mortality") + F("culls")))
            .values("total")
        )
        sold = (
            Transaction.objects.filter(batch=OuterRef("pk"), animals_out__isnull=False)
            .values("batch")
            .annotate(total=Sum("animals_out"))
            .values("total")
        )
        return self.annotate(
            losses=Coalesce(Subquery(losses), Value(0)),
            sold=Coalesce(Subquery(sold), Value(0)),
        ).annotate(current_count=F("initial_count") - F("losses") - F("sold"))

    def active(self):
        return self.filter(status=Batch.Status.ACTIVE)


class Batch(TrackedModel):
    """Lot d'animaux conduits ensemble (bande, troupeau, cheptel)."""

    class Status(models.TextChoices):
        ACTIVE = "active", "En cours"
        CLOSED = "closed", "Clôturé"

    class ClosingReason(models.TextChoices):
        SOLD = "sold", "Vente"
        SLAUGHTERED = "slaughtered", "Abattage"
        CULLED = "culled", "Réforme"
        TRANSFERRED = "transferred", "Transfert"
        OTHER = "other", "Autre"

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="batches")
    building = models.ForeignKey(
        "farms.Building", on_delete=models.RESTRICT, related_name="batches", null=True, blank=True
    )
    species = models.ForeignKey(Species, on_delete=models.PROTECT, related_name="batches")
    code = models.CharField("code", max_length=40)
    name = models.CharField("désignation", max_length=120, blank=True)
    breed = models.CharField("race / souche", max_length=80, blank=True)
    start_date = models.DateField("date d'entrée")
    initial_count = models.PositiveIntegerField("effectif initial", validators=[MinValueValidator(1)])
    initial_age_days = models.PositiveIntegerField("âge à l'entrée (j)", default=0)
    initial_avg_weight_kg = models.DecimalField(
        "poids moyen à l'entrée (kg)", max_digits=8, decimal_places=3, null=True, blank=True
    )
    purchase_unit_cost = models.DecimalField(
        "prix d'achat par tête", max_digits=12, decimal_places=2, null=True, blank=True,
        help_text="Génère et tient à jour la dépense « achat des animaux » du lot (effectif initial × prix).",
    )
    target_end_date = models.DateField("date de sortie prévue", null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    end_date = models.DateField("date de clôture", null=True, blank=True)
    closing_reason = models.CharField(max_length=15, choices=ClosingReason.choices, blank=True)
    notes = models.TextField(blank=True)

    objects = BatchQuerySet.as_manager()

    class Meta:
        verbose_name = "lot"
        ordering = ["-start_date", "code"]
        constraints = [models.UniqueConstraint(fields=["farm", "code"], name="uniq_batch_code")]
        indexes = [models.Index(fields=["farm", "status"])]

    def __str__(self) -> str:
        return self.code


class DailyLog(TrackedModel):
    """Saisie journalière d'un lot : pertes, alimentation, production, pesée."""

    batch = models.ForeignKey(Batch, on_delete=models.CASCADE, related_name="logs")
    date = models.DateField()
    mortality = models.PositiveIntegerField("mortalité", default=0)
    culls = models.PositiveIntegerField("réformes / sorties", default=0)
    feed_kg = models.DecimalField("aliment distribué (kg)", max_digits=10, decimal_places=2, default=0)
    feed_item = models.ForeignKey(
        "inventory.StockItem", on_delete=models.SET_NULL, null=True, blank=True, related_name="+",
        verbose_name="aliment (stock)",
    )
    water_l = models.DecimalField("eau (L)", max_digits=10, decimal_places=2, null=True, blank=True)
    eggs = models.PositiveIntegerField("œufs", default=0)
    milk_l = models.DecimalField("lait (L)", max_digits=10, decimal_places=2, default=0)
    avg_weight_kg = models.DecimalField("poids moyen (kg)", max_digits=8, decimal_places=3, null=True, blank=True)
    temperature_c = models.DecimalField("température (°C)", max_digits=4, decimal_places=1, null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        verbose_name = "saisie journalière"
        verbose_name_plural = "saisies journalières"
        ordering = ["-date"]
        constraints = [models.UniqueConstraint(fields=["batch", "date"], name="uniq_log_per_day")]

    def __str__(self) -> str:
        return f"{self.batch.code} · {self.date:%d/%m/%Y}"


class HealthEvent(TrackedModel):
    """Registre sanitaire : vaccins, traitements, maladies, visites."""

    class Kind(models.TextChoices):
        VACCINATION = "vaccination", "Vaccination"
        TREATMENT = "treatment", "Traitement"
        DISEASE = "disease", "Maladie / symptôme"
        DEWORMING = "deworming", "Déparasitage"
        VET_VISIT = "vet_visit", "Visite vétérinaire"
        QUARANTINE = "quarantine", "Quarantaine"
        OTHER = "other", "Autre"

    class Status(models.TextChoices):
        PLANNED = "planned", "Planifié"
        DONE = "done", "Réalisé"
        CANCELLED = "cancelled", "Annulé"

    farm = models.ForeignKey("farms.Farm", on_delete=models.CASCADE, related_name="health_events")
    batch = models.ForeignKey(Batch, on_delete=models.CASCADE, related_name="health_events", null=True, blank=True)
    date = models.DateField()
    kind = models.CharField("type", max_length=15, choices=Kind.choices)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DONE)
    title = models.CharField("intitulé", max_length=160)
    product = models.CharField("produit", max_length=160, blank=True)
    dose = models.CharField("posologie", max_length=80, blank=True)
    animals_count = models.PositiveIntegerField("animaux concernés", null=True, blank=True)
    veterinarian = models.CharField("vétérinaire", max_length=120, blank=True)
    withdrawal_days = models.PositiveIntegerField("délai d'attente (j)", default=0)
    next_due_date = models.DateField("rappel prévu", null=True, blank=True)
    stock_item = models.ForeignKey(
        "inventory.StockItem", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    stock_quantity = models.DecimalField(
        "quantité prélevée", max_digits=10, decimal_places=3, null=True, blank=True
    )
    cost = models.DecimalField(
        "coût hors stock", max_digits=12, decimal_places=2, null=True, blank=True,
        help_text="Honoraires, produit acheté pour l'occasion… : enregistré comme dépense santé du lot.",
    )
    notes = models.TextField(blank=True)

    class Meta:
        verbose_name = "événement sanitaire"
        ordering = ["-date", "-created_at"]
        indexes = [models.Index(fields=["farm", "date"])]

    def __str__(self) -> str:
        return f"{self.get_kind_display()} · {self.title}"

    @property
    def withdrawal_end(self):
        if self.withdrawal_days and self.status == self.Status.DONE:
            return self.date + timedelta(days=self.withdrawal_days)
        return None


class ReproductionEvent(TrackedModel):
    class Kind(models.TextChoices):
        HEAT = "heat", "Chaleurs"
        INSEMINATION = "insemination", "Insémination"
        MATING = "mating", "Saillie"
        PREGNANCY_CHECK = "pregnancy_check", "Diagnostic de gestation"
        BIRTH = "birth", "Mise bas / éclosion"
        WEANING = "weaning", "Sevrage"
        ABORTION = "abortion", "Avortement"

    class Result(models.TextChoices):
        POSITIVE = "positive", "Positif"
        NEGATIVE = "negative", "Négatif"
        UNKNOWN = "unknown", "Indéterminé"

    batch = models.ForeignKey(Batch, on_delete=models.CASCADE, related_name="reproduction_events")
    date = models.DateField()
    kind = models.CharField("type", max_length=20, choices=Kind.choices)
    female_id = models.CharField("femelle (n° / boucle)", max_length=60, blank=True)
    male_id = models.CharField("mâle / semence", max_length=60, blank=True)
    result = models.CharField(max_length=10, choices=Result.choices, blank=True)
    expected_date = models.DateField("mise bas prévue", null=True, blank=True)
    born_alive = models.PositiveIntegerField("nés vivants", default=0)
    stillborn = models.PositiveIntegerField("mort-nés", default=0)
    weaned = models.PositiveIntegerField("sevrés", default=0)
    notes = models.TextField(blank=True)

    class Meta:
        verbose_name = "événement de reproduction"
        ordering = ["-date", "-created_at"]

    def __str__(self) -> str:
        return f"{self.get_kind_display()} · {self.female_id or self.batch.code}"

    def save(self, *args, **kwargs):
        if (
            self.kind in {self.Kind.INSEMINATION, self.Kind.MATING}
            and not self.expected_date
            and self.batch.species.gestation_days
        ):
            self.expected_date = self.date + timedelta(days=self.batch.species.gestation_days)
        super().save(*args, **kwargs)


def withdrawal_blocking(batch: Batch, day):
    """Traitement dont le délai d'attente couvre `day` pour ce lot (ou toute la ferme), sinon None."""
    events = HealthEvent.objects.filter(
        farm_id=batch.farm_id, status=HealthEvent.Status.DONE, withdrawal_days__gt=0, date__lte=day,
    ).filter(models.Q(batch=batch) | models.Q(batch__isnull=True)).order_by("-date")
    for event in events:
        if event.withdrawal_end and event.withdrawal_end > day:
            return event
    return None
