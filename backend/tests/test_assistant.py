"""Assistant IA : le client Claude est simulé (aucun appel réseau, aucun coût)."""

from types import SimpleNamespace

import pytest

from apps.assistant import services
from apps.assistant.schemas import SetupProposal
from apps.core.roles import Role
from apps.farms.models import Building
from apps.finance.models import Transaction
from apps.inventory.models import StockItem
from apps.livestock.models import Batch

pytestmark = pytest.mark.django_db

PROPOSAL = {
    "summary": "Deux poulaillers, un lot de chair et l'aliment correspondant.",
    "buildings": [
        {"name": "Poulailler 2", "kind": "poultry_house", "capacity": 3000, "notes": ""},
        {"name": "Poulailler", "kind": "poultry_house", "capacity": 1000, "notes": "déjà existant"},
    ],
    "batches": [{
        "code": "PC-2612", "name": "Bande décembre", "species_code": "poulet-chair", "building_name": "Poulailler 2",
        "start_date": "2026-12-01", "initial_count": 2500, "initial_age_days": 1, "breed": "Cobb 500",
        "purchase_cost": 1250000,
    }],
    "stock_items": [{
        "name": "Aliment démarrage chair", "category": "feed", "unit": "kg", "target_category": "poultry",
        "quantity": 1000, "unit_cost": 350, "reorder_level": 200,
    }],
    "questions": ["Quelle est la date de sortie prévue ?"],
}


class FakeClient:
    def __init__(self, stop_reason="end_turn", payload=PROPOSAL):
        self.calls = []
        parsed = SetupProposal.model_validate(payload) if payload else None

        def parse(**kwargs):
            self.calls.append(kwargs)
            return SimpleNamespace(stop_reason=stop_reason, parsed_output=parsed)

        self.beta = SimpleNamespace(messages=SimpleNamespace(parse=parse))


@pytest.fixture
def enabled(settings, monkeypatch):
    settings.ASSISTANT_ENABLED = True
    client = FakeClient()
    monkeypatch.setattr(services, "get_client", lambda: client)
    return client


DESCRIPTION = "J'ai deux poulaillers et je viens de recevoir 2500 poussins Cobb 500 payés 1 250 000 F CFA."


def test_disabled_without_api_key(settings, org_setup, client_for):
    settings.ASSISTANT_ENABLED = False
    res = client_for(org_setup["owner"]).post(
        "/api/assistant/setup/propose/", {"farm": str(org_setup["farm"].id), "description": DESCRIPTION}, format="json")
    assert res.status_code == 503 and "ANTHROPIC_API_KEY" in res.data["detail"]
    assert client_for(org_setup["owner"]).get("/api/assistant/status/").json()["enabled"] is False


def test_propose_sends_farm_context_and_normalizes(enabled, org_setup, client_for):
    res = client_for(org_setup["owner"]).post(
        "/api/assistant/setup/propose/", {"farm": str(org_setup["farm"].id), "description": DESCRIPTION}, format="json")
    assert res.status_code == 200, res.data
    call = enabled.calls[0]
    assert call["model"] == "claude-opus-5-5" and call["output_format"] is SetupProposal
    prompt = call["messages"][0]["content"]
    assert "Poulailler (poultry_house, 1000 places)" in prompt and DESCRIPTION in prompt
    # Le bâtiment existant n'est pas recréé
    assert [b["name"] for b in res.data["buildings"]] == ["Poulailler 2"]
    assert any("existe déjà" in w for w in res.data["warnings"])


def test_propose_reserved_to_managers(enabled, org_setup, member, client_for):
    res = client_for(member(Role.WORKER)).post(
        "/api/assistant/setup/propose/", {"farm": str(org_setup["farm"].id), "description": DESCRIPTION}, format="json")
    assert res.status_code == 403
    assert not enabled.calls


@pytest.mark.parametrize("stop_reason,status", [("refusal", 422), ("max_tokens", 502)])
def test_incomplete_or_refused_answers(settings, monkeypatch, org_setup, client_for, stop_reason, status):
    settings.ASSISTANT_ENABLED = True
    monkeypatch.setattr(services, "get_client", lambda: FakeClient(stop_reason=stop_reason))
    res = client_for(org_setup["owner"]).post(
        "/api/assistant/setup/propose/", {"farm": str(org_setup["farm"].id), "description": DESCRIPTION}, format="json")
    assert res.status_code == status


def test_apply_creates_everything(org_setup, client_for):
    res = client_for(org_setup["owner"]).post(
        "/api/assistant/setup/apply/", {"farm": str(org_setup["farm"].id), "proposal": PROPOSAL}, format="json")
    assert res.status_code == 201, res.data
    assert res.data["created"] == {"buildings": 1, "batches": 1, "stock_items": 1}
    batch = Batch.objects.get(code="PC-2612")
    assert batch.building.name == "Poulailler 2" and batch.initial_count == 2500
    assert Transaction.objects.get(batch=batch).amount == 1250000
    feed = StockItem.objects.get(name="Aliment démarrage chair")
    assert feed.quantity == 1000 and feed.avg_unit_cost == 350 and feed.target_category == "poultry"


def test_apply_is_all_or_nothing(org_setup, client_for):
    bad = {**PROPOSAL, "batches": [{**PROPOSAL["batches"][0], "initial_count": 0}]}
    res = client_for(org_setup["owner"]).post(
        "/api/assistant/setup/apply/", {"farm": str(org_setup["farm"].id), "proposal": bad}, format="json")
    assert res.status_code == 400 and "effectif" in res.data["detail"]
    assert not Building.objects.filter(name="Poulailler 2").exists()
    assert not StockItem.objects.filter(name="Aliment démarrage chair").exists()


def test_apply_rejects_tampered_payload(org_setup, client_for):
    bad = {**PROPOSAL, "batches": [{**PROPOSAL["batches"][0], "species_code": "licorne"}]}
    res = client_for(org_setup["owner"]).post(
        "/api/assistant/setup/apply/", {"farm": str(org_setup["farm"].id), "proposal": bad}, format="json")
    assert res.status_code == 400
