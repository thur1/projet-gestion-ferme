"""Opérations financières générées automatiquement depuis l'élevage."""

from decimal import Decimal

from apps.finance.models import Transaction

from .models import Batch, HealthEvent


def sync_batch_purchase(batch: Batch, user=None) -> Transaction | None:
    """Tient à jour la dépense « achat des animaux » : effectif initial × prix par tête."""
    tx = Transaction.objects.filter(batch=batch, origin=Transaction.Origin.BATCH_PURCHASE).first()
    if not batch.purchase_unit_cost or batch.purchase_unit_cost <= 0:
        if tx:
            tx.delete()
        return None
    amount = (batch.purchase_unit_cost * batch.initial_count).quantize(Decimal("0.01"))
    values = {
        "farm": batch.farm, "date": batch.start_date, "kind": Transaction.Kind.EXPENSE,
        "category": Transaction.Category.ANIMALS, "amount": amount, "quantity": batch.initial_count,
        "label": f"Achat des animaux — lot {batch.code}",
    }
    if tx is None:
        return Transaction.objects.create(batch=batch, origin=Transaction.Origin.BATCH_PURCHASE,
                                          created_by=user, **values)
    for key, value in values.items():
        setattr(tx, key, value)
    tx.save()
    return tx


def sync_health_cost(event: HealthEvent, user=None) -> Transaction | None:
    """Dépense « santé » liée à un soin réalisé (honoraires, produit hors stock)."""
    tx = Transaction.objects.filter(health_event=event).first()
    if not event.cost or event.cost <= 0 or event.status != HealthEvent.Status.DONE:
        if tx:
            tx.delete()
        return None
    values = {
        "farm": event.farm, "batch": event.batch, "date": event.date, "kind": Transaction.Kind.EXPENSE,
        "category": Transaction.Category.HEALTH, "amount": event.cost,
        "label": f"{event.get_kind_display()} — {event.title}", "counterparty": event.veterinarian,
    }
    if tx is None:
        return Transaction.objects.create(health_event=event, origin=Transaction.Origin.HEALTH, created_by=user,
                                          **values)
    for key, value in values.items():
        setattr(tx, key, value)
    tx.save()
    return tx
