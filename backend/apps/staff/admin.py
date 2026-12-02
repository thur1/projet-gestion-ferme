from django.contrib import admin

from .models import Employee


@admin.register(Employee)
class EmployeeAdmin(admin.ModelAdmin):
    list_display = ("__str__", "farm", "position", "pay_basis", "pay_rate", "is_active")
    list_filter = ("pay_basis", "is_active")
