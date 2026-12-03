"""Règles de gestion des stocks (quantités, coût moyen pondéré)."""

from decimal import Decimal

from django.db import transaction
from rest_framework.exceptions import ValidationError

from .models import StockItem, StockMovement

Q3 = Decimal("0.001")


@transaction.atomic
def create_movement(*, item: StockItem, kind: str, quantity, date, user=None, **extra) -> StockMovement:
    item = StockItem.objects.select_for_update().get(pk=item.pk)
    quantity = Decimal(quantity).quantize(Q3)
    unit_cost = extra.pop("unit_cost", None)

    if kind == StockMovement.Kind.IN:
        delta = quantity
        if unit_cost is not None and quantity > 0:
            total_qty = max(item.quantity, Decimal(0)) + quantity
            item.avg_unit_cost = (
                (max(item.quantity, Decimal(0)) * item.avg_unit_cost + quantity * Decimal(unit_cost)) / total_qty
            ).quantize(Decimal("0.0001"))
    elif kind == StockMovement.Kind.ADJUSTMENT:
        delta = quantity - item.quantity
        unit_cost = item.avg_unit_cost
    else:
        delta = -quantity
        unit_cost = item.avg_unit_cost
        if item.quantity + delta < 0:
            raise ValidationError(
                {"quantity": f"Stock insuffisant pour « {item.name} » : {item.quantity.normalize():f} "
                             f"{item.unit} disponible(s)."}
            )

    item.quantity = (item.quantity + delta).quantize(Q3)
    item.save(update_fields=["quantity", "avg_unit_cost", "updated_at"])
    return StockMovement.objects.create(
        item=item, kind=kind, quantity=quantity, delta=delta, date=date,
        unit_cost=unit_cost, created_by=user, **extra,
    )


@transaction.atomic
def cancel_movement(movement: StockMovement) -> None:
    """Annule l'effet d'un mouvement sur le stock puis le supprime."""
    item = StockItem.objects.select_for_update().get(pk=movement.item_id)
    item.quantity = (item.quantity - movement.delta).quantize(Q3)
    item.save(update_fields=["quantity", "updated_at"])
    movement.delete()


def sync_consumption(*, source, field: str, item, quantity, date, batch, reason: str, user=None):
    """Synchronise la sortie de stock liée à une saisie (journal ou soin)."""
    existing = StockMovement.objects.filter(**{field: source}).first()
    if existing:
        cancel_movement(existing)
    if item is not None and quantity and Decimal(quantity) > 0:
        create_movement(
            item=item, kind=StockMovement.Kind.OUT, quantity=quantity, date=date, user=user,
            batch=batch, reason=reason, **{field: source},
        )


@transaction.atomic
def set_unit_cost(item: StockItem, unit_cost, user=None) -> int:
    """Fixe le coût unitaire d'un article et valorise les sorties passées enregistrées sans prix.

    Utile quand un stock a été saisi sans prix d'achat : la consommation des lots devient chiffrée.
    Retourne le nombre de mouvements revalorisés.
    """
    from .models import UNPRICED_OUT

    unit_cost = Decimal(unit_cost).quantize(Decimal("0.0001"))
    item = StockItem.objects.select_for_update().get(pk=item.pk)
    item.avg_unit_cost = unit_cost
    item.save(update_fields=["avg_unit_cost", "updated_at"])
    return item.movements.filter(UNPRICED_OUT).update(unit_cost=unit_cost)
