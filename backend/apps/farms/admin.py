from django.contrib import admin

from .models import Building, Farm, Membership, Organization


class MembershipInline(admin.TabularInline):
    model = Membership
    extra = 0
    autocomplete_fields = ["user"]


@admin.register(Organization)
class OrganizationAdmin(admin.ModelAdmin):
    list_display = ("name", "currency", "created_at")
    search_fields = ("name",)
    inlines = [MembershipInline]


@admin.register(Farm)
class FarmAdmin(admin.ModelAdmin):
    list_display = ("name", "organization", "location", "is_active")
    list_filter = ("is_active",)
    search_fields = ("name", "location")


@admin.register(Building)
class BuildingAdmin(admin.ModelAdmin):
    list_display = ("name", "farm", "kind", "capacity", "is_active")
    list_filter = ("kind", "is_active")
