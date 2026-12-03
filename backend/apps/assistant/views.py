import uuid

from django.conf import settings
from django.shortcuts import get_object_or_404
from pydantic import ValidationError as PydanticValidationError
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.core.access import accessible_farms, get_scope, user_can
from apps.core.roles import Role

from . import services
from .schemas import SetupProposal


def _manager_farm(request):
    try:
        farm_id = uuid.UUID(str(request.data.get("farm", "")))
    except ValueError as exc:
        raise ValidationError({"farm": "Identifiant de ferme invalide."}) from exc
    farm = get_object_or_404(accessible_farms(request.user, request).select_related("organization"), pk=farm_id)
    if not user_can(request, farm, Role.MANAGER) or not get_scope(request).has_full_farm(farm):
        raise PermissionDenied("L'assistant de configuration est réservé aux gestionnaires.")
    return farm


def _error(exc: services.AssistantError):
    return Response({"detail": exc.message}, status=exc.status)


class AssistantStatusView(APIView):
    def get(self, request):
        return Response({"enabled": settings.ASSISTANT_ENABLED, "model": settings.ASSISTANT_MODEL})


class ProposeSetupView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "assistant"

    def post(self, request):
        farm = _manager_farm(request)
        try:
            return Response(services.propose_setup(farm, str(request.data.get("description", ""))))
        except services.AssistantError as exc:
            return _error(exc)


class ApplySetupView(APIView):
    def post(self, request):
        farm = _manager_farm(request)
        try:
            proposal = SetupProposal.model_validate(request.data.get("proposal") or {})
        except PydanticValidationError as exc:
            raise ValidationError({"proposal": "Proposition invalide."}) from exc
        try:
            return Response({"created": services.apply_proposal(farm, proposal, request.user)}, status=201)
        except services.AssistantError as exc:
            return _error(exc)
