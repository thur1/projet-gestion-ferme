from django.urls import path

from .views import (
    AgendaView,
    AlertsView,
    BatchLedgerView,
    BatchPerformanceView,
    DashboardView,
    ExportView,
    ProfitabilityView,
)

urlpatterns = [
    path("analytics/dashboard/", DashboardView.as_view(), name="dashboard"),
    path("analytics/profitability/", ProfitabilityView.as_view(), name="profitability"),
    path("analytics/alerts/", AlertsView.as_view(), name="alerts"),
    path("analytics/agenda/", AgendaView.as_view(), name="agenda"),
    path("analytics/batches/<uuid:pk>/", BatchPerformanceView.as_view(), name="batch-performance"),
    path("analytics/batches/<uuid:pk>/ledger/", BatchLedgerView.as_view(), name="batch-ledger"),
    path("exports/<slug:kind>.csv", ExportView.as_view(), name="export"),
]
