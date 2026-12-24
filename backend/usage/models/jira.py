from django.db import models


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
    lead = models.ForeignKey(
        JiraUser, on_delete=models.SET_NULL, null=True, blank=True,
        db_column="lead_account_id", related_name="led_projects",
    )
    done_total = models.IntegerField(null=True, blank=True)
    created_at = models.DateTimeField(null=True, blank=True)
    created_estimated = models.BooleanField(default=False)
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
    issue_key = models.CharField(max_length=50, null=True, blank=True)
    summary = models.CharField(max_length=255, null=True, blank=True)
    due_date = models.DateField(null=True, blank=True)
    priority = models.CharField(max_length=20, null=True, blank=True)
    flagged = models.BooleanField(default=False)
    is_risk = models.BooleanField(default=False)
    is_subtask = models.BooleanField(default=False)
    start_date = models.DateField(null=True, blank=True)
    parent_key = models.CharField(max_length=50, null=True, blank=True)
    parent_summary = models.CharField(max_length=255, null=True, blank=True)
    is_deleted = models.BooleanField(default=False)

    class Meta:
        db_table = "jira_issue"
        indexes = [
            models.Index(fields=["assignee", "updated_at"], name="ix_jira_issue_assignee"),
            models.Index(fields=["reporter", "updated_at"], name="ix_jira_issue_reporter"),
            models.Index(fields=["project", "updated_at"], name="ix_jira_issue_project"),
            models.Index(fields=["is_risk"], condition=models.Q(is_risk=True), name="ix_jira_issue_risk"),
        ]
