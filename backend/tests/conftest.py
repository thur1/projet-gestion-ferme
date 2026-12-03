from datetime import date, timedelta

import pytest
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.core.roles import Role
from apps.farms.models import Building, Farm, Membership, Organization
from apps.inventory.models import StockItem
from apps.livestock.models import Batch, Species


@pytest.fixture
def make_user(db):
    def _make(email="owner@test.fr", password="S3cure-pass!", **extra):
        return User.objects.create_user(email=email, password=password, **extra)

    return _make


@pytest.fixture
def org_setup(make_user):
    owner = make_user()
    org = Organization.objects.create(name="Org A")
    Membership.objects.create(user=owner, organization=org, role=Role.OWNER)
    farm = Farm.objects.create(organization=org, name="Ferme A")
    building = Building.objects.create(farm=farm, name="Poulailler", kind="poultry_house", capacity=1000)
    species = Species.objects.get(code="poulet-chair")
    batch = Batch.objects.create(farm=farm, building=building, species=species, code="L1",
                                 start_date=date.today() - timedelta(days=10), initial_count=500,
                                 initial_avg_weight_kg="0.040")
    feed = StockItem.objects.create(farm=farm, name="Aliment", category="feed", unit="kg", reorder_level=50)
    return {"owner": owner, "org": org, "farm": farm, "building": building, "batch": batch, "feed": feed,
            "species": species}


@pytest.fixture
def client_for():
    def _client(user):
        client = APIClient()
        client.force_authenticate(user)
        return client

    return _client


@pytest.fixture
def member(make_user, org_setup):
    def _member(role, email=None):
        user = make_user(email=email or f"{role}@test.fr")
        Membership.objects.create(user=user, organization=org_setup["org"], role=role)
        return user

    return _member
