from django.urls import include, path
from rest_framework.routers import DefaultRouter

from sample.views import CategoryViewSet, ItemNoteViewSet, ItemViewSet, OverviewView

router = DefaultRouter()
router.register("categories", CategoryViewSet, basename="sample-category")
router.register("items", ItemViewSet, basename="sample-item")
router.register("notes", ItemNoteViewSet, basename="sample-note")

urlpatterns = [
    path("overview/", OverviewView.as_view(), name="sample-overview"),
    path("", include(router.urls)),
]
