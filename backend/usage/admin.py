from django.contrib import admin

from usage.models import (
    AccountDay, AccountEvent, Activity, CollectRun, JiraIssue, JiraProject, JiraUser, SsRow, SsSheet, SsUser,
    SsWorkspace,
)


class ReadOnlyAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(JiraUser)
class JiraUserAdmin(admin.ModelAdmin):
    list_display = ("account_id", "display_name", "email", "account_type", "active", "assignable", "is_deleted")
    search_fields = ("account_id", "display_name", "email")


@admin.register(JiraProject)
class JiraProjectAdmin(admin.ModelAdmin):
    list_display = ("id", "key", "name", "issue_total", "last_issue_update_at", "is_deleted")
    search_fields = ("key", "name")


@admin.register(JiraIssue)
class JiraIssueAdmin(admin.ModelAdmin):
    list_display = ("id", "project", "assignee", "updated_at", "status_category", "is_deleted")
    raw_id_fields = ("project", "assignee", "reporter")


@admin.register(SsUser)
class SsUserAdmin(admin.ModelAdmin):
    list_display = ("email", "name", "seat_type", "status", "last_login_at", "seat_changed_at", "is_deleted")
    search_fields = ("email", "name")


@admin.register(SsWorkspace)
class SsWorkspaceAdmin(ReadOnlyAdmin):
    list_display = ("id", "name", "is_deleted")
    search_fields = ("name",)


@admin.register(SsSheet)
class SsSheetAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "workspace", "is_deleted")
    search_fields = ("name",)


@admin.register(SsRow)
class SsRowAdmin(admin.ModelAdmin):
    list_display = ("id", "sheet", "modifier", "modified_at", "is_risk", "is_deleted")
    raw_id_fields = ("sheet", "modifier", "creator")


@admin.register(Activity)
class ActivityAdmin(ReadOnlyAdmin):
    list_display = ("day", "tool", "user_key", "unit_id", "item_id")
    list_filter = ("tool",)
    search_fields = ("user_key",)


@admin.register(AccountDay)
class AccountDayAdmin(ReadOnlyAdmin):
    list_display = ("day", "tool", "user_key")
    list_filter = ("tool",)
    search_fields = ("user_key",)


@admin.register(AccountEvent)
class AccountEventAdmin(ReadOnlyAdmin):
    list_display = ("day", "tool", "user_key", "kind", "prev_day", "reason", "changed_at")
    list_filter = ("tool", "kind", "reason")
    search_fields = ("user_key",)


@admin.register(CollectRun)
class CollectRunAdmin(admin.ModelAdmin):
    list_display = ("id", "kind", "tool", "status", "started_at", "finished_at", "api_calls")
    list_filter = ("tool", "kind", "status")
