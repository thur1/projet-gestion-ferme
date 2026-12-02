from datetime import timedelta

import pytest
from django.core.management import call_command

from apps.farms.models import Farm
from apps.livestock.models import DailyLog

pytestmark = pytest.mark.django_db


def test_batch_performance_kpis(org_setup, client_for):
    batch = org_setup["batch"]
    start = batch.start_date
    DailyLog.objects.create(batch=batch, date=start, mortality=5, feed_kg=100)
    DailyLog.objects.create(batch=batch, date=start + timedelta(days=10), mortality=5, feed_kg=400,
                            avg_weight_kg="0.540")
    data = client_for(org_setup["owner"]).get(f"/api/analytics/batches/{batch.id}/").json()
    assert data["current_count"] == 490
    assert data["mortality_rate"] == 2.0
    assert data["adg_g"] == 50.0
    # gain de biomasse = 0.54*490 - 0.04*500 = 244.6 kg ; IC = 500 / 244.6
    assert data["fcr"] == round(500 / 244.6, 2)
    assert len(data["series"]) == 2


def test_dashboard_and_exports_with_demo_data(client_for):
    call_command("seed_demo")
    from apps.accounts.models import User

    user = User.objects.get(email="demo@agritrack.fr")
    farm = Farm.objects.get(code="FDV")
    client = client_for(user)
    res = client.get("/api/analytics/dashboard/", {"farm": str(farm.id), "days": 30})
    assert res.status_code == 200
    body = res.json()
    assert body["active_batches"] == 5
    assert len(body["series"]) == 30
    kinds = {a["kind"] for a in body["alerts"]}
    assert {"stock", "withdrawal", "birth"} <= kinds
    assert client.get("/api/analytics/agenda/", {"farm": str(farm.id)}).status_code == 200
    for kind in ("registre-sanitaire", "lots", "operations"):
        export = client.get(f"/api/exports/{kind}.csv", {"farm": str(farm.id)})
        assert export.status_code == 200
        assert export["Content-Type"].startswith("text/csv")
    summary = client.get("/api/transactions/summary/", {"farm": str(farm.id)}).json()
    assert summary["income"] > 0 and summary["monthly"]
    buildings = client.get("/api/buildings/", {"farm": str(farm.id)}).json()["results"]
    assert any(b["occupancy"] > 0 for b in buildings)


def test_dashboard_requires_valid_farm(org_setup, client_for):
    client = client_for(org_setup["owner"])
    assert client.get("/api/analytics/dashboard/").status_code == 400
    assert client.get("/api/analytics/dashboard/", {"farm": "nope"}).status_code == 400
    assert client.get("/api/analytics/dashboard/", {"farm": str(org_setup["farm"].id), "days": 7}).status_code == 200


def test_dashboard_query_count_is_bounded(django_assert_max_num_queries):
    """Le nombre de requêtes ne doit pas croître avec le nombre de lots."""
    call_command("seed_demo")
    from apps.analytics.services import farm_dashboard

    farm = Farm.objects.get(code="FDV")
    with django_assert_max_num_queries(24):  # + salariés et leurs lots (main-d’œuvre)
        farm_dashboard(farm, 30)
