from django.contrib import admin

from usage.models import CollectRun, DailyUsage, JiraIssue, JiraProject, JiraUser, SsRow, SsSheet, SsUser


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
    list_display = ("email", "name", "seat_type", "status", "last_login_at", "is_deleted")
    search_fields = ("email", "name")


@admin.register(SsSheet)
class SsSheetAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "is_deleted")
    search_fields = ("name",)


@admin.register(SsRow)
class SsRowAdmin(admin.ModelAdmin):
    list_display = ("id", "sheet", "modifier", "modified_at", "is_risk", "is_deleted")
    raw_id_fields = ("sheet", "modifier", "creator")


@admin.register(DailyUsage)
class DailyUsageAdmin(admin.ModelAdmin):
    list_display = ("day", "tool", "user_key", "status", "last_active_at")
    list_filter = ("tool", "status")


@admin.register(CollectRun)
class CollectRunAdmin(admin.ModelAdmin):
    list_display = ("id", "kind", "tool", "status", "started_at", "finished_at", "api_calls")
    list_filter = ("tool", "kind", "status")
