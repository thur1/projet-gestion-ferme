"""Calcul des indicateurs techniques et économiques (KPI)."""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from django.db.models import F, Max, Q, Sum
from django.utils import timezone

from apps.farms.models import Building, Farm
from apps.finance.models import Transaction
from apps.inventory.models import StockItem, StockMovement
from apps.livestock.models import Batch, DailyLog, HealthEvent, ReproductionEvent, Species


def _f(value, digits: int = 2):
    if value is None:
        return None
    return round(float(value), digits)


def fr_num(value) -> str:
    """Nombre au format français (virgule décimale, espace des milliers)."""
    text = f"{float(value):,.2f}".rstrip("0").rstrip(".")
    return text.replace(",", "\u202f").replace(".", ",")


def _pct(num, den, digits: int = 2):
    return round(float(num) / float(den) * 100, digits) if den else None


# --------------------------------------------------------------------------- Lot
def batch_finance(batches) -> dict:
    rows = (
        Transaction.objects.filter(batch__in=batches).values("batch")
        .annotate(income=Sum("amount", filter=Q(kind=Transaction.Kind.INCOME)),
                  expense=Sum("amount", filter=Q(kind=Transaction.Kind.EXPENSE)))
    )
    result = {row["batch"]: {**row, "sales": [], "by_category": {}} for row in rows}
    for batch_id, category, total in (
        Transaction.objects.filter(batch__in=batches, kind=Transaction.Kind.EXPENSE)
        .values("batch", "category").annotate(total=Sum("amount")).values_list("batch", "category", "total")
    ):
        result[batch_id]["by_category"][category] = total
    # Ventes d'animaux (date, têtes) : elles réduisent l'effectif présent à partir de leur date.
    for batch_id, day, heads in Transaction.objects.filter(
        batch__in=batches, animals_out__isnull=False
    ).values_list("batch", "date", "animals_out"):
        result.setdefault(batch_id, {"income": None, "expense": None, "sales": [], "by_category": {}})[
            "sales"].append((day, heads))
    return result


# Familles de coûts d'un lot (comptabilité analytique)
COST_FAMILIES = [
    ("animals", "Achat des animaux"),
    ("feed", "Alimentation"),
    ("health", "Santé (soins, vaccins)"),
    ("labor", "Main-d'œuvre"),
    ("other", "Autres charges"),
]
TX_FAMILY = {"animals": "animals", "feed": "feed", "health": "health", "labor": "labor"}
STOCK_FAMILY = {"feed": "feed", "supplement": "feed", "medicine": "health", "vaccine": "health"}


def empty_consumption() -> dict:
    return {"total": Decimal(0), "by_family": defaultdict(lambda: Decimal(0)), "unpriced": {}}


def batch_consumption(batches) -> dict:
    """Sorties de stock imputées à chaque lot, valorisées au coût moyen, par famille de coût.

    `unpriced` recense les sorties d'articles sans prix d'achat connu : leur coût n'est pas compté.
    """
    result: dict = defaultdict(empty_consumption)
    for batch_id, delta, cost, category, name, unit in StockMovement.objects.filter(
        batch__in=batches, kind__in=[StockMovement.Kind.OUT, StockMovement.Kind.LOSS]
    ).values_list("batch", "delta", "unit_cost", "item__category", "item__name", "item__unit"):
        entry = result[batch_id]
        if not cost:
            key = (name, unit)
            entry["unpriced"][key] = entry["unpriced"].get(key, Decimal(0)) + abs(delta)
            continue
        amount = abs(delta) * cost
        entry["total"] += amount
        entry["by_family"][STOCK_FAMILY.get(category, "other")] += amount
    return result


# --------------------------------------------------------------- Main-d'œuvre
def employee_daily_cost(employee) -> Decimal:
    """Coût journalier calendaire d'un salarié (journaliers : 26 jours travaillés par mois)."""
    monthly = employee.pay_rate if employee.pay_basis == "monthly" else employee.pay_rate * 26
    return monthly * 12 / Decimal(365)


def labor_costs(batches) -> dict:
    """Main-d'œuvre imputée automatiquement à chaque lot.

    Chaque jour, le coût journalier d'un salarié est réparti à parts égales entre les lots qu'il suit et
    qui sont en cours ce jour-là (entre son embauche et son départ). Résultat par lot : total et détail
    par mois et par salarié.
    """
    from apps.staff.models import Employee

    today = timezone.localdate()
    wanted = {b.pk for b in batches}
    result: dict = defaultdict(lambda: {"total": Decimal(0), "lines": defaultdict(Decimal)})
    employees = Employee.objects.filter(batches__in=wanted).distinct().prefetch_related("batches")
    for emp in employees:
        daily = employee_daily_cost(emp)
        if daily <= 0:
            continue
        emp_start = emp.start_date or date.min
        emp_end = emp.end_date or today
        intervals = {}
        for b in emp.batches.all():
            start, end = max(b.start_date, emp_start), min(b.end_date or today, emp_end, today)
            if start <= end:
                intervals[b.pk] = (start, end)
        if not intervals or not wanted & intervals.keys():
            continue
        first = min(s for s, _ in intervals.values())
        last = max(e for _, e in intervals.values())
        day = first
        while day <= last:
            active = [pk for pk, (s, e) in intervals.items() if s <= day <= e]
            share = daily / len(active) if active else 0
            for pk in active:
                if pk in wanted:
                    entry = result[pk]
                    entry["total"] += share
                    entry["lines"][(day.strftime("%Y-%m"), str(emp))] += share
            day += timedelta(days=1)
    return result


def batch_performance(batch: Batch, *, with_series: bool = True, logs=None, tx=None, consumption=None,
                      labor=None) -> dict:
    """KPI d'un lot. `logs`, `tx`, `consumption` et `labor` peuvent être pré-calculés (tableau de bord)."""
    today = timezone.localdate()
    logs = sorted(logs, key=lambda log: log.date) if logs is not None else list(batch.logs.order_by("date"))
    end = batch.end_date or today
    duration = max((end - batch.start_date).days, 0)
    production = batch.species.production

    if tx is None:
        tx = batch_finance([batch]).get(batch.pk, {})
    sales = sorted(tx.get("sales", []))
    total_sold = sum(heads for _, heads in sales)

    def sold_before(day) -> int:
        return sum(heads for sale_day, heads in sales if sale_day < day)

    def sold_until(day) -> int:
        return sum(heads for sale_day, heads in sales if sale_day <= day)

    total_mortality = sum(log.mortality for log in logs)
    total_culls = sum(log.culls for log in logs)
    current = batch.initial_count - total_mortality - total_culls - total_sold
    feed_total = sum((log.feed_kg for log in logs), Decimal(0))
    eggs_total = sum(log.eggs for log in logs)
    milk_total = sum((log.milk_l for log in logs), Decimal(0))

    # Animal-jours (effectif présent chaque jour de saisie)
    animal_days = 0
    lost_before = 0
    series = []
    for log in logs:
        present = batch.initial_count - lost_before - sold_before(log.date)
        lost_before += log.mortality + log.culls
        animal_days += present
        series.append({
            "date": log.date.isoformat(),
            "present": present,
            "mortality": log.mortality,
            "feed_kg": _f(log.feed_kg),
            "eggs": log.eggs,
            "milk_l": _f(log.milk_l),
            "avg_weight_kg": _f(log.avg_weight_kg, 3),
            "laying_rate": _pct(log.eggs, present) if production == Species.Production.EGGS else None,
        })

    # Croissance
    weighings = [(log.date, log.avg_weight_kg) for log in logs if log.avg_weight_kg]
    first_point = (
        (batch.start_date, batch.initial_avg_weight_kg) if batch.initial_avg_weight_kg else
        (weighings[0] if weighings else None)
    )
    last_point = weighings[-1] if weighings else None
    adg_g = weight_gain_kg = fcr = None
    if first_point and last_point and last_point[0] > first_point[0]:
        days = (last_point[0] - first_point[0]).days
        adg_g = round(float(last_point[1] - first_point[1]) / days * 1000, 1)
        # Biomasse au jour de la dernière pesée : effectif alors présent (ventes ultérieures exclues)
        heads_then = batch.initial_count - sum(
            log.mortality + log.culls for log in logs if log.date <= last_point[0]
        ) - sold_until(last_point[0])
        biomass_gain = float(last_point[1]) * heads_then - float(first_point[1]) * batch.initial_count
        weight_gain_kg = round(biomass_gain, 1)
        feed_until = sum(
            (log.feed_kg for log in logs if first_point[0] <= log.date <= last_point[0]), Decimal(0)
        )
        if biomass_gain > 0 and feed_until > 0:
            fcr = round(float(feed_until) / biomass_gain, 2)

    # Économie
    if consumption is None:
        consumption = batch_consumption([batch]).get(batch.pk) or empty_consumption()
    consumption_cost = consumption["total"]
    families = defaultdict(lambda: Decimal(0))
    for category, amount in tx.get("by_category", {}).items():
        families[TX_FAMILY.get(category, "other")] += amount
    for family, amount in consumption["by_family"].items():
        families[family] += amount
    if labor is None:
        labor = labor_costs([batch]).get(batch.pk, {}).get("total", Decimal(0))
    families["labor"] += labor
    income = tx.get("income") or Decimal(0)
    expense = (tx.get("expense") or Decimal(0)) + consumption_cost + labor
    margin = income - expense

    unit_cost = None
    if production == Species.Production.EGGS and eggs_total:
        unit_cost = {"label": "Coût / œuf", "value": _f(expense / eggs_total, 3)}
    elif production == Species.Production.MILK and milk_total:
        unit_cost = {"label": "Coût / litre", "value": _f(expense / milk_total, 3)}
    elif weight_gain_kg and weight_gain_kg > 0:
        unit_cost = {"label": "Coût / kg produit", "value": _f(float(expense) / weight_gain_kg, 2)}

    last_log = logs[-1] if logs else None
    return {
        "batch": str(batch.pk),
        "code": batch.code,
        "production": production,
        "duration_days": duration,
        "age_days": duration + batch.initial_age_days,
        "initial_count": batch.initial_count,
        "current_count": current,
        "mortality": total_mortality,
        "culls": total_culls,
        "sold": total_sold,
        "mortality_rate": _pct(total_mortality, batch.initial_count),
        "survival_rate": _pct(current, batch.initial_count),
        "occupancy_rate": _pct(current, batch.building.capacity) if batch.building_id else None,
        "feed_total_kg": _f(feed_total),
        "feed_per_head_day_g": round(float(feed_total) / animal_days * 1000, 1) if animal_days else None,
        "eggs_total": eggs_total,
        "laying_rate": _pct(eggs_total, animal_days) if production == Species.Production.EGGS else None,
        "milk_total_l": _f(milk_total),
        "milk_per_head_day_l": _f(float(milk_total) / animal_days, 2) if animal_days and milk_total else None,
        "last_weight_kg": _f(last_point[1], 3) if last_point else None,
        "adg_g": adg_g,
        "weight_gain_kg": weight_gain_kg,
        "fcr": fcr,
        "income": _f(income),
        "expense": _f(expense),
        "consumption_cost": _f(consumption_cost),
        "costs": [{"key": key, "label": label, "amount": _f(families[key])} for key, label in COST_FAMILIES],
        "unpriced": [
            {"item": name, "quantity": _f(qty, 3), "unit": unit}
            for (name, unit), qty in consumption["unpriced"].items()
        ],
        "margin": _f(margin),
        "margin_per_head": _f(margin / batch.initial_count),
        "unit_cost": unit_cost,
        "last_log_date": last_log.date.isoformat() if last_log else None,
        "logs_count": len(logs),
        "series": series if with_series else None,
    }


# ------------------------------------------------------------------------ Ferme
def _period_totals(farm: Farm, start: date, end: date, lots=None, finance: bool = True) -> dict:
    logs = DailyLog.objects.filter(batch__farm=farm, date__gte=start, date__lte=end)
    txs = Transaction.objects.filter(farm=farm, date__gte=start, date__lte=end)
    if lots is not None:
        logs = logs.filter(batch_id__in=lots)
        txs = txs.filter(batch_id__in=lots)
    agg = logs.aggregate(
        mortality=Sum("mortality"), culls=Sum("culls"), feed=Sum("feed_kg"), eggs=Sum("eggs"), milk=Sum("milk_l"),
    )
    tx = txs.aggregate(
        income=Sum("amount", filter=Q(kind=Transaction.Kind.INCOME)),
        expense=Sum("amount", filter=Q(kind=Transaction.Kind.EXPENSE)),
    )
    income = float(tx["income"] or 0)
    expense = float(tx["expense"] or 0)
    return {
        "mortality": agg["mortality"] or 0,
        "culls": agg["culls"] or 0,
        "feed_kg": _f(agg["feed"] or 0),
        "eggs": agg["eggs"] or 0,
        "milk_l": _f(agg["milk"] or 0),
        "income": round(income, 2) if finance else None,
        "expense": round(expense, 2) if finance else None,
        "margin": round(income - expense, 2) if finance else None,
    }


MONEY_FIELDS = ("income", "expense", "consumption_cost", "margin", "margin_per_head", "unit_cost", "costs")


def strip_money(perf: dict) -> dict:
    """Retire les montants pour un membre sans accès aux finances."""
    for key in MONEY_FIELDS:
        perf[key] = None if key != "costs" else []
    return perf


def farm_dashboard(farm: Farm, days: int = 30, lots=None, finance: bool = True) -> dict:
    """Tableau de bord ; `lots` limite aux lots du périmètre (None = toute la ferme)."""
    today = timezone.localdate()
    start = today - timedelta(days=days - 1)
    prev_end = start - timedelta(days=1)
    prev_start = prev_end - timedelta(days=days - 1)

    active_qs = Batch.objects.filter(farm=farm, status=Batch.Status.ACTIVE)
    if lots is not None:
        active_qs = active_qs.filter(pk__in=lots)
    active = list(
        active_qs.with_headcount().select_related("species", "building").prefetch_related("logs").order_by("start_date")
    )
    finance_by_batch = batch_finance(active)
    consumption = batch_consumption(active)
    labor = labor_costs(active)
    headcount = sum(b.current_count for b in active)

    by_category: dict[str, dict] = {}
    labels = dict(Species.Category.choices)
    for b in active:
        cat = by_category.setdefault(b.species.category, {
            "category": b.species.category, "label": labels[b.species.category], "headcount": 0, "batches": 0,
        })
        cat["headcount"] += b.current_count
        cat["batches"] += 1

    current = _period_totals(farm, start, today, lots, finance)
    previous = _period_totals(farm, prev_start, prev_end, lots, finance)

    # Séries journalières
    daily = defaultdict(lambda: {"mortality": 0, "feed_kg": 0.0, "eggs": 0, "milk_l": 0.0})
    for row in (
        DailyLog.objects.filter(batch__in=active_qs, date__gte=start).values("date")
        .annotate(m=Sum("mortality"), f=Sum("feed_kg"), e=Sum("eggs"), mk=Sum("milk_l"))
    ):
        daily[row["date"]] = {
            "mortality": row["m"] or 0, "feed_kg": _f(row["f"] or 0), "eggs": row["e"] or 0,
            "milk_l": _f(row["mk"] or 0),
        }
    series = [
        {"date": (start + timedelta(days=i)).isoformat(), **daily[start + timedelta(days=i)]}
        for i in range(days)
    ]

    # Taux de ponte période (pondeuses actives)
    layer_heads = sum(b.current_count for b in active if b.species.production == Species.Production.EGGS)
    logged_layer_days = DailyLog.objects.filter(
        batch__in=[b for b in active if b.species.production == Species.Production.EGGS], date__gte=start
    ).values("date").distinct().count()
    laying_rate = _pct(current["eggs"], layer_heads * logged_layer_days) if layer_heads else None

    mortality_base = headcount + current["mortality"] + current["culls"]
    stock_value = sum(
        float(i.quantity * i.avg_unit_cost) for i in StockItem.objects.filter(farm=farm, is_active=True)
    )

    batches = []
    for b in active:
        perf = batch_performance(b, with_series=False, logs=list(b.logs.all()), tx=finance_by_batch.get(b.pk, {}),
                                 consumption=consumption.get(b.pk) or empty_consumption(),
                                 labor=labor[b.pk]["total"] if b.pk in labor else Decimal(0))
        perf.update({
            "species_name": b.species.name, "species_category": b.species.category,
            "building_name": b.building.name if b.building_id else None,
        })
        batches.append(perf if finance else strip_money(perf))

    buildings = Building.objects.filter(farm=farm, is_active=True)
    if lots is not None:
        buildings = buildings.filter(batches__in=active_qs).distinct()
    capacity = buildings.aggregate(t=Sum("capacity"))["t"] or 0

    return {
        "farm": str(farm.pk),
        "period_days": days,
        "period_start": start.isoformat(),
        "headcount": headcount,
        "capacity": capacity,
        "occupancy_rate": _pct(headcount, capacity),
        "active_batches": len(active),
        "by_category": sorted(by_category.values(), key=lambda c: -c["headcount"]),
        "current": {
            **current,
            "mortality_rate": _pct(current["mortality"], mortality_base),
            "laying_rate": laying_rate,
        },
        "previous": previous,
        "stock_value": round(stock_value, 2) if finance else None,
        "series": series,
        "batches": batches,
        "alerts": farm_alerts(farm, active=active, lots=lots),
        "scope": {"limited": lots is not None, "finance": finance},
    }


def farm_alerts(farm: Farm, active: list[Batch] | None = None, lots=None) -> list[dict]:
    """Alertes ; `lots` limite aux lots du périmètre (les événements de toute la ferme restent visibles)."""
    in_scope = Q() if lots is None else (Q(batch__isnull=True) | Q(batch_id__in=lots))
    today = timezone.localdate()
    alerts: list[dict] = []

    def add(level, kind, title, detail, link=None, date_=None):
        alerts.append({"level": level, "kind": kind, "title": title, "detail": detail, "link": link,
                       "date": date_.isoformat() if date_ else None})

    for item in StockItem.objects.filter(farm=farm, is_active=True, reorder_level__gt=0,
                                         quantity__lte=F("reorder_level")):
        level = "critical" if item.quantity <= 0 else "warning"
        add(level, "stock", f"Stock bas : {item.name}",
            f"{fr_num(item.quantity)} {item.unit} restant(s) — seuil {fr_num(item.reorder_level)}",
            "/stocks")

    for ev in HealthEvent.objects.filter(in_scope, farm=farm, status=HealthEvent.Status.DONE, withdrawal_days__gt=0,
                                         date__gte=today - timedelta(days=365)).select_related("batch"):
        end = ev.withdrawal_end
        if end and end >= today:
            add("warning", "withdrawal", f"Délai d'attente en cours{f' · {ev.batch.code}' if ev.batch else ''}",
                f"{ev.product or ev.title} — aucune vente avant le {end:%d/%m/%Y}", "/sante", end)

    planned = HealthEvent.objects.filter(
        in_scope, farm=farm, status=HealthEvent.Status.PLANNED, date__lte=today + timedelta(days=7)
    ).select_related("batch")
    for ev in planned:
        overdue = ev.date < today
        add("critical" if overdue else "info", "health_planned",
            f"{ev.get_kind_display()} {'en retard' if overdue else 'à prévoir'}",
            f"{ev.title}{f' · {ev.batch.code}' if ev.batch else ''} — {ev.date:%d/%m/%Y}", "/sante", ev.date)

    for ev in HealthEvent.objects.filter(
        in_scope, farm=farm, next_due_date__gte=today - timedelta(days=3), next_due_date__lte=today + timedelta(days=7),
        status=HealthEvent.Status.DONE,
    ).select_related("batch"):
        add("info", "health_reminder", f"Rappel : {ev.title}",
            f"{ev.batch.code if ev.batch else 'Ferme'} — prévu le {ev.next_due_date:%d/%m/%Y}", "/sante",
            ev.next_due_date)

    for ev in ReproductionEvent.objects.filter(
        Q() if lots is None else Q(batch_id__in=lots), batch__farm=farm, expected_date__gte=today - timedelta(days=3),
        expected_date__lte=today + timedelta(days=14),
    ).select_related("batch"):
        add("info", "birth", "Mise bas attendue",
            f"{ev.female_id or ev.batch.code} — vers le {ev.expected_date:%d/%m/%Y}", "/reproduction",
            ev.expected_date)

    if active is None:
        active_qs = Batch.objects.filter(farm=farm, status=Batch.Status.ACTIVE)
        active = list((active_qs if lots is None else active_qs.filter(pk__in=lots)).with_headcount())
    week_ago = today - timedelta(days=7)
    losses_7d = dict(
        DailyLog.objects.filter(batch__in=active, date__gt=week_ago).values_list("batch")
        .annotate(t=Sum("mortality"))
    )
    last_logs = dict(
        DailyLog.objects.filter(batch__in=active).values("batch").annotate(last=Max("date"))
        .values_list("batch", "last")
    )
    for b in active:
        last = last_logs.get(b.pk)
        lost = losses_7d.get(b.pk, 0)
        base = b.current_count + lost
        if base and lost / base > 0.02:
            add("critical", "mortality", f"Mortalité élevée · {b.code}",
                f"{lost} perte(s) sur 7 jours ({lost / base * 100:.1f} %)", f"/lots/{b.pk}")
        if last is None or (today - last).days >= 2:
            since = f"depuis le {last:%d/%m}" if last else "aucune saisie"
            add("warning", "missing_log", f"Saisie manquante · {b.code}", f"Pas de relevé journalier {since}",
                "/saisie")

    for bld in Building.objects.filter(farm=farm, is_active=True) if lots is None else []:
        occ = sum(b.current_count for b in active if b.building_id == bld.pk)
        if occ > bld.capacity:
            add("warning", "capacity", f"Surpeuplement · {bld.name}", f"{occ} têtes pour {bld.capacity} places",
                "/batiments")

    order = {"critical": 0, "warning": 1, "info": 2}
    return sorted(alerts, key=lambda a: (order[a["level"]], a["date"] or ""))


def farm_agenda(farm: Farm, days: int = 60, lots=None) -> list[dict]:
    today = timezone.localdate()
    horizon = today + timedelta(days=days)
    items: list[dict] = []
    in_scope = Q() if lots is None else (Q(batch__isnull=True) | Q(batch_id__in=lots))
    lot_scope = Q() if lots is None else Q(batch_id__in=lots)
    for ev in HealthEvent.objects.filter(in_scope, farm=farm, status=HealthEvent.Status.PLANNED,
                                         date__lte=horizon).select_related("batch"):
        items.append({"date": ev.date.isoformat(), "type": "health", "title": ev.title,
                      "subtitle": ev.get_kind_display(), "batch": ev.batch.code if ev.batch else None,
                      "overdue": ev.date < today})
    for ev in HealthEvent.objects.filter(in_scope, farm=farm, next_due_date__gte=today, next_due_date__lte=horizon,
                                         status=HealthEvent.Status.DONE).select_related("batch"):
        items.append({"date": ev.next_due_date.isoformat(), "type": "reminder", "title": f"Rappel {ev.title}",
                      "subtitle": ev.product, "batch": ev.batch.code if ev.batch else None, "overdue": False})
    for ev in ReproductionEvent.objects.filter(lot_scope, batch__farm=farm, expected_date__gte=today,
                                               expected_date__lte=horizon).select_related("batch"):
        items.append({"date": ev.expected_date.isoformat(), "type": "birth", "title": "Mise bas prévue",
                      "subtitle": ev.female_id, "batch": ev.batch.code, "overdue": False})
    for b in Batch.objects.filter(Q() if lots is None else Q(pk__in=lots), farm=farm, status=Batch.Status.ACTIVE,
                                  target_end_date__isnull=False,
                                  target_end_date__lte=horizon):
        items.append({"date": b.target_end_date.isoformat(), "type": "batch_end", "title": "Sortie prévue",
                      "subtitle": b.name or b.code, "batch": b.code, "overdue": b.target_end_date < today})
    return sorted(items, key=lambda i: i["date"])


def farm_profitability(farm: Farm, include_closed: bool = True, lots=None) -> list[dict]:
    """Compte de résultat analytique de chaque lot de la ferme (requêtes groupées)."""
    qs = Batch.objects.filter(farm=farm)
    if lots is not None:
        qs = qs.filter(pk__in=lots).select_related("species", "building").prefetch_related("logs")
    if not include_closed:
        qs = qs.filter(status=Batch.Status.ACTIVE)
    batches = list(qs.order_by("-start_date"))
    finance_by_batch = batch_finance(batches)
    consumption = batch_consumption(batches)
    labor = labor_costs(batches)
    rows = []
    for b in batches:
        perf = batch_performance(b, with_series=False, logs=list(b.logs.all()), tx=finance_by_batch.get(b.pk, {}),
                                 consumption=consumption.get(b.pk) or empty_consumption(),
                                 labor=labor[b.pk]["total"] if b.pk in labor else Decimal(0))
        perf.update({"species_name": b.species.name, "species_category": b.species.category, "status": b.status,
                     "name": b.name, "start_date": b.start_date.isoformat()})
        rows.append(perf)
    return rows


# ------------------------------------------------------------ Journal du lot
SOURCE_LABEL = {"daily_log": "Saisie journalière", "health_event": "Soin / vaccination", "manual": "Sortie de stock"}


def batch_ledger(batch: Batch) -> list[dict]:
    """Toutes les recettes et tous les coûts d'un lot, avec leur origine (somme = compte de résultat)."""
    from calendar import monthrange

    from apps.finance.models import Transaction as Tx

    today = timezone.localdate()
    lines: list[dict] = []
    for t in batch.transactions.all():
        lines.append({
            "date": t.date.isoformat(), "kind": t.kind, "family": TX_FAMILY.get(t.category, "other"),
            "label": t.label, "source": t.get_origin_display(), "origin": t.origin, "amount": _f(t.amount),
            "transaction": str(t.pk), "editable": not t.is_automatic and t.origin != Tx.Origin.SALE,
        })
    # Consommations de stock regroupées par mois, article et origine
    grouped: dict = defaultdict(lambda: {"qty": Decimal(0), "amount": Decimal(0), "unpriced": False})
    outflows = batch.stock_movements.filter(kind__in=[StockMovement.Kind.OUT, StockMovement.Kind.LOSS])
    for m in outflows.select_related("item"):
        source = "daily_log" if m.daily_log_id else "health_event" if m.health_event_id else "manual"
        key = (m.date.strftime("%Y-%m"), m.item.name, m.item.unit, m.item.category, source)
        grouped[key]["qty"] += abs(m.delta)
        grouped[key]["amount"] += abs(m.delta) * (m.unit_cost or 0)
        grouped[key]["unpriced"] |= not m.unit_cost
    for (month, name, unit, category, source), g in grouped.items():
        year, mon = map(int, month.split("-"))
        last = min(date(year, mon, monthrange(year, mon)[1]), today)
        lines.append({
            "date": last.isoformat(), "kind": "expense", "family": STOCK_FAMILY.get(category, "other"),
            "label": f"{name} — {fr_num(g['qty'])} {unit}", "source": SOURCE_LABEL[source], "origin": "stock",
            "amount": _f(g["amount"]), "unpriced": g["unpriced"], "period": month, "editable": False,
        })
    for (month, employee), amount in labor_costs([batch]).get(batch.pk, {"lines": {}})["lines"].items():
        year, mon = map(int, month.split("-"))
        last = min(date(year, mon, monthrange(year, mon)[1]), today)
        lines.append({
            "date": last.isoformat(), "kind": "expense", "family": "labor", "label": f"Salaire {employee}",
            "source": "Affectation du salarié", "origin": "labor", "amount": _f(amount), "period": month,
            "editable": False,
        })
    return sorted(lines, key=lambda line: line["date"], reverse=True)
