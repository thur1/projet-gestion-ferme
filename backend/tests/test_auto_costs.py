"""Opérations générées automatiquement : achat des animaux, coût des soins."""

from datetime import date
from decimal import Decimal

import pytest

from apps.finance.models import Transaction

pytestmark = pytest.mark.django_db
TODAY = date.today()


def purchase(batch):
    return Transaction.objects.filter(batch=batch, origin="batch_purchase").first()


def test_purchase_price_can_be_set_and_changed_after_creation(org_setup, client_for):
    batch = org_setup["batch"]  # créé sans prix d'achat
    client = client_for(org_setup["owner"])
    url = f"/api/batches/{batch.id}/"
    res = client.patch(url, {"purchase_unit_cost": "350"}, format="json")
    assert res.status_code == 200 and res.data["purchase_total"] == 175000.0
    assert purchase(batch).amount == Decimal("175000.00")

    client.patch(url, {"initial_count": 520}, format="json")  # correction de l'effectif
    assert purchase(batch).amount == Decimal("182000.00")
    perf = client.get(f"/api/analytics/batches/{batch.id}/").json()
    assert {c["key"]: c["amount"] for c in perf["costs"]}["animals"] == 182000.0

    tx = purchase(batch)
    assert client.patch(f"/api/transactions/{tx.id}/", {"amount": "1"}, format="json").status_code == 400
    assert client.delete(f"/api/transactions/{tx.id}/").status_code == 400

    client.patch(url, {"purchase_unit_cost": None}, format="json")
    assert purchase(batch) is None


def test_health_event_cost_creates_and_follows_expense(org_setup, client_for):
    client = client_for(org_setup["owner"])
    body = {"farm": str(org_setup["farm"].id), "batch": str(org_setup["batch"].id), "date": str(TODAY),
            "kind": "vet_visit", "status": "planned", "title": "Visite", "cost": "15000",
            "veterinarian": "Dr Mbarga"}
    res = client.post("/api/health-events/", body, format="json")
    assert res.status_code == 201
    assert not Transaction.objects.filter(origin="health").exists()  # planifié : pas encore de dépense
    event_id = res.data["id"]
    client.patch(f"/api/health-events/{event_id}/", {"status": "done"}, format="json")
    tx = Transaction.objects.get(origin="health")
    assert tx.amount == Decimal("15000") and tx.batch == org_setup["batch"] and tx.category == "health"
    assert tx.counterparty == "Dr Mbarga"
    ledger = client.get(f"/api/analytics/batches/{org_setup['batch'].id}/ledger/").json()
    assert any(line["origin"] == "health" and line["amount"] == 15000.0 for line in ledger)
    client.delete(f"/api/health-events/{event_id}/")
    assert not Transaction.objects.filter(origin="health").exists()


def test_ledger_total_matches_result(org_setup, client_for):
    from apps.inventory import services

    batch, feed = org_setup["batch"], org_setup["feed"]
    services.create_movement(item=feed, kind="in", quantity=500, unit_cost="400", date=TODAY)
    client = client_for(org_setup["owner"])
    client.patch(f"/api/batches/{batch.id}/", {"purchase_unit_cost": "300"}, format="json")
    client.post("/api/daily-logs/", {"batch": str(batch.id), "date": str(TODAY), "feed_kg": "25",
                                     "feed_item": str(feed.id)}, format="json")
    ledger = client.get(f"/api/analytics/batches/{batch.id}/ledger/").json()
    perf = client.get(f"/api/analytics/batches/{batch.id}/").json()
    assert sum(line["amount"] for line in ledger if line["kind"] == "expense") == perf["expense"] == 160000.0
    feed_line = next(line for line in ledger if line["origin"] == "stock")
    assert feed_line["source"] == "Saisie journalière" and "25" in feed_line["label"]
