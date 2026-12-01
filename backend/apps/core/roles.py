from django.db import models


class Role(models.TextChoices):
    OWNER = "owner", "Propriétaire"
    MANAGER = "manager", "Gestionnaire"
    WORKER = "worker", "Opérateur"
    VIEWER = "viewer", "Lecteur"


ROLE_LEVEL = {Role.VIEWER: 1, Role.WORKER: 2, Role.MANAGER: 3, Role.OWNER: 4}


def has_role(role: str | None, required: str) -> bool:
    if role is None:
        return False
    return ROLE_LEVEL[Role(role)] >= ROLE_LEVEL[Role(required)]
