"""Droits fins : périmètre par fermes ou par lots, accès aux finances, expiration, délégation."""

from datetime import date, timedelta

import pytest

from apps.core.roles import Role
from apps.farms.models import Farm, Membership
from apps.finance.models import Transaction
from apps.livestock.models import Batch, HealthEvent

pytestmark = pytest.mark.django_db
TODAY = date.today()


@pytest.fixture
def world(org_setup):
    """Organisation avec deux fermes : A (2 lots) et B (1 lot)."""
    farm_a, lot1 = org_setup["farm"], org_setup["batch"]
    lot2 = Batch.objects.create(farm=farm_a, species=org_setup["species"], code="L2", start_date=TODAY,
                                initial_count=100)
    farm_b = Farm.objects.create(organization=org_setup["org"], name="Ferme B")
    lot_b = Batch.objects.create(farm=farm_b, species=org_setup["species"], code="LB", start_date=TODAY,
                                 initial_count=50)
    for lot in (lot1, lot2, lot_b):
        Transaction.objects.create(farm=lot.farm, batch=lot, date=TODAY, kind="expense", category="animals",
                                   label=f"Achat {lot.code}", amount=1000)
    HealthEvent.objects.create(farm=farm_a, date=TODAY, kind="vaccination", title="Plan ferme", status="planned")
    return {**org_setup, "lot2": lot2, "farm_b": farm_b, "lot_b": lot_b}


def scoped_member(world, role, *, farms=(), batches=(), finance=False, email=None, expires=None):
    email = email or f"{role}-{len(batches)}{len(farms)}@t.fr"
    user = world["owner"].__class__.objects.create_user(email, "S3cure-pass!")
    m = Membership.objects.create(user=user, organization=world["org"], role=role, can_view_finances=finance,
                                  expires_at=expires)
    m.farms.set(farms)
    m.batches.set(batches)
    return user


def codes(res):
    return sorted(b["code"] for b in res.json()["results"])


def test_lot_scoped_worker_sees_and_writes_only_his_lot(world, client_for):
    user = scoped_member(world, Role.WORKER, batches=[world["batch"]])
    c = client_for(user)
    assert codes(c.get("/api/batches/")) == ["L1"]
    assert [f["name"] for f in c.get("/api/farms/").json()["results"]] == ["Ferme A"]
    access = c.get("/api/farms/").json()["results"][0]["access"]
    assert access["full"] is False and access["finance"] is False and len(access["batches"]) == 1

    ok = c.post("/api/daily-logs/", {"batch": str(world["batch"].id), "date": str(TODAY), "mortality": 1})
    assert ok.status_code == 201
    other = c.post("/api/daily-logs/", {"batch": str(world["lot2"].id), "date": str(TODAY), "mortality": 1})
    assert other.status_code == 403 and "périmètre" in other.data["detail"]
    assert c.get(f"/api/batches/{world['lot2'].id}/").status_code == 404

    # Stocks lisibles (choix de l'aliment) mais livraisons réservées à la ferme entière
    assert c.get("/api/stock-items/").json()["count"] == 1
    delivery = c.post("/api/stock-movements/", {"item": str(world["feed"].id), "kind": "in", "date": str(TODAY),
                                                "quantity": "10"})
    assert delivery.status_code == 403
    # Événement de toute la ferme : non visible pour un périmètre « lots »
    assert c.get("/api/health-events/").json()["count"] == 0


def test_lot_scoped_member_has_no_money(world, client_for):
    c = client_for(scoped_member(world, Role.MANAGER, batches=[world["batch"]]))
    assert c.get("/api/transactions/").json()["count"] == 0
    perf = c.get(f"/api/analytics/batches/{world['batch'].id}/").json()
    assert perf["margin"] is None and perf["costs"] == [] and perf["current_count"] == 500
    dash = c.get("/api/analytics/dashboard/", {"farm": str(world["farm"].id)}).json()
    assert dash["active_batches"] == 1 and dash["current"]["margin"] is None and dash["scope"]["limited"]
    assert c.get("/api/analytics/profitability/", {"farm": str(world["farm"].id)}).status_code == 403
    sale = c.post(f"/api/batches/{world['batch'].id}/sell/", {"kind": "animals", "date": str(TODAY),
                                                             "quantity": "1", "amount": "10"}, format="json")
    assert sale.status_code == 403
    # Un gestionnaire limité à un lot ne crée ni lot ni bâtiment
    new_lot = c.post("/api/batches/", {"farm": str(world["farm"].id), "species": str(world["species"].id),
                                       "code": "X", "start_date": str(TODAY), "initial_count": 5})
    assert new_lot.status_code == 403
    assert c.get("/api/exports/registre-sanitaire.csv", {"farm": str(world["farm"].id)}).status_code == 403


def test_finance_access_on_lot_shows_only_lot_money(world, client_for):
    c = client_for(scoped_member(world, Role.VIEWER, batches=[world["batch"]], finance=True))
    labels = [t["label"] for t in c.get("/api/transactions/").json()["results"]]
    assert labels == ["Achat L1"]
    assert c.get(f"/api/analytics/batches/{world['batch'].id}/").json()["expense"] == 1000.0


def test_farm_scoped_manager(world, client_for):
    c = client_for(scoped_member(world, Role.MANAGER, farms=[world["farm_b"]], finance=True))
    assert codes(c.get("/api/batches/")) == ["LB"]
    ok = c.post("/api/batches/", {"farm": str(world["farm_b"].id), "species": str(world["species"].id),
                                  "code": "LB2", "start_date": str(TODAY), "initial_count": 5})
    assert ok.status_code == 201
    denied = c.post("/api/batches/", {"farm": str(world["farm"].id), "species": str(world["species"].id),
                                      "code": "LA9", "start_date": str(TODAY), "initial_count": 5})
    assert denied.status_code == 403
    assert [t["label"] for t in c.get("/api/transactions/").json()["results"]] == ["Achat LB"]


def test_expired_access_is_revoked(world, client_for):
    c = client_for(scoped_member(world, Role.MANAGER, expires=TODAY - timedelta(days=1)))
    assert c.get("/api/farms/").json()["count"] == 0
    assert c.get("/api/batches/").json()["count"] == 0


def test_owner_manages_members_with_scope(world, client_for):
    c = client_for(world["owner"])
    url = f"/api/organizations/{world['org'].id}/members/"
    res = c.post(url, {"email": "veto@clinique.fr", "role": "viewer", "batches": [str(world["batch"].id)],
                       "expires_at": str(TODAY + timedelta(days=30))}, format="json")
    assert res.status_code == 201, res.data
    assert res.data["scope"] == "Lots : L1" and res.data["can_view_finances"] is False
    assert res.data["temporary_password"]
    member_id = res.data["id"]
    upd = c.patch(f"{url}{member_id}/", {"role": "worker", "batches": [], "farms": [str(world["farm_b"].id)],
                                         "can_view_finances": True}, format="json")
    assert upd.status_code == 200 and upd.data["scope"] == "Fermes : Ferme B" and upd.data["role"] == "worker"
    # Un propriétaire peut nommer un co-propriétaire ; on ne peut pas modifier ses propres droits
    assert c.post(url, {"email": "associe@ferme.fr", "role": "owner"}, format="json").status_code == 201
    me = Membership.objects.get(user=world["owner"])
    assert c.patch(f"{url}{me.id}/", {"role": "viewer"}, format="json").status_code == 400


def test_manager_delegation_limits(world, client_for):
    manager = scoped_member(world, Role.MANAGER, email="gerant@t.fr", finance=True)
    c = client_for(manager)
    url = f"/api/organizations/{world['org'].id}/members/"
    assert c.post(url, {"email": "x@t.fr", "role": "manager"}, format="json").status_code == 400
    assert c.post(url, {"email": "y@t.fr", "role": "worker", "batches": [str(world["lot2"].id)]},
                  format="json").status_code == 201
    owner_m = Membership.objects.get(user=world["owner"])
    assert c.delete(f"{url}{owner_m.id}/").status_code == 403
    # Un gestionnaire limité à une ferme ne gère pas les membres
    scoped = client_for(scoped_member(world, Role.MANAGER, farms=[world["farm"]], email="local@t.fr"))
    assert scoped.post(url, {"email": "z@t.fr", "role": "viewer"}, format="json").status_code == 403


def test_last_owner_protected(world, client_for):
    co = scoped_member(world, Role.OWNER, email="co@t.fr", finance=True)
    c = client_for(co)
    url = f"/api/organizations/{world['org'].id}/members/"
    first = Membership.objects.get(user=world["owner"])
    assert c.delete(f"{url}{first.id}/").status_code == 204  # deux propriétaires : retrait possible
    assert Membership.objects.filter(role=Role.OWNER).count() == 1
