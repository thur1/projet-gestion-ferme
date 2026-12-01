from rest_framework.routers import DefaultRouter

from .views import BatchViewSet, DailyLogViewSet, HealthEventViewSet, ReproductionEventViewSet, SpeciesViewSet

router = DefaultRouter()
router.register("species", SpeciesViewSet, basename="species")
router.register("batches", BatchViewSet, basename="batch")
router.register("daily-logs", DailyLogViewSet, basename="daily-log")
router.register("health-events", HealthEventViewSet, basename="health-event")
router.register("reproduction-events", ReproductionEventViewSet, basename="reproduction-event")

urlpatterns = router.urls
