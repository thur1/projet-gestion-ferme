from datetime import date
from decimal import Decimal

import pytest
from django.core.management import call_command

from apps.finance.models import Transaction
from apps.inventory.models import StockItem
from apps.livestock.models import Batch

pytestmark = pytest.mark.django_db


def test_batch_purchase_cost_creates_expense(org_setup, client_for):
    client = client_for(org_setup["owner"])
    res = client.post("/api/batches/", {
        "farm": str(org_setup["farm"].id), "species": str(org_setup["species"].id), "code": "L9",
        "start_date": str(date.today()), "initial_count": 1000, "purchase_cost": "450000",
    }, format="json")
    assert res.status_code == 201, res.data
    tx = Transaction.objects.get(batch_id=res.data["id"])
    assert tx.amount == Decimal("450000") and tx.category == "animals" and tx.kind == "expense"
    perf = client.get(f"/api/analytics/batches/{res.data['id']}/").json()
    assert perf["expense"] == 450000.0 and perf["margin"] == -450000.0


def test_feed_must_be_managed_in_kg(org_setup, client_for):
    bag = StockItem.objects.create(farm=org_setup["farm"], name="Aliment en sacs", category="feed", unit="sac")
    res = client_for(org_setup["owner"]).post("/api/daily-logs/", {
        "batch": str(org_setup["batch"].id), "date": str(date.today()), "feed_kg": "50", "feed_item": str(bag.id),
    }, format="json")
    assert res.status_code == 400
    assert "kg" in str(res.data["feed_item"])


def test_currency_locked_once_amounts_exist(org_setup, client_for):
    client = client_for(org_setup["owner"])
    url = f"/api/organizations/{org_setup['org'].id}/"
    assert client.patch(url, {"currency": "xaf"}, format="json").json()["currency"] == "XAF"
    Transaction.objects.create(farm=org_setup["farm"], date=date.today(), kind="expense", category="feed",
                               label="Aliment", amount=100)
    res = client.patch(url, {"currency": "EUR"}, format="json")
    assert res.status_code == 400 and "devise" in str(res.data["currency"])


def test_demo_in_cfa_is_flagged_and_converted():
    call_command("seed_demo", devise="XOF")
    from apps.farms.models import Organization

    org = Organization.objects.get()
    assert org.is_demo and org.currency == "XOF"
    chicks = Transaction.objects.get(batch__code="PC-2611", category="animals")
    assert chicks.amount == Decimal("1195200")  # 0,38 € → 249 F CFA par poussin × 4 800
    assert Batch.objects.filter(farm__organization=org).exists()
