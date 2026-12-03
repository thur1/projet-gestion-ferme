"""Renseigne l'origine des opérations existantes et rattache l'achat des animaux à son lot."""

from decimal import Decimal

from django.db import migrations

SALE_PREFIXES = ("Vente d'animaux — lot", "Vente d'œufs — lot", "Vente de lait — lot", "Vente — lot")


def forwards(apps, schema_editor):
    Transaction = apps.get_model("finance", "Transaction")
    Batch = apps.get_model("livestock", "Batch")
    Transaction.objects.filter(stock_movement__isnull=False).update(origin="stock_purchase")
    # La main-d'œuvre est désormais calculée depuis l'affectation des salariés : les payes passent en trésorerie
    Transaction.objects.filter(employee__isnull=False).update(origin="payroll", batch=None)
    for tx in Transaction.objects.filter(kind="income", batch__isnull=False):
        if tx.animals_out is not None or tx.label.startswith(SALE_PREFIXES):
            tx.origin = "sale"
            tx.save(update_fields=["origin"])
    for tx in Transaction.objects.filter(category="animals", batch__isnull=False,
                                         label__startswith="Achat des animaux — lot"):
        batch = Batch.objects.get(pk=tx.batch_id)
        if batch.purchase_unit_cost is None and batch.initial_count:
            batch.purchase_unit_cost = (tx.amount / Decimal(batch.initial_count)).quantize(Decimal("0.01"))
            batch.save(update_fields=["purchase_unit_cost"])
            tx.origin = "batch_purchase"
            tx.save(update_fields=["origin"])


class Migration(migrations.Migration):
    dependencies = [("finance", "0005_costs_v2"), ("livestock", "0003_costs_v2")]
    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
