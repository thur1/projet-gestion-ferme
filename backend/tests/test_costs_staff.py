from datetime import date
from decimal import Decimal

import pytest

from apps.core.roles import Role
from apps.finance.models import Transaction
from apps.inventory import services
from apps.inventory.models import StockItem
from apps.livestock.models import Batch
from apps.staff.models import Employee

pytestmark = pytest.mark.django_db
TODAY = date.today()


def perf(client, batch):
    return client.get(f"/api/analytics/batches/{batch.id}/").json()


def costs(data):
    return {c["key"]: c["amount"] for c in data["costs"]}


def test_costs_are_broken_down_by_family(org_setup, client_for):
    batch, feed = org_setup["batch"], org_setup["feed"]
    vaccine = StockItem.objects.create(farm=org_setup["farm"], name="Vaccin", category="vaccine", unit="dose")
    services.create_movement(item=feed, kind="in", quantity=1000, unit_cost="0.5", date=TODAY)
    services.create_movement(item=vaccine, kind="in", quantity=100, unit_cost="2", date=TODAY)
    client = client_for(org_setup["owner"])
    client.post("/api/daily-logs/", {"batch": str(batch.id), "date": str(TODAY), "feed_kg": "10",
                                     "feed_item": str(feed.id)}, format="json")
    client.post("/api/stock-movements/", {"item": str(vaccine.id), "kind": "out", "date": str(TODAY),
                                          "quantity": "20", "batch": str(batch.id)}, format="json")
    Transaction.objects.create(farm=org_setup["farm"], batch=batch, date=TODAY, kind="expense", category="animals",
                               label="Poussins", amount=300)
    data = perf(client, batch)
    assert costs(data) == {"animals": 300.0, "feed": 5.0, "health": 40.0, "labor": 0.0, "other": 0.0}
    assert data["expense"] == 345.0 and data["margin"] == -345.0
    assert data["unpriced"] == []


def test_unpriced_consumption_is_flagged_then_revalued(org_setup, client_for):
    batch, feed = org_setup["batch"], org_setup["feed"]
    services.create_movement(item=feed, kind="in", quantity=100, date=TODAY)  # livraison sans prix
    client = client_for(org_setup["owner"])
    client.post("/api/daily-logs/", {"batch": str(batch.id), "date": str(TODAY), "feed_kg": "10",
                                     "feed_item": str(feed.id)}, format="json")
    data = perf(client, batch)
    assert costs(data)["feed"] == 0.0
    assert data["unpriced"] == [{"item": "Aliment", "quantity": 10.0, "unit": "kg"}]
    item = client.get(f"/api/stock-items/{feed.id}/").json()
    assert item["unpriced_outflows"] == 10.0

    res = client.patch(f"/api/stock-items/{feed.id}/", {"set_unit_cost": "350"}, format="json")
    assert res.status_code == 200 and res.data["unpriced_outflows"] == 0.0
    data = perf(client, batch)
    assert costs(data)["feed"] == 3500.0 and data["unpriced"] == []


def test_profitability_lists_every_batch(org_setup, client_for):
    res = client_for(org_setup["owner"]).get("/api/analytics/profitability/", {"farm": str(org_setup["farm"].id)})
    assert res.status_code == 200 and [r["code"] for r in res.json()] == ["L1"]


def employee(org_setup, **kw):
    emp = Employee.objects.create(farm=org_setup["farm"], first_name="Paul", position="Ouvrier",
                                  pay_rate=Decimal(kw.pop("rate", "90000")), **kw)
    return emp


def test_monthly_pay_split_across_assigned_batches(org_setup, client_for):
    second = Batch.objects.create(farm=org_setup["farm"], species=org_setup["species"], code="L2",
                                  start_date=TODAY, initial_count=100)
    emp = employee(org_setup)
    emp.batches.set([org_setup["batch"], second])
    client = client_for(org_setup["owner"])
    res = client.post(f"/api/employees/{emp.id}/pay/", {"date": str(TODAY), "period": "novembre 2026",
                                                       "allocation": "batches"}, format="json")
    assert res.status_code == 201, res.data
    shares = sorted(float(t["amount"]) for t in res.data)
    assert shares == [45000.0, 45000.0]
    assert costs(perf(client, org_setup["batch"]))["labor"] == 45000.0
    listing = client.get("/api/employees/").json()["results"][0]
    assert float(listing["total_paid"]) == 90000.0 and listing["batch_codes"] == ["L1", "L2"]


def test_daily_pay_and_farm_allocation(org_setup, client_for):
    emp = employee(org_setup, rate="3000", pay_basis="daily")
    client = client_for(org_setup["owner"])
    url = f"/api/employees/{emp.id}/pay/"
    assert client.post(url, {"date": str(TODAY), "period": "S48", "allocation": "farm"},
                       format="json").status_code == 400  # jours manquants
    res = client.post(url, {"date": str(TODAY), "period": "S48", "days": "6", "allocation": "farm"}, format="json")
    assert res.status_code == 201 and res.data[0]["batch"] is None and float(res.data[0]["amount"]) == 18000.0
    no_batch = client.post(url, {"date": str(TODAY), "period": "S49", "days": "5", "allocation": "batches"},
                           format="json")
    assert no_batch.status_code == 400


def test_salaries_hidden_from_workers(org_setup, member, client_for):
    employee(org_setup)
    assert client_for(member(Role.WORKER)).get("/api/employees/").json()["count"] == 0
    assert client_for(org_setup["owner"]).get("/api/employees/").json()["count"] == 1
