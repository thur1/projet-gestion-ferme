from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from apps.core.views import HealthView

api_patterns = [
    path("health/", HealthView.as_view(), name="health"),
    path("auth/", include("apps.accounts.urls")),
    path("", include("apps.farms.urls")),
    path("", include("apps.livestock.urls")),
    path("", include("apps.inventory.urls")),
    path("", include("apps.finance.urls")),
    path("", include("apps.analytics.urls")),
    path("assistant/", include("apps.assistant.urls")),
    path("", include("apps.staff.urls")),
    path("schema/", SpectacularAPIView.as_view(), name="schema"),
    path("docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="docs"),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include(api_patterns)),
]
