import pytest
from rest_framework.test import APIClient

from apps.farms.models import Farm, Membership

pytestmark = pytest.mark.django_db


def test_register_creates_organization_and_farm():
    client = APIClient()
    res = client.post("/api/auth/register/", {
        "email": "Nouveau@Ferme.fr", "password": "Tr3s-solide!", "first_name": "Alex",
        "organization_name": "EARL Test", "farm_name": "Ferme Test", "currency": "xof",
    }, format="json")
    assert res.status_code == 201, res.data
    assert res.data["user"]["email"] == "nouveau@ferme.fr"
    assert "access" in res.data and "refresh" in res.data
    membership = Membership.objects.get(user__email="nouveau@ferme.fr")
    assert membership.role == "owner"
    assert membership.organization.currency == "XOF"
    assert Farm.objects.filter(organization=membership.organization, name="Ferme Test").exists()


def test_register_rejects_weak_password_and_duplicate(make_user):
    make_user(email="pris@ferme.fr")
    client = APIClient()
    res = client.post("/api/auth/register/", {
        "email": "pris@ferme.fr", "password": "12345678", "first_name": "A",
        "organization_name": "O", "farm_name": "F",
    }, format="json")
    assert res.status_code == 400
    assert "email" in res.data


def test_login_me_and_refresh(make_user):
    make_user(email="a@b.fr", password="S3cure-pass!", first_name="Ana")
    client = APIClient()
    res = client.post("/api/auth/login/", {"email": "a@b.fr", "password": "S3cure-pass!"}, format="json")
    assert res.status_code == 200
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
    me = client.get("/api/auth/me/")
    assert me.data["full_name"].startswith("Ana")
    refreshed = client.post("/api/auth/refresh/", {"refresh": res.data["refresh"]}, format="json")
    assert refreshed.status_code == 200


def test_health_is_public():
    assert APIClient().get("/api/health/").json() == {"status": "ok"}


def test_requires_authentication():
    assert APIClient().get("/api/farms/").status_code == 401
