from django.contrib import admin

from .models import Batch, DailyLog, HealthEvent, ReproductionEvent, Species


@admin.register(Species)
class SpeciesAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "category", "production", "gestation_days")
    list_filter = ("category", "production")


@admin.register(Batch)
class BatchAdmin(admin.ModelAdmin):
    list_display = ("code", "farm", "species", "building", "start_date", "initial_count", "status")
    list_filter = ("status", "species__category")
    search_fields = ("code", "name")


@admin.register(DailyLog)
class DailyLogAdmin(admin.ModelAdmin):
    list_display = ("batch", "date", "mortality", "culls", "feed_kg", "eggs", "milk_l", "avg_weight_kg")
    date_hierarchy = "date"


@admin.register(HealthEvent)
class HealthEventAdmin(admin.ModelAdmin):
    list_display = ("date", "farm", "batch", "kind", "title", "status", "withdrawal_days")
    list_filter = ("kind", "status")


@admin.register(ReproductionEvent)
class ReproductionEventAdmin(admin.ModelAdmin):
    list_display = ("date", "batch", "kind", "female_id", "result", "expected_date")
    list_filter = ("kind",)
