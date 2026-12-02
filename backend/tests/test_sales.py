from datetime import date, timedelta
from decimal import Decimal

import pytest

from apps.core.roles import Role
from apps.finance.models import Transaction
from apps.livestock.models import Batch, DailyLog, HealthEvent

pytestmark = pytest.mark.django_db
TODAY = date.today()


def sell(client, batch, **body):
    payload = {"kind": "animals", "date": str(TODAY), "quantity": "100", "amount": "250000", **body}
    return client.post(f"/api/batches/{batch.id}/sell/", payload, format="json")


def test_animal_sale_records_income_and_reduces_headcount(org_setup, client_for):
    batch = org_setup["batch"]
    client = client_for(org_setup["owner"])
    res = sell(client, batch, counterparty="Abattoir", avg_weight_kg="2.1")
    assert res.status_code == 201, res.data
    assert res.data["current_count"] == 400 and res.data["sold"] == 100
    tx = Transaction.objects.get(batch=batch)
    assert tx.kind == "income" and tx.category == "sale_animals" and tx.animals_out == 100
    assert "2.1" in tx.notes
    perf = client.get(f"/api/analytics/batches/{batch.id}/").json()
    assert perf["current_count"] == 400 and perf["sold"] == 100 and perf["income"] == 250000.0
    # La mortalité reste calculée sur l'effectif initial (les ventes ne sont pas des pertes)
    assert perf["mortality_rate"] == 0.0


def test_deleting_sale_restores_headcount(org_setup, client_for):
    client = client_for(org_setup["owner"])
    sell(client, org_setup["batch"])
    tx = Transaction.objects.get()
    assert client.delete(f"/api/transactions/{tx.id}/").status_code == 204
    assert Batch.objects.with_headcount().get(pk=org_setup["batch"].pk).current_count == 500


def test_cannot_sell_more_than_present(org_setup, client_for):
    DailyLog.objects.create(batch=org_setup["batch"], date=TODAY, mortality=10)
    res = sell(client_for(org_setup["owner"]), org_setup["batch"], quantity="495")
    assert res.status_code == 400 and "490" in str(res.data["quantity"])


def test_sale_blocked_during_withdrawal_period(org_setup, client_for):
    HealthEvent.objects.create(farm=org_setup["farm"], batch=org_setup["batch"], date=TODAY - timedelta(days=3),
                               kind="treatment", title="Antibiotique", product="Amoxicilline", withdrawal_days=7)
    res = sell(client_for(org_setup["owner"]), org_setup["batch"], kind="eggs", quantity="300", amount="30000")
    assert res.status_code == 400 and "délai d'attente" in str(res.data["detail"])
    assert not Transaction.objects.exists()
    later = sell(client_for(org_setup["owner"]), org_setup["batch"], date=str(TODAY + timedelta(days=4)))
    assert later.status_code == 201  # fin du délai : vente autorisée


def test_full_sale_closes_batch(org_setup, client_for):
    client = client_for(org_setup["owner"])
    res = sell(client, org_setup["batch"], quantity="500", close_batch=True, closing_reason="slaughtered")
    assert res.status_code == 201
    batch = Batch.objects.get(pk=org_setup["batch"].pk)
    assert batch.status == "closed" and batch.closing_reason == "slaughtered" and batch.end_date == TODAY
    partial = sell(client, Batch.objects.create(farm=org_setup["farm"], species=org_setup["species"], code="L2",
                                                start_date=TODAY, initial_count=50), quantity="10", close_batch=True)
    assert partial.status_code == 400


def test_egg_sale_keeps_headcount_and_requires_manager(org_setup, member, client_for):
    res = sell(client_for(org_setup["owner"]), org_setup["batch"], kind="eggs", quantity="900", amount="90000")
    assert res.status_code == 201 and res.data["current_count"] == 500
    assert Transaction.objects.get().animals_out is None
    assert sell(client_for(member(Role.WORKER)), org_setup["batch"]).status_code == 403


def test_sale_cannot_be_moved_to_another_batch(org_setup, client_for):
    client = client_for(org_setup["owner"])
    sell(client, org_setup["batch"])
    other = Batch.objects.create(farm=org_setup["farm"], species=org_setup["species"], code="L3", start_date=TODAY,
                                 initial_count=10)
    tx = Transaction.objects.get()
    res = client.patch(f"/api/transactions/{tx.id}/", {"batch": str(other.id)}, format="json")
    assert res.status_code == 400
    assert client.patch(f"/api/transactions/{tx.id}/", {"amount": "260000"}, format="json").status_code == 200
    assert Transaction.objects.get().amount == Decimal("260000")
