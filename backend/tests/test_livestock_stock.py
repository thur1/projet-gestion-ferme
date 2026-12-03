from datetime import date, timedelta
from decimal import Decimal

import pytest

from apps.finance.models import Transaction
from apps.inventory import services
from apps.inventory.models import StockMovement

pytestmark = pytest.mark.django_db


def stock_in(item, qty, cost):
    return services.create_movement(item=item, kind="in", quantity=qty, unit_cost=cost, date=date.today())


def test_weighted_average_cost(org_setup):
    feed = org_setup["feed"]
    stock_in(feed, 100, "0.50")
    stock_in(feed, 300, "0.70")
    feed.refresh_from_db()
    assert feed.quantity == Decimal("400.000")
    assert feed.avg_unit_cost == Decimal("0.6500")


def test_daily_log_consumes_stock_and_is_reversible(org_setup, client_for):
    feed, batch = org_setup["feed"], org_setup["batch"]
    stock_in(feed, 200, "0.50")
    client = client_for(org_setup["owner"])
    res = client.post("/api/daily-logs/", {"batch": str(batch.id), "date": str(date.today()), "mortality": 3,
                                           "feed_kg": "60", "feed_item": str(feed.id)}, format="json")
    assert res.status_code == 201, res.data
    feed.refresh_from_db()
    assert feed.quantity == Decimal("140.000")

    log_id = res.data["id"]
    res = client.patch(f"/api/daily-logs/{log_id}/", {"feed_kg": "80"}, format="json")
    assert res.status_code == 200
    feed.refresh_from_db()
    assert feed.quantity == Decimal("120.000")
    assert StockMovement.objects.filter(daily_log_id=log_id).count() == 1

    assert client.delete(f"/api/daily-logs/{log_id}/").status_code == 204
    feed.refresh_from_db()
    assert feed.quantity == Decimal("200.000")


def test_insufficient_stock_rolls_back(org_setup, client_for):
    feed, batch = org_setup["feed"], org_setup["batch"]
    stock_in(feed, 10, "0.50")
    res = client_for(org_setup["owner"]).post("/api/daily-logs/", {
        "batch": str(batch.id), "date": str(date.today()), "feed_kg": "60", "feed_item": str(feed.id),
    }, format="json")
    assert res.status_code == 400
    assert "Stock insuffisant" in str(res.data)
    assert not batch.logs.exists()


def test_headcount_and_loss_validation(org_setup, client_for):
    batch = org_setup["batch"]
    client = client_for(org_setup["owner"])
    client.post("/api/daily-logs/", {"batch": str(batch.id), "date": str(date.today() - timedelta(days=1)),
                                     "mortality": 5, "culls": 2})
    data = client.get(f"/api/batches/{batch.id}/").json()
    assert data["current_count"] == 493
    res = client.post("/api/daily-logs/", {"batch": str(batch.id), "date": str(date.today()), "mortality": 600})
    assert res.status_code == 400
    dup = client.post("/api/daily-logs/", {"batch": str(batch.id), "date": str(date.today() - timedelta(days=1))})
    assert dup.status_code == 400


def test_closed_batch_rejects_logs(org_setup, client_for):
    batch = org_setup["batch"]
    client = client_for(org_setup["owner"])
    res = client.post(f"/api/batches/{batch.id}/close/", {"end_date": str(date.today()), "closing_reason": "sold"})
    assert res.status_code == 200 and res.data["status"] == "closed"
    res = client.post("/api/daily-logs/", {"batch": str(batch.id), "date": str(date.today())})
    assert res.status_code == 400


def test_purchase_with_expense(org_setup, client_for):
    feed = org_setup["feed"]
    client = client_for(org_setup["owner"])
    res = client.post("/api/stock-movements/", {"item": str(feed.id), "kind": "in", "date": str(date.today()),
                                                "quantity": "1000", "unit_cost": "0.45", "record_expense": True},
                      format="json")
    assert res.status_code == 201, res.data
    tx = Transaction.objects.get()
    assert tx.amount == Decimal("450.00") and tx.category == "feed"
    assert client.delete(f"/api/transactions/{tx.id}/").status_code == 400
    assert client.delete(f"/api/stock-movements/{res.data['id']}/").status_code == 204
    feed.refresh_from_db()
    assert feed.quantity == 0 and not Transaction.objects.exists()


def test_inventory_adjustment(org_setup):
    feed = org_setup["feed"]
    stock_in(feed, 100, "0.5")
    mv = services.create_movement(item=feed, kind="adjustment", quantity=92, date=date.today())
    feed.refresh_from_db()
    assert mv.delta == Decimal("-8.000") and feed.quantity == Decimal("92.000")


def test_health_event_consumes_stock_only_when_done(org_setup, client_for):
    from apps.inventory.models import StockItem

    vaccine = StockItem.objects.create(farm=org_setup["farm"], name="Vaccin", category="vaccine", unit="flacon")
    stock_in(vaccine, 5, "30")
    client = client_for(org_setup["owner"])
    res = client.post("/api/health-events/", {
        "farm": str(org_setup["farm"].id), "batch": str(org_setup["batch"].id), "date": str(date.today()),
        "kind": "vaccination", "status": "planned", "title": "Newcastle", "stock_item": str(vaccine.id),
        "stock_quantity": "2",
    }, format="json")
    assert res.status_code == 201, res.data
    vaccine.refresh_from_db()
    assert vaccine.quantity == 5
    client.patch(f"/api/health-events/{res.data['id']}/", {"status": "done"}, format="json")
    vaccine.refresh_from_db()
    assert vaccine.quantity == 3


def test_reproduction_expected_date(org_setup, client_for):
    from apps.livestock.models import Batch, Species

    sows = Batch.objects.create(farm=org_setup["farm"], species=Species.objects.get(code="truie"), code="TR",
                                start_date=date(2026, 1, 1), initial_count=10)
    res = client_for(org_setup["owner"]).post("/api/reproduction-events/", {
        "batch": str(sows.id), "date": "2026-03-01", "kind": "insemination", "female_id": "T1",
    })
    assert res.status_code == 201
    assert res.data["expected_date"] == str(date(2026, 3, 1) + timedelta(days=114))
