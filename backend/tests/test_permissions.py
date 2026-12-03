from datetime import date

import pytest

from apps.core.models import AuditLog
from apps.core.roles import Role
from apps.farms.models import Farm, Membership, Organization

pytestmark = pytest.mark.django_db


def test_tenant_isolation(org_setup, make_user, client_for):
    outsider = make_user(email="autre@test.fr")
    other_org = Organization.objects.create(name="Org B")
    Membership.objects.create(user=outsider, organization=other_org, role=Role.OWNER)
    other_farm = Farm.objects.create(organization=other_org, name="Ferme B")
    client = client_for(outsider)

    farms = client.get("/api/farms/").json()["results"]
    assert [f["id"] for f in farms] == [str(other_farm.id)]
    assert client.get(f"/api/batches/{org_setup['batch'].id}/").status_code == 404
    assert client.get("/api/batches/", {"farm": str(org_setup["farm"].id)}).json()["count"] == 0
    res = client.post("/api/daily-logs/", {"batch": str(org_setup["batch"].id), "date": str(date.today())})
    assert res.status_code == 403
    assert client.get("/api/analytics/dashboard/", {"farm": str(org_setup["farm"].id)}).status_code == 404


def test_viewer_is_read_only(org_setup, member, client_for):
    client = client_for(member(Role.VIEWER))
    assert client.get("/api/batches/").status_code == 200
    res = client.post("/api/daily-logs/", {"batch": str(org_setup["batch"].id), "date": str(date.today())})
    assert res.status_code == 403


def test_worker_can_log_but_not_manage(org_setup, member, client_for):
    client = client_for(member(Role.WORKER))
    res = client.post("/api/daily-logs/", {"batch": str(org_setup["batch"].id), "date": str(date.today()),
                                           "mortality": 2})
    assert res.status_code == 201, res.data
    res = client.post("/api/batches/", {"farm": str(org_setup["farm"].id), "species": str(org_setup["species"].id),
                                        "code": "L2", "start_date": str(date.today()), "initial_count": 10})
    assert res.status_code == 403
    assert client.delete(f"/api/daily-logs/{res.data.get('id', 'x')}/").status_code in (403, 404)


def test_cross_farm_reference_rejected(org_setup, client_for):
    farm2 = Farm.objects.create(organization=org_setup["org"], name="Ferme 2")
    client = client_for(org_setup["owner"])
    res = client.post("/api/batches/", {
        "farm": str(farm2.id), "building": str(org_setup["building"].id), "species": str(org_setup["species"].id),
        "code": "X1", "start_date": str(date.today()), "initial_count": 10,
    })
    assert res.status_code == 400
    assert "building" in res.data


def test_writes_are_audited(org_setup, client_for):
    client = client_for(org_setup["owner"])
    res = client.patch(f"/api/batches/{org_setup['batch'].id}/", {"name": "Bande test"}, format="json")
    assert res.status_code == 200
    log = AuditLog.objects.get(action="update")
    assert log.changes["name"] == {"from": "", "to": "Bande test"}
    assert client.get("/api/audit-logs/").json()["count"] >= 1


def test_member_invitation(org_setup, client_for):
    client = client_for(org_setup["owner"])
    url = f"/api/organizations/{org_setup['org'].id}/members/"
    res = client.post(url, {"email": "ouvrier@test.fr", "role": "worker"}, format="json")
    assert res.status_code == 201
    assert res.data["temporary_password"]
    assert len(client.get(url).json()) == 2
    dup = client.post(url, {"email": "ouvrier@test.fr", "role": "viewer"}, format="json")
    assert dup.status_code == 400
