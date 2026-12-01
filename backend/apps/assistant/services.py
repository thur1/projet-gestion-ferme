"""Assistant de configuration : Claude transforme une description libre en proposition structurée.

La proposition n'est jamais appliquée directement : elle est validée côté serveur, présentée à
l'utilisateur, puis créée uniquement après sa confirmation (`apply_proposal`).
"""

from __future__ import annotations

import logging
from datetime import date
from decimal import Decimal

import anthropic
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.core import audit
from apps.core.models import AuditLog
from apps.farms.models import Building, Farm
from apps.finance.models import Transaction
from apps.inventory import services as stock
from apps.inventory.models import StockItem, StockMovement
from apps.livestock.models import Batch, Species
from apps.livestock.species_catalog import SPECIES

from .schemas import SetupProposal

logger = logging.getLogger(__name__)

MAX_DESCRIPTION = 4000
MAX_ITEMS = 30

SYSTEM_PROMPT = """Tu es l'assistant de configuration d'AgriTrack, un logiciel de gestion d'élevage.
L'éleveur décrit son exploitation en langage courant. Tu proposes les éléments à créer dans le logiciel :
- bâtiments (unités d'élevage) avec leur capacité en nombre d'animaux ;
- lots : groupes d'animaux d'une même espèce entrés ensemble, rattachés à un bâtiment adapté ;
- articles de stock : aliments, médicaments, vaccins, litière, etc.

Règles :
- N'invente pas de chiffres. Si une capacité, un effectif, une date, une quantité ou un prix manque, mets 0, null
  ou une chaîne vide selon le champ, et ajoute une question claire dans `questions`.
- Les aliments distribués chaque jour s'expriment en kg et indiquent l'espèce visée (`target_category`).
- Un lot va dans un bâtiment adapté à son espèce (volaille → poulailler, porcins → porcherie, bovins → étable,
  ovins/caprins → bergerie, lapins → clapier, poissons → bassin).
- Ne recrée pas un bâtiment ou un article qui existe déjà (la liste est fournie) : réutilise son nom exact.
- Codes de lot courts et uniques (préfixe d'espèce + année/mois, ex. PC-2612 pour des poulets de chair).
- Les montants sont dans la devise indiquée. Rédige le résumé et les questions en français.

Espèces disponibles (code : nom, catégorie, production) :
""" + "\n".join(f"- {code} : {name}, {category}, {production}" for code, name, category, production, *_ in SPECIES)


class AssistantError(Exception):
    """Erreur présentable à l'utilisateur, avec un code HTTP."""

    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.message = message
        self.status = status


def get_client() -> anthropic.Anthropic:
    return anthropic.Anthropic(api_key=settings.ANTHROPIC_API_KEY, timeout=120.0, max_retries=2)


def _farm_context(farm: Farm) -> str:
    buildings = list(Building.objects.filter(farm=farm).values_list("name", "kind", "capacity"))
    items = list(StockItem.objects.filter(farm=farm).values_list("name", flat=True))
    batches = list(Batch.objects.filter(farm=farm).values_list("code", flat=True))
    return (
        f"Date du jour : {timezone.localdate().isoformat()}\n"
        f"Ferme : {farm.name} — devise : {farm.organization.currency}\n"
        f"Bâtiments existants : {', '.join(f'{n} ({k}, {c} places)' for n, k, c in buildings) or 'aucun'}\n"
        f"Articles de stock existants : {', '.join(items) or 'aucun'}\n"
        f"Codes de lots déjà utilisés : {', '.join(batches) or 'aucun'}"
    )


def propose_setup(farm: Farm, description: str) -> dict:
    if not settings.ASSISTANT_ENABLED:
        raise AssistantError(
            "L'assistant IA n'est pas configuré : ajoutez ANTHROPIC_API_KEY dans backend/.env "
            "puis redémarrez le serveur.",
            status=503,
        )
    description = description.strip()
    if len(description) < 15:
        raise AssistantError("Décrivez votre exploitation en quelques phrases.", status=400)
    if len(description) > MAX_DESCRIPTION:
        raise AssistantError(f"Description trop longue (maximum {MAX_DESCRIPTION} caractères).", status=400)

    try:
        response = get_client().beta.messages.parse(
            model=settings.ASSISTANT_MODEL,
            max_tokens=16000,
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            output_config={"effort": "medium"},
            system=SYSTEM_PROMPT,
            messages=[{
                "role": "user",
                "content": f"{_farm_context(farm)}\n\nDescription de l'éleveur :\n{description}",
            }],
            output_format=SetupProposal,
        )
    except anthropic.AuthenticationError as exc:
        raise AssistantError("Clé API Anthropic invalide : vérifiez ANTHROPIC_API_KEY.", status=503) from exc
    except anthropic.PermissionDeniedError as exc:
        raise AssistantError("Cette clé API n'a pas accès au modèle configuré.", status=503) from exc
    except anthropic.RateLimitError as exc:
        raise AssistantError("Trop de demandes à l'assistant pour le moment. Réessayez dans une minute.", 429) from exc
    except anthropic.APIConnectionError as exc:
        raise AssistantError("Service IA injoignable. Vérifiez la connexion Internet du serveur.", 503) from exc
    except anthropic.APIStatusError as exc:
        logger.warning("Erreur API Anthropic %s : %s", exc.status_code, exc.message)
        raise AssistantError("Le service IA a renvoyé une erreur. Réessayez.", status=502) from exc

    if response.stop_reason == "refusal":
        raise AssistantError("L'assistant n'a pas pu traiter cette demande. Reformulez votre description.", 422)
    if response.stop_reason == "max_tokens" or response.parsed_output is None:
        raise AssistantError("Réponse incomplète de l'assistant. Simplifiez la description et réessayez.", 502)

    proposal, warnings = normalize(farm, response.parsed_output)
    return {**proposal.model_dump(), "warnings": warnings}


def normalize(farm: Farm, proposal: SetupProposal) -> tuple[SetupProposal, list[str]]:
    """Contrôles métier : doublons, références de bâtiments, valeurs impossibles."""
    warnings: list[str] = []
    existing_buildings = {n.lower() for n in Building.objects.filter(farm=farm).values_list("name", flat=True)}
    existing_items = {n.lower() for n in StockItem.objects.filter(farm=farm).values_list("name", flat=True)}
    existing_codes = {c.lower() for c in Batch.objects.filter(farm=farm).values_list("code", flat=True)}

    buildings, seen = [], set()
    for b in proposal.buildings[:MAX_ITEMS]:
        key = b.name.strip().lower()
        if not key or key in seen:
            continue
        if key in existing_buildings:
            warnings.append(f"Le bâtiment « {b.name} » existe déjà : il sera réutilisé.")
            continue
        if b.capacity <= 0:
            warnings.append(f"Capacité de « {b.name} » à préciser avant création.")
        seen.add(key)
        buildings.append(b)
    known_buildings = existing_buildings | seen

    batches, codes = [], set()
    for lot in proposal.batches[:MAX_ITEMS]:
        code = lot.code.strip()
        if not code or code.lower() in existing_codes or code.lower() in codes:
            warnings.append(f"Code de lot « {code} » déjà utilisé : modifiez-le avant de créer le lot.")
        if lot.building_name and lot.building_name.strip().lower() not in known_buildings:
            warnings.append(f"Lot {code} : bâtiment « {lot.building_name} » inconnu, il sera créé sans bâtiment.")
            lot.building_name = None
        if lot.initial_count <= 0:
            warnings.append(f"Lot {code} : effectif à préciser.")
        codes.add(code.lower())
        batches.append(lot)

    items, names = [], set()
    for item in proposal.stock_items[:MAX_ITEMS]:
        key = item.name.strip().lower()
        if not key or key in names:
            continue
        if key in existing_items:
            warnings.append(f"L'article « {item.name} » existe déjà : enregistrez plutôt une livraison.")
            continue
        names.add(key)
        items.append(item)

    return proposal.model_copy(update={"buildings": buildings, "batches": batches, "stock_items": items}), warnings


@transaction.atomic
def apply_proposal(farm: Farm, proposal: SetupProposal, user) -> dict:
    """Crée les éléments confirmés par l'utilisateur. Tout ou rien."""
    proposal, _ = normalize(farm, proposal)
    errors: list[str] = []
    created = {"buildings": 0, "batches": 0, "stock_items": 0}

    by_name = {b.name.lower(): b for b in Building.objects.filter(farm=farm)}
    for b in proposal.buildings:
        if b.capacity <= 0:
            errors.append(f"Indiquez la capacité du bâtiment « {b.name} ».")
            continue
        building = Building.objects.create(farm=farm, name=b.name.strip()[:120], kind=b.kind, capacity=b.capacity,
                                           notes=b.notes)
        by_name[building.name.lower()] = building
        audit.record(user=user, action=AuditLog.Action.CREATE, instance=building, farm=farm,
                     changes={"source": "assistant IA"})
        created["buildings"] += 1

    species = {s.code: s for s in Species.objects.all()}
    used = {c.lower() for c in Batch.objects.filter(farm=farm).values_list("code", flat=True)}
    for lot in proposal.batches:
        code = lot.code.strip()[:40]
        if not code or code.lower() in used:
            errors.append(f"Le code de lot « {code} » est vide ou déjà utilisé.")
            continue
        if lot.initial_count <= 0:
            errors.append(f"Indiquez l'effectif du lot {code}.")
            continue
        try:
            start = date.fromisoformat(lot.start_date) if lot.start_date else timezone.localdate()
        except ValueError:
            errors.append(f"Date d'entrée invalide pour le lot {code}.")
            continue
        batch = Batch.objects.create(
            farm=farm, species=species[lot.species_code], code=code, name=lot.name[:120], breed=lot.breed[:80],
            building=by_name.get((lot.building_name or "").lower()), start_date=start,
            initial_count=lot.initial_count, initial_age_days=max(lot.initial_age_days, 0), created_by=user,
        )
        used.add(code.lower())
        if lot.purchase_cost and lot.purchase_cost > 0:
            Transaction.objects.create(
                farm=farm, batch=batch, date=start, kind=Transaction.Kind.EXPENSE,
                category=Transaction.Category.ANIMALS, label=f"Achat des animaux — lot {code}",
                amount=Decimal(str(lot.purchase_cost)).quantize(Decimal("0.01")), quantity=lot.initial_count,
                created_by=user,
            )
        audit.record(user=user, action=AuditLog.Action.CREATE, instance=batch, farm=farm,
                     changes={"source": "assistant IA"})
        created["batches"] += 1

    for item in proposal.stock_items:
        obj = StockItem.objects.create(
            farm=farm, name=item.name.strip()[:120], category=item.category, unit=item.unit,
            target_category=item.target_category if item.category in ("feed", "supplement") else "",
            reorder_level=Decimal(str(max(item.reorder_level, 0))),
        )
        if item.quantity > 0:
            stock.create_movement(
                item=obj, kind=StockMovement.Kind.IN, quantity=Decimal(str(item.quantity)), date=timezone.localdate(),
                unit_cost=Decimal(str(item.unit_cost)) if item.unit_cost else None, reason="Stock initial", user=user,
            )
        audit.record(user=user, action=AuditLog.Action.CREATE, instance=obj, farm=farm,
                     changes={"source": "assistant IA"})
        created["stock_items"] += 1

    if errors:
        transaction.set_rollback(True)
        raise AssistantError(" ".join(errors), status=400)
    return created
