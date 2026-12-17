from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.contrib.auth.models import User

from users.models import UserProfile
from users.roles import role_label


class UserProfileInline(admin.StackedInline):
    model = UserProfile
    can_delete = False
    extra = 0


class UserWithProfileAdmin(UserAdmin):
    inlines = [UserProfileInline]
    list_display = ("username", "email", "_role", "is_superuser", "is_active")

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.display(description="역할")
    def _role(self, obj):
        profile = getattr(obj, "profile", None)
        return role_label(profile.role) if profile and profile.role else "—"


admin.site.unregister(User)
admin.site.register(User, UserWithProfileAdmin)
