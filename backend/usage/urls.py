from django.urls import path

from usage.views.collect import CollectFullView
from usage.views.dashboard import DashboardView

urlpatterns = [
    path("dashboard/", DashboardView.as_view(), name="usage-dashboard"),
    path("collect/full/", CollectFullView.as_view(), name="usage-collect-full"),
]
