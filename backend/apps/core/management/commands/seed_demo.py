"""Jeu de données de démonstration réaliste (idempotent : --reset pour régénérer)."""

import math
import random
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.core.roles import Role
from apps.farms.models import Building, Farm, Membership, Organization
from apps.finance.models import Transaction
from apps.inventory import services as stock
from apps.inventory.models import StockItem, StockMovement
from apps.livestock.models import Batch, DailyLog, HealthEvent, ReproductionEvent, Species
from apps.livestock.services import sync_batch_purchase, sync_health_cost
from apps.staff.models import Employee

User = get_user_model()
# Conversion des prix de référence (exprimés en euros) ; XOF / XAF : parité fixe 1 € = 655,957 F CFA.
DEMO_EMAIL = "demo@agritrack.fr"
DEMO_PASSWORD = "Demo2026!"
D = Decimal


RATES = {
    "EUR": D("1"), "XOF": D("655.957"), "XAF": D("655.957"), "MAD": D("10.8"), "CHF": D("0.94"), "USD": D("1.08"),
}


def q(value, places="0.01"):
    return D(str(value)).quantize(D(places))


class Command(BaseCommand):
    help = "Crée un compte et une exploitation de démonstration."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Supprime puis recrée les données de démo.")
        parser.add_argument(
            "--devise", default="EUR", choices=sorted(RATES),
            help="Devise de la démo ; les prix sont convertis (parité fixe pour le franc CFA).",
        )

    @transaction.atomic
    def handle(self, *args, **opts):
        existing = User.objects.filter(email=DEMO_EMAIL).first()
        if existing and not opts["reset"]:
            self.stdout.write(self.style.WARNING("Données de démo déjà présentes (utilisez --reset)."))
            return
        if existing:
            Organization.objects.filter(memberships__user=existing).delete()
            User.objects.filter(email__in=[DEMO_EMAIL, "operateur@agritrack.fr", "veto@agritrack.fr"]).delete()

        self.currency = opts["devise"]
        self.fx = RATES[self.currency]
        self.rng = random.Random(42)
        self.today = timezone.localdate()
        self.user = User.objects.create_user(DEMO_EMAIL, DEMO_PASSWORD, first_name="Camille", last_name="Martin")
        worker = User.objects.create_user("operateur@agritrack.fr", DEMO_PASSWORD, first_name="Yanis",
                                          last_name="Robert")
        org = Organization.objects.create(
            name="GAEC des Trois Chênes (démo)", currency=self.currency, legal_id="SIRET 812 345 678 00019",
            is_demo=True,
        )
        Membership.objects.create(user=self.user, organization=org, role=Role.OWNER)
        worker_access = Membership.objects.create(user=worker, organization=org, role=Role.WORKER,
                                                  can_view_finances=False, invited_by=self.user)

        self.main_farm(org)
        self.second_farm(org)
        self.audit_trail(worker)

        # Droits fins : l'opérateur ne suit que la volaille ; le vétérinaire a un accès temporaire en lecture
        worker_access.batches.set(Batch.objects.filter(farm__organization=org, code__in=["PC-2611", "PP-2603"]))
        vet = User.objects.create_user("veto@agritrack.fr", DEMO_PASSWORD, first_name="Hélène", last_name="Le Goff")
        vet_access = Membership.objects.create(user=vet, organization=org, role=Role.VIEWER, can_view_finances=False,
                                               expires_at=self.today + timedelta(days=60), invited_by=self.user)
        vet_access.batches.set(Batch.objects.filter(farm__organization=org, code__in=["PE-2610", "TR-NAI", "VL-TPX"]))
        self.stdout.write(self.style.SUCCESS(f"Démo prête : {DEMO_EMAIL} / {DEMO_PASSWORD}"))

    # ------------------------------------------------------------------ helpers
    def day(self, offset):
        return self.today - timedelta(days=offset)

    def sp(self, code):
        return Species.objects.get(code=code)

    def item(self, farm, name, category, unit, reorder, supplier="", target=""):
        return StockItem.objects.create(farm=farm, name=name, category=category, unit=unit,
                                        reorder_level=reorder, supplier=supplier, target_category=target)

    def money(self, value, places="0.01"):
        """Convertit un prix de référence (€) dans la devise de la démo."""
        converted = D(str(value)) * self.fx
        return converted.quantize(D("1") if self.fx > 100 else D(places))

    def buy(self, item, qty, cost, offset, ref=""):
        cost = self.money(cost, "0.0001")
        mv = stock.create_movement(item=item, kind=StockMovement.Kind.IN, quantity=qty, unit_cost=cost,
                                   date=self.day(offset), reference=ref, user=self.user,
                                   reason="Livraison fournisseur")
        Transaction.objects.create(
            farm=item.farm, date=mv.date, kind=Transaction.Kind.EXPENSE,
            category=Transaction.Category.HEALTH if item.category in ("medicine", "vaccine")
            else Transaction.Category.FEED,
            label=f"Achat {item.name}", amount=q(D(qty) * cost), quantity=qty, reference=ref,
            counterparty=item.supplier, stock_movement=mv, created_by=self.user, origin="stock_purchase",
        )

    def purchase(self, batch, unit_price):
        """Prix d'achat par tête : génère la dépense « achat des animaux » du lot."""
        batch.purchase_unit_cost = self.money(unit_price)
        batch.save(update_fields=["purchase_unit_cost"])
        sync_batch_purchase(batch, self.user)

    def tx(self, farm, offset, kind, category, label, amount, batch=None, counterparty="", quantity=None,
           animals_out=None):
        origin = "sale" if kind == "income" and batch is not None else "manual"
        Transaction.objects.create(farm=farm, batch=batch, date=self.day(offset), kind=kind, category=category,
                                   label=label, amount=self.money(amount), counterparty=counterparty, quantity=quantity,
                                   animals_out=animals_out, created_by=self.user, origin=origin)

    def log(self, batch, offset, feed_item=None, **values):
        entry = DailyLog.objects.create(batch=batch, date=self.day(offset), feed_item=feed_item,
                                        created_by=self.user, **values)
        if feed_item and values.get("feed_kg"):
            stock.sync_consumption(source=entry, field="daily_log", item=feed_item, quantity=values["feed_kg"],
                                   date=entry.date, batch=batch, reason=f"Consommation lot {batch.code}",
                                   user=self.user)
        return entry

    def health(self, farm, offset, kind, title, batch=None, status="done", **extra):
        ev = HealthEvent.objects.create(farm=farm, batch=batch, date=self.day(offset), kind=kind, title=title,
                                        status=status, created_by=self.user, **extra)
        if ev.stock_item and ev.status == "done":
            stock.sync_consumption(source=ev, field="health_event", item=ev.stock_item,
                                   quantity=ev.stock_quantity, date=ev.date, batch=batch, reason=title,
                                   user=self.user)
        sync_health_cost(ev, self.user)
        return ev

    # ------------------------------------------------------------- ferme principale
    def main_farm(self, org):
        farm = Farm.objects.create(organization=org, name="Ferme du Val", code="FDV", location="Pontivy (56)",
                                   area_ha=D("86.5"), description="Exploitation polyculture-élevage.")
        ph_a = Building.objects.create(farm=farm, name="Poulailler A", code="PA", kind="poultry_house",
                                       capacity=5000, area_m2=D("520"))
        ph_b = Building.objects.create(farm=farm, name="Poulailler B", code="PB", kind="poultry_house",
                                       capacity=3200, area_m2=D("400"))
        pig = Building.objects.create(farm=farm, name="Porcherie engraissement", code="PE", kind="pigsty",
                                      capacity=220, area_m2=D("300"))
        mat = Building.objects.create(farm=farm, name="Maternité", code="MAT", kind="pigsty", capacity=30)
        barn = Building.objects.create(farm=farm, name="Stabulation laitière", code="STAB", kind="barn",
                                       capacity=60, area_m2=D("900"))

        f_start = self.item(farm, "Aliment démarrage poulet", "feed", "kg", 400, "Coop Breizh Aliments",
                            target="poultry")
        f_grow = self.item(farm, "Aliment croissance poulet", "feed", "kg", 1500, "Coop Breizh Aliments",
                            target="poultry")
        f_layer = self.item(farm, "Aliment pondeuse", "feed", "kg", 2500, "Coop Breizh Aliments",
                            target="poultry")
        f_pig = self.item(farm, "Aliment porc croissance", "feed", "kg", 1200, "Porc Nutrition SA", target="pig")
        f_sow = self.item(farm, "Aliment truie gestante", "feed", "kg", 300, "Porc Nutrition SA", target="pig")
        f_cow = self.item(farm, "Concentré vache laitière", "feed", "kg", 1000, "Coop Breizh Aliments", target="cattle")
        v_nd = self.item(farm, "Vaccin Newcastle (1000 doses)", "vaccine", "flacon", 2, "VetoPharma")
        v_gb = self.item(farm, "Vaccin Gumboro (1000 doses)", "vaccine", "flacon", 2, "VetoPharma")
        amox = self.item(farm, "Amoxicilline 50%", "medicine", "kg", D("0.5"), "VetoPharma")
        iver = self.item(farm, "Ivermectine 1%", "medicine", "L", D("0.2"), "VetoPharma")
        self.item(farm, "Copeaux de litière", "litter", "balle", 20, "Scierie du Blavet")
        litter = StockItem.objects.get(farm=farm, name="Copeaux de litière")

        # Approvisionnements
        self.buy(f_start, 3000, "0.62", 40, "BL-24871")
        self.buy(f_grow, 9000, "0.55", 30, "BL-24990")
        self.buy(f_grow, 9000, "0.56", 12, "BL-25210")
        for off, ref in ((90, "BL-23950"), (60, "BL-24402"), (30, "BL-24991")):
            self.buy(f_layer, 10000, "0.41", off, ref)
        self.buy(f_layer, 2400, "0.42", 4, "BL-25345")
        self.buy(f_pig, 7000, "0.38", 50, "PN-1182")
        self.buy(f_pig, 7000, "0.39", 30, "PN-1224")
        self.buy(f_pig, 8000, "0.39", 12, "PN-1260")
        self.buy(f_sow, 2500, "0.35", 60, "PN-1150")
        self.buy(f_cow, 6000, "0.44", 60, "BL-24400")
        self.buy(f_cow, 6000, "0.45", 25, "BL-25020")
        self.buy(v_nd, 12, "38.00", 35, "VP-8812")
        self.buy(v_gb, 8, "42.00", 35, "VP-8812")
        self.buy(amox, 3, "64.00", 50, "VP-8760")
        self.buy(iver, 1, "89.00", 70, "VP-8601")
        self.buy(litter, 60, "6.50", 45, "SB-311")

        # --- Lot poulets de chair en cours (J28) ---
        age = 28
        broiler = Batch.objects.create(farm=farm, building=ph_a, species=self.sp("poulet-chair"), code="PC-2611",
                                       name="Bande novembre", breed="Ross 308", start_date=self.day(age),
                                       initial_count=4800, initial_avg_weight_kg=D("0.042"),
                                       target_end_date=self.day(age - 42), created_by=self.user)
        self.purchase(broiler, "0.38")
        present = 4800
        for d in range(age, -1, -1):
            j = age - d
            mort = self.rng.choice([0, 1, 2, 3, 4]) if j < 7 else self.rng.choice([0, 0, 1, 1, 2])
            weight = 0.042 + 2.9 / (1 + math.exp(-(j - 28) / 7.5)) - 2.9 / (1 + math.exp(28 / 7.5))
            intake = (0.010 + j * 0.0046) * present
            item = f_start if j < 12 else f_grow
            self.log(broiler, d, feed_item=item, mortality=mort, feed_kg=q(intake), water_l=q(intake * 1.8),
                     avg_weight_kg=q(weight, "0.001") if j % 7 == 0 and j else None,
                     temperature_c=q(33 - j * 0.4 if j < 25 else 22.5, "0.1"))
            present -= mort
        self.health(farm, age - 7, "vaccination", "Vaccination Newcastle (HB1)", broiler, product="Vaccin ND HB1",
                    dose="1 dose / sujet (eau)", animals_count=4790, stock_item=v_nd, stock_quantity=5,
                    next_due_date=self.day(age - 21))
        self.health(farm, age - 14, "vaccination", "Vaccination Gumboro", broiler, product="Vaccin IBD",
                    dose="1 dose / sujet (eau)", animals_count=4770, stock_item=v_gb, stock_quantity=5)
        self.health(farm, age - 21, "vaccination", "Rappel Newcastle (La Sota)", broiler, product="Vaccin La Sota",
                    dose="1 dose / sujet", animals_count=4755, stock_item=v_nd, stock_quantity=5)
        self.health(farm, -3, "vet_visit", "Visite sanitaire pré-abattage", broiler, status="planned",
                    veterinarian="Dr Le Goff")

        # --- Lot poulets clôturé (historique) ---
        closed = Batch.objects.create(farm=farm, building=ph_a, species=self.sp("poulet-chair"), code="PC-2609",
                                      name="Bande septembre", breed="Ross 308", start_date=self.day(86),
                                      initial_count=4600, initial_avg_weight_kg=D("0.041"), created_by=self.user)
        DailyLog.objects.bulk_create([
            DailyLog(batch=closed, date=self.day(86 - j), mortality=self.rng.choice([0, 1, 2, 3]),
                     feed_kg=q((0.010 + j * 0.0046) * 4520),
                     avg_weight_kg=q(0.042 + 2.9 / (1 + math.exp(-(j - 28) / 7.5)) - 2.9 / (1 + math.exp(28 / 7.5)),
                                     "0.001") if j % 7 == 0 and j else None, created_by=self.user)
            for j in range(0, 43)
        ])
        closed.status, closed.end_date, closed.closing_reason = "closed", self.day(44), "slaughtered"
        closed.save()
        self.purchase(closed, "0.37")
        self.tx(farm, 70, "expense", "feed", "Aliment (lot PC-2609)", 9850, closed, "Coop Breizh Aliments")
        sold = closed.initial_count - sum(closed.logs.values_list("mortality", flat=True))
        self.tx(farm, 44, "income", "sale_animals", "Vente poulets à l'abattoir", sold * 2.45 * 1.45, closed,
                "Abattoir LDC Bretagne", sold, animals_out=sold)

        # --- Pondeuses ---
        layers = Batch.objects.create(farm=farm, building=ph_b, species=self.sp("poule-pondeuse"), code="PP-2603",
                                      name="Lohmann mars", breed="Lohmann Brown", start_date=self.day(250),
                                      initial_count=3000, initial_age_days=119,
                                      initial_avg_weight_kg=D("1.45"), created_by=self.user)
        self.purchase(layers, "4.2")  # poulettes prêtes à pondre
        present = 3000
        for d in range(250, 90, -1):
            m = self.rng.choice([0, 0, 0, 1])
            DailyLog.objects.create(batch=layers, date=self.day(d), mortality=m, feed_kg=q(present * 0.118),
                                    eggs=int(present * min(0.94, 0.25 + (250 - d) * 0.03)), created_by=self.user)
            present -= m
        for d in range(90, -1, -1):
            m = self.rng.choice([0, 0, 0, 1, 1])
            rate = 0.925 - (90 - d) * 0.0004 + self.rng.uniform(-0.02, 0.02)
            self.log(layers, d, feed_item=f_layer, mortality=m, feed_kg=q(present * 0.119),
                     eggs=int(present * rate), water_l=q(present * 0.23))
            present -= m
        for w in range(0, 13):
            self.tx(farm, w * 7 + 1, "income", "sale_eggs", f"Vente œufs semaine {w + 1}",
                    present * 0.92 * 7 * 0.135, layers, "Centre de conditionnement Armor", present * 6)
        self.health(farm, 60, "vaccination", "Rappel bronchite infectieuse", layers, product="Vaccin IB H120",
                    dose="nébulisation", animals_count=2930, veterinarian="Dr Le Goff")
        self.health(farm, 2, "vaccination", "Rappel Newcastle pondeuses", layers, status="planned",
                    product="Vaccin La Sota")

        # --- Porcs d'engraissement ---
        pigs = Batch.objects.create(farm=farm, building=pig, species=self.sp("porc-engraissement"), code="PE-2610",
                                    name="Engraissement octobre", breed="Large White x Piétrain",
                                    start_date=self.day(48), initial_count=200, initial_age_days=70,
                                    initial_avg_weight_kg=D("28.0"), target_end_date=self.day(-62),
                                    created_by=self.user)
        self.purchase(pigs, "62")
        present = 200
        for d in range(48, -1, -1):
            j = 48 - d
            m = 1 if self.rng.random() < 0.04 else 0
            weight = 28 + j * 0.82
            self.log(pigs, d, feed_item=f_pig, mortality=m, feed_kg=q(present * (1.55 + j * 0.022)),
                     water_l=q(present * 6), avg_weight_kg=q(weight, "0.001") if j % 14 == 0 and j else None)
            present -= m
        self.health(farm, 10, "treatment", "Toux — traitement respiratoire", pigs, product="Amoxicilline 50%",
                    cost=self.money(65),
                    dose="20 mg/kg/j pendant 5 j", animals_count=40, veterinarian="Dr Le Goff",
                    withdrawal_days=28, stock_item=amox, stock_quantity=D("0.8"),
                    notes="Case 3 et 4 isolées 48 h.")
        self.health(farm, 9, "disease", "Toux sèche cases 3-4", pigs, animals_count=40,
                    notes="Prélèvements envoyés au laboratoire LABOCEA.")

        # --- Truies ---
        sows = Batch.objects.create(farm=farm, building=mat, species=self.sp("truie"), code="TR-NAI",
                                    name="Troupeau naisseur", breed="Large White", start_date=self.day(400),
                                    initial_count=24, initial_age_days=240, created_by=self.user)
        for d in range(30, -1, -1):
            self.log(sows, d, feed_item=f_sow, feed_kg=q(24 * 2.8))
        for i, off in enumerate([101, 99, 98, 96]):
            ReproductionEvent.objects.create(batch=sows, date=self.day(off), kind="insemination",
                                             female_id=f"FR56-T{110 + i}", male_id="Piétrain PIC 408")
        for i, off in enumerate([70, 70, 69]):
            ReproductionEvent.objects.create(batch=sows, date=self.day(off), kind="pregnancy_check",
                                             female_id=f"FR56-T{110 + i}", result="positive")
        for i, (off, alive, dead) in enumerate([(26, 13, 1), (25, 12, 0), (24, 14, 2)]):
            ReproductionEvent.objects.create(batch=sows, date=self.day(off), kind="birth",
                                             female_id=f"FR56-T{120 + i}", born_alive=alive, stillborn=dead)
        ReproductionEvent.objects.create(batch=sows, date=self.day(2), kind="weaning", female_id="FR56-T118",
                                         weaned=11)
        self.tx(farm, 15, "income", "sale_animals", "Vente porcelets sevrés", 34 * 48, sows, "SICA Porc Ouest", 34)

        # --- Vaches laitières ---
        cows = Batch.objects.create(farm=farm, building=barn, species=self.sp("vache-laitiere"), code="VL-TPX",
                                    name="Troupeau Prim'Holstein", breed="Prim'Holstein",
                                    start_date=self.day(700), initial_count=46, initial_age_days=900,
                                    created_by=self.user)
        DailyLog.objects.create(batch=cows, date=self.day(200), culls=2, notes="Réforme 2 vaches", created_by=self.user)
        for d in range(60, 2, -1):
            self.log(cows, d, feed_item=f_cow, feed_kg=q(44 * 4.2), milk_l=q(44 * self.rng.uniform(26, 29)),
                     water_l=q(44 * 85))
        for m in range(0, 2):
            self.tx(farm, 5 + m * 30, "income", "sale_milk", f"Paie de lait — mois {m + 1}",
                    44 * 27.5 * 30 * 0.47, cows, "Laiterie Lactalis", 44 * 27.5 * 30)
        self.health(farm, 40, "deworming", "Déparasitage troupeau", cows, product="Ivermectine 1%",
                    dose="1 mL / 50 kg", animals_count=44, withdrawal_days=0, stock_item=iver,
                    stock_quantity=D("0.6"))
        self.health(farm, 5, "vaccination", "Vaccination FCO", cows, status="planned", veterinarian="Dr Le Goff")
        ReproductionEvent.objects.create(batch=cows, date=self.day(275), kind="insemination", female_id="FR5612345678",
                                         male_id="IA — Taureau Sakeur")
        ReproductionEvent.objects.create(batch=cows, date=self.day(280), kind="insemination", female_id="FR5612345690",
                                         male_id="IA — Taureau Sakeur")

        # Personnel : paye répartie sur les lots suivis (ou charges de la ferme)
        staff = [
            ("Yanis", "Robert", "Ouvrier avicole", 1650, [broiler, layers]),
            ("Lucie", "Le Gall", "Porchère", 1700, [pigs, sows]),
            ("Marc", "Tanguy", "Vacher", 1750, [cows]),
            ("Camille", "Martin", "Gérante", 2400, []),
        ]
        months = ["septembre", "octobre", "novembre"]
        for first, last, position, rate, lots in staff:
            emp = Employee.objects.create(farm=farm, first_name=first, last_name=last, position=position,
                                          pay_rate=self.money(rate), start_date=self.day(95))
            emp.batches.set(lots)  # coût imputé automatiquement aux lots, jour par jour
            for m, month in enumerate(months):
                Transaction.objects.create(  # paye versée : trésorerie de la ferme
                    farm=farm, date=self.day(62 - m * 30), kind="expense", category="labor", origin="payroll",
                    amount=self.money(rate), employee=emp, counterparty=str(emp),
                    label=f"Salaire {emp} — {month} 2026", created_by=self.user,
                )

        # Charges de structure
        for m in range(0, 3):
            self.tx(farm, 8 + m * 30, "expense", "energy", "Électricité et eau", 1480, None, "EDF / Eau du Morbihan")
        self.tx(farm, 33, "expense", "equipment", "Réparation chaîne d'alimentation", 860, None, "Agri Services")
        self.tx(farm, 20, "expense", "health", "Honoraires vétérinaires", 420, None, "Clinique vétérinaire du Blavet")

    # --------------------------------------------------------------- 2e ferme
    def second_farm(self, org):
        farm = Farm.objects.create(organization=org, name="Site des Collines", code="SDC", location="Josselin (56)",
                                   area_ha=D("12"))
        pond = Building.objects.create(farm=farm, name="Bassin 1", kind="pond", capacity=4000, area_m2=D("800"))
        hutch = Building.objects.create(farm=farm, name="Clapier", kind="hutch", capacity=400)
        feed = self.item(farm, "Granulés poisson 4 mm", "feed", "kg", 200, "Aqua Feed", target="fish")
        self.buy(feed, 1500, "1.10", 50)
        fish = Batch.objects.create(farm=farm, building=pond, species=self.sp("tilapia"), code="TI-01",
                                    start_date=self.day(60), initial_count=3500, initial_avg_weight_kg=D("0.010"),
                                    created_by=self.user)
        self.purchase(fish, "0.12")  # alevins
        for w in range(8, 0, -1):
            self.log(fish, w * 7, feed_item=feed, mortality=self.rng.randint(5, 20), feed_kg=q(20 + (8 - w) * 18),
                     avg_weight_kg=q(0.010 + (60 - w * 7) * 0.0045, "0.001"))
        rabbits = Batch.objects.create(farm=farm, building=hutch, species=self.sp("lapin"), code="LA-12",
                                       start_date=self.day(35), initial_count=320, initial_age_days=35,
                                       initial_avg_weight_kg=D("0.9"), created_by=self.user)
        self.purchase(rabbits, "4.5")
        for d in range(35, -1, -1):
            DailyLog.objects.create(batch=rabbits, date=self.day(d), mortality=self.rng.choice([0, 0, 0, 1]),
                                    feed_kg=q(320 * 0.13), created_by=self.user,
                                    avg_weight_kg=q(0.9 + (35 - d) * 0.036, "0.001") if d % 7 == 0 else None)

    # ----------------------------------------------------------- journal d'audit
    def audit_trail(self, worker):
        from datetime import datetime, time

        from apps.core import audit
        from apps.core.models import AuditLog

        entries = []
        for log in DailyLog.objects.filter(date__gte=self.day(3)).select_related("batch__farm"):
            entries.append((worker if log.batch.species.category == "poultry" else self.user, "create", log,
                            log.batch.farm, log.date))
        for ev in HealthEvent.objects.filter(date__gte=self.day(12)).select_related("farm"):
            entries.append((self.user, "create", ev, ev.farm, min(ev.date, self.today)))
        for b in Batch.objects.filter(status="closed").select_related("farm"):
            entries.append((self.user, "update", b, b.farm, b.end_date))
        for user, action, obj, farm, day in entries:
            audit.record(user=user, action=action, instance=obj, farm=farm,
                         changes={"status": {"from": "active", "to": "closed"}} if action == "update" else {})
            moment = time(7 + self.rng.randint(0, 10), self.rng.randint(0, 59))
            stamp = timezone.make_aware(datetime.combine(day, moment))
            AuditLog.objects.filter(pk=AuditLog.objects.latest("id").pk).update(timestamp=stamp)
