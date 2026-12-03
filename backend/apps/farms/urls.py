from rest_framework.routers import DefaultRouter

from .views import AuditLogViewSet, BuildingViewSet, FarmViewSet, OrganizationViewSet

router = DefaultRouter()
router.register("organizations", OrganizationViewSet, basename="organization")
router.register("farms", FarmViewSet, basename="farm")
router.register("buildings", BuildingViewSet, basename="building")
router.register("audit-logs", AuditLogViewSet, basename="audit-log")

urlpatterns = router.urls
