from django.contrib import admin

from .models import StockItem, StockMovement


@admin.register(StockItem)
class StockItemAdmin(admin.ModelAdmin):
    list_display = ("name", "farm", "category", "quantity", "unit", "reorder_level", "avg_unit_cost")
    list_filter = ("category",)
    search_fields = ("name",)


@admin.register(StockMovement)
class StockMovementAdmin(admin.ModelAdmin):
    list_display = ("date", "item", "kind", "quantity", "delta", "unit_cost", "batch")
    list_filter = ("kind",)
