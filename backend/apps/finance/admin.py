from django.contrib import admin

from .models import Transaction


@admin.register(Transaction)
class TransactionAdmin(admin.ModelAdmin):
    list_display = ("date", "farm", "kind", "category", "label", "amount", "batch")
    list_filter = ("kind", "category")
    search_fields = ("label", "counterparty", "reference")
