from django.db import models
from usage.postgres_compat import PortableArrayField, PostgresOnlyGinIndex


class JiraUser(models.Model):
    account_id = models.CharField(max_length=128, primary_key=True)
    display_name = models.CharField(max_length=255)
    email = models.CharField(max_length=254, null=True, blank=True)
    account_type = models.CharField(max_length=20)
    active = models.BooleanField()
    assignable = models.BooleanField(default=False)
    is_deleted = models.BooleanField(default=False)

    class Meta:
        db_table = "jira_user"
        indexes = [models.Index(fields=["email"], name="ix_jira_user_email")]

    def __str__(self):
        return self.display_name


class JiraProject(models.Model):
    id = models.BigIntegerField(primary_key=True)
    key = models.CharField(max_length=20)
    name = models.CharField(max_length=255)
    issue_total = models.IntegerField(null=True, blank=True)
    last_issue_update_at = models.DateTimeField(null=True, blank=True)
    is_deleted = models.BooleanField(default=False)

    class Meta:
        db_table = "jira_project"
        constraints = [
            models.UniqueConstraint(
                fields=["key"], condition=models.Q(is_deleted=False), name="uq_jira_project_key_alive",
            ),
        ]

    def __str__(self):
        return self.key


class JiraIssue(models.Model):
    id = models.BigIntegerField(primary_key=True)
    project = models.ForeignKey(JiraProject, on_delete=models.PROTECT, related_name="issues")
    assignee = models.ForeignKey(
        JiraUser, on_delete=models.SET_NULL, null=True, blank=True,
        db_column="assignee_account_id", related_name="assigned_issues",
    )
    reporter = models.ForeignKey(
        JiraUser, on_delete=models.SET_NULL, null=True, blank=True,
        db_column="reporter_account_id", related_name="reported_issues",
    )
    updated_at = models.DateTimeField()
    created_at = models.DateTimeField()
    status_category = models.CharField(max_length=20)
    status_changed_at = models.DateTimeField(null=True, blank=True)
    editor_account_ids_7d = PortableArrayField(models.CharField(max_length=128), default=list)
    editor_account_ids_30d = PortableArrayField(models.CharField(max_length=128), default=list)
    is_deleted = models.BooleanField(default=False)

    class Meta:
        db_table = "jira_issue"
        indexes = [
            models.Index(fields=["assignee", "updated_at"], name="ix_jira_issue_assignee"),
            models.Index(fields=["reporter", "updated_at"], name="ix_jira_issue_reporter"),
            models.Index(fields=["project", "updated_at"], name="ix_jira_issue_project"),
            PostgresOnlyGinIndex(fields=["editor_account_ids_30d"], name="gin_jira_issue_editors_30d"),
        ]
