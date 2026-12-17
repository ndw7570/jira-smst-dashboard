from django.urls import path

from usage.views.dashboard import DashboardView
from usage.views.status import StatusView

urlpatterns = [
    path("dashboard/", DashboardView.as_view(), name="usage-dashboard"),
    path("status/", StatusView.as_view(), name="usage-status"),
]
