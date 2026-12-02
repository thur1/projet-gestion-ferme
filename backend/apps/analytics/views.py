import csv
import uuid

from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.access import accessible_farms
from apps.finance.models import Transaction
from apps.livestock.models import Batch, HealthEvent

from . import services


def _farm(request):
    farm_id = request.query_params.get("farm")
    if not farm_id:
        raise ValidationError({"farm": "Paramètre requis."})
    try:
        farm_id = uuid.UUID(farm_id)
    except ValueError as exc:
        raise ValidationError({"farm": "Identifiant invalide."}) from exc
    return get_object_or_404(accessible_farms(request.user), pk=farm_id)


class DashboardView(APIView):
    def get(self, request):
        farm = _farm(request)
        try:
            days = min(max(int(request.query_params.get("days", 30)), 7), 365)
        except ValueError as exc:
            raise ValidationError({"days": "Valeur invalide."}) from exc
        return Response(services.farm_dashboard(farm, days))


class ProfitabilityView(APIView):
    def get(self, request):
        include_closed = request.query_params.get("status") != "active"
        return Response(services.farm_profitability(_farm(request), include_closed))


class AlertsView(APIView):
    def get(self, request):
        return Response(services.farm_alerts(_farm(request)))


class AgendaView(APIView):
    def get(self, request):
        return Response(services.farm_agenda(_farm(request)))


class BatchPerformanceView(APIView):
    def get(self, request, pk):
        farms = accessible_farms(request.user)
        batch = get_object_or_404(Batch.objects.select_related("species", "building"), pk=pk, farm__in=farms)
        return Response(services.batch_performance(batch))


class ExportView(APIView):
    """Exports CSV réglementaires et comptables (séparateur « ; », compatible Excel FR)."""

    EXPORTS = {"registre-sanitaire", "lots", "operations"}

    def get(self, request, kind):
        if kind not in self.EXPORTS:
            raise ValidationError({"kind": "Export inconnu."})
        farm = _farm(request)
        response = HttpResponse(content_type="text/csv; charset=utf-8")
        filename = f"{kind}-{farm.name}-{timezone.localdate():%Y%m%d}.csv".replace(" ", "_")
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        response.write("﻿")
        writer = csv.writer(response, delimiter=";")
        getattr(self, f"_export_{kind.replace('-', '_')}")(writer, farm)
        return response

    def _export_registre_sanitaire(self, writer, farm):
        writer.writerow(["Date", "Lot", "Type", "Statut", "Intitulé", "Produit", "Posologie", "Animaux",
                         "Vétérinaire", "Délai d'attente (j)", "Fin du délai", "Rappel", "Saisi par", "Notes"])
        for ev in HealthEvent.objects.filter(farm=farm).select_related("batch", "created_by").order_by("date"):
            writer.writerow([
                ev.date.strftime("%d/%m/%Y"), ev.batch.code if ev.batch else "", ev.get_kind_display(),
                ev.get_status_display(), ev.title, ev.product, ev.dose, ev.animals_count or "", ev.veterinarian,
                ev.withdrawal_days, ev.withdrawal_end.strftime("%d/%m/%Y") if ev.withdrawal_end else "",
                ev.next_due_date.strftime("%d/%m/%Y") if ev.next_due_date else "",
                ev.created_by.full_name if ev.created_by else "", ev.notes,
            ])

    def _export_lots(self, writer, farm):
        writer.writerow(["Code", "Désignation", "Espèce", "Bâtiment", "Entrée", "Effectif initial",
                         "Effectif actuel", "Mortalité %", "Aliment (kg)", "IC", "GMQ (g/j)", "Œufs",
                         "Lait (L)", "Recettes", "Charges", "Marge", "Statut"])
        for b in Batch.objects.filter(farm=farm).select_related("species", "building").order_by("start_date"):
            p = services.batch_performance(b, with_series=False)
            writer.writerow([
                b.code, b.name, b.species.name, b.building.name if b.building else "",
                b.start_date.strftime("%d/%m/%Y"), b.initial_count, p["current_count"], p["mortality_rate"],
                p["feed_total_kg"], p["fcr"] or "", p["adg_g"] or "", p["eggs_total"], p["milk_total_l"],
                p["income"], p["expense"], p["margin"], b.get_status_display(),
            ])

    def _export_operations(self, writer, farm):
        writer.writerow(["Date", "Sens", "Catégorie", "Libellé", "Montant", "Lot", "Tiers", "Référence"])
        for t in Transaction.objects.filter(farm=farm).select_related("batch").order_by("date"):
            writer.writerow([
                t.date.strftime("%d/%m/%Y"), t.get_kind_display(), t.get_category_display(), t.label,
                str(t.signed_amount).replace(".", ","), t.batch.code if t.batch else "", t.counterparty,
                t.reference,
            ])
