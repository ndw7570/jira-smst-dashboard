from django.urls import path

from .views import (
    AccountActiveView,
    AccountDeleteView,
    TierAssignView,
    AccountListView,
    MeView,
    PasswordChangeView,
    PasswordResetView,
    RoleAssignView,
)

urlpatterns = [
    path("me/", MeView.as_view(), name="me"),
    path("password/", PasswordChangeView.as_view(), name="password-change"),
    path("accounts/", AccountListView.as_view(), name="accounts"),
    path("accounts/<int:pk>/role/", RoleAssignView.as_view(), name="account-role"),
    path("accounts/<int:pk>/", AccountDeleteView.as_view(), name="account-delete"),
    path("accounts/<int:pk>/active/", AccountActiveView.as_view(), name="account-active"),
    path("accounts/<int:pk>/tier/", TierAssignView.as_view(), name="account-tier"),

    path("accounts/<int:pk>/password/reset/",
         PasswordResetView.as_view(), name="account-password-reset"),
]
