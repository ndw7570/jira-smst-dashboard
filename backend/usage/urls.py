from django.urls import path

from usage.views.dashboard import DashboardView

urlpatterns = [
    path("dashboard/", DashboardView.as_view(), name="usage-dashboard"),
]
