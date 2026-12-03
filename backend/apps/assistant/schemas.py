"""Format de la proposition renvoyée par Claude (sortie structurée validée par Pydantic)."""

from typing import Literal

from pydantic import BaseModel, Field

from apps.livestock.species_catalog import SPECIES

SpeciesCode = Literal[tuple(code for code, *_ in SPECIES)]  # type: ignore[valid-type]
BuildingKind = Literal["poultry_house", "pigsty", "barn", "sheepfold", "hutch", "pond", "pasture", "other"]
StockCategory = Literal["feed", "supplement", "medicine", "vaccine", "litter", "hygiene", "equipment", "other"]
SpeciesCategory = Literal["", "poultry", "pig", "cattle", "sheep", "goat", "rabbit", "fish", "other"]
StockUnit = Literal["kg", "L", "sac", "dose", "flacon", "unité", "balle", "botte", "boîte"]


class ProposedBuilding(BaseModel):
    name: str = Field(description="Nom court et explicite, ex. « Poulailler 1 »")
    kind: BuildingKind
    capacity: int = Field(description="Nombre maximal d'animaux")
    notes: str = Field(description="Précisions utiles, ou chaîne vide")


class ProposedBatch(BaseModel):
    code: str = Field(description="Code court unique, ex. « PC-2612 »")
    name: str = Field(description="Désignation libre, ou chaîne vide")
    species_code: SpeciesCode
    building_name: str | None = Field(description="Nom d'un bâtiment proposé ou existant, ou null")
    start_date: str | None = Field(description="Date d'entrée AAAA-MM-JJ si connue, sinon null")
    initial_count: int
    initial_age_days: int = Field(description="Âge à l'entrée en jours, 0 si inconnu")
    breed: str = Field(description="Race ou souche, ou chaîne vide")
    purchase_cost: float | None = Field(description="Coût total d'achat des animaux s'il est donné, sinon null")


class ProposedStockItem(BaseModel):
    name: str
    category: StockCategory
    unit: StockUnit = Field(description="kg obligatoire pour les aliments distribués quotidiennement")
    target_category: SpeciesCategory = Field(description="Espèce visée pour un aliment, chaîne vide sinon")
    quantity: float = Field(description="Quantité actuellement en stock, 0 si inconnue")
    unit_cost: float | None = Field(description="Prix unitaire s'il est donné, sinon null")
    reorder_level: float = Field(description="Seuil d'alerte raisonnable, 0 si inconnu")


class SetupProposal(BaseModel):
    summary: str = Field(description="Résumé en une ou deux phrases de ce qui sera créé")
    buildings: list[ProposedBuilding]
    batches: list[ProposedBatch]
    stock_items: list[ProposedStockItem]
    questions: list[str] = Field(description="Informations manquantes à demander à l'éleveur (peut être vide)")
