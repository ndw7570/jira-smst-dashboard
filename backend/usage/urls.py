from django.urls import path

from usage.views.collect import CollectFullView
from usage.views.dashboard import DashboardView
from usage.views.day import DayView
from usage.views.people_work import PeopleWorkTicketsView, PeopleWorkView
from usage.views.tv import TvView
from usage.views.unit import UnitView

urlpatterns = [
    path("dashboard/", DashboardView.as_view(), name="usage-dashboard"),
    path("people-work/", PeopleWorkView.as_view(), name="usage-people-work"),
    path("people-work/tickets/", PeopleWorkTicketsView.as_view(), name="usage-people-work-tickets"),
    path("unit/", UnitView.as_view(), name="usage-unit"),
    path("day/", DayView.as_view(), name="usage-day"),
    path("tv/", TvView.as_view(), name="usage-tv"),
    path("collect/full/", CollectFullView.as_view(), name="usage-collect-full"),
]
