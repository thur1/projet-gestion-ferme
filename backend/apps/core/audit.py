import datetime
import decimal
import uuid

from django.db import models

from .models import AuditLog

IGNORED_FIELDS = {"created_at", "updated_at", "created_by"}


def _serialize(value):
    if isinstance(value, (datetime.date, datetime.datetime)):
        return value.isoformat()
    if isinstance(value, (decimal.Decimal, uuid.UUID)):
        return str(value)
    if isinstance(value, models.Model):
        return str(value.pk)
    return value


def snapshot(instance: models.Model) -> dict:
    data = {}
    for field in instance._meta.concrete_fields:
        if field.name in IGNORED_FIELDS:
            continue
        data[field.name] = _serialize(getattr(instance, field.attname))
    return data


def diff(before: dict, after: dict) -> dict:
    return {k: {"from": before.get(k), "to": v} for k, v in after.items() if before.get(k) != v}


def record(*, user, action: str, instance: models.Model, farm=None, organization=None, changes=None):
    if farm is not None and organization is None:
        organization = farm.organization
    AuditLog.objects.create(
        user=user if user and user.is_authenticated else None,
        organization=organization,
        farm=farm,
        action=action,
        model=instance._meta.verbose_name.capitalize(),
        object_id=str(instance.pk),
        object_repr=str(instance)[:255],
        changes=changes or {},
    )
