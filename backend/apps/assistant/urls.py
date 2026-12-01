from django.urls import path

from .views import ApplySetupView, AssistantStatusView, ProposeSetupView

urlpatterns = [
    path("status/", AssistantStatusView.as_view(), name="assistant-status"),
    path("setup/propose/", ProposeSetupView.as_view(), name="assistant-propose"),
    path("setup/apply/", ApplySetupView.as_view(), name="assistant-apply"),
]
