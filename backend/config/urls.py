from django.apps import apps
from django.contrib import admin
from django.urls import path, include
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularSwaggerView,
    SpectacularRedocView,
)
from users.views import (
    EnvelopedTokenRefreshView,
    EnvelopedTokenVerifyView,
    GoogleLoginView,
    LogoutView,
    ThrottledTokenObtainPairView,
)
from usage.views.logins import LoginListView, LoginSummaryView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("users/", include("users.urls")),
    path("users/auth/login/", ThrottledTokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("users/auth/google/", GoogleLoginView.as_view(), name="google_login"),
    path("users/auth/refresh/", EnvelopedTokenRefreshView.as_view(), name="token_refresh"),
    path("users/auth/logout/", LogoutView.as_view(), name="logout"),
    path("users/auth/verify/", EnvelopedTokenVerifyView.as_view(), name="token_verify"),

    path("api/usage/", include("usage.urls")),
    path("api/auth/logins/", LoginListView.as_view(), name="auth-logins"),
    path("api/auth/logins/summary/", LoginSummaryView.as_view(), name="auth-logins-summary"),

    path("schema/", SpectacularAPIView.as_view(), name="schema"),
    path("docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    path("redoc/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
]

if apps.is_installed("sample"):
    urlpatterns.append(path("api/sample/", include("sample.urls")))
