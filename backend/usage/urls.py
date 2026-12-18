from django.urls import path

from usage.views.collect import CollectFullView
from usage.views.dashboard import DashboardView
from usage.views.day import DayView
from usage.views.unit import UnitView

urlpatterns = [
    path("dashboard/", DashboardView.as_view(), name="usage-dashboard"),
    path("unit/", UnitView.as_view(), name="usage-unit"),
    path("day/", DayView.as_view(), name="usage-day"),
    path("collect/full/", CollectFullView.as_view(), name="usage-collect-full"),
]
