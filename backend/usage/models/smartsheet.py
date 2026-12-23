from usage.postgres_compat import PostgresOnlyGinIndex
from django.db import models


class SsUser(models.Model):
    email = models.CharField(max_length=254, primary_key=True)
    name = models.CharField(max_length=255)
    seat_type = models.CharField(max_length=30, null=True, blank=True)
    status = models.CharField(max_length=20, null=True, blank=True)
    last_login_at = models.DateTimeField(null=True, blank=True)
    seat_changed_at = models.DateTimeField(null=True, blank=True)
    is_deleted = models.BooleanField(default=False)

    class Meta:
        db_table = "ss_user"

    def __str__(self):
        return self.email


class SsWorkspace(models.Model):
    id = models.BigIntegerField(primary_key=True)
    name = models.CharField(max_length=255)
    is_deleted = models.BooleanField(default=False)

    class Meta:
        db_table = "ss_workspace"

    def __str__(self):
        return self.name


class SsSheet(models.Model):
    id = models.BigIntegerField(primary_key=True)
    workspace = models.ForeignKey(
        SsWorkspace, on_delete=models.SET_NULL, null=True, blank=True,
        db_column="workspace_id", related_name="sheets",
    )
    name = models.CharField(max_length=255)
    owner = models.ForeignKey(
        SsUser, on_delete=models.SET_NULL, null=True, blank=True,
        db_column="owner_email", related_name="owned_sheets",
    )
    created_at = models.DateTimeField(null=True, blank=True)
    row_total = models.IntegerField(null=True, blank=True)
    done_total = models.IntegerField(null=True, blank=True)
    has_assignee_col = models.BooleanField(null=True, blank=True)
    is_deleted = models.BooleanField(default=False)

    class Meta:
        db_table = "ss_sheet"

    def __str__(self):
        return self.name


class SsSheetPerson(models.Model):
    sheet = models.ForeignKey(SsSheet, on_delete=models.CASCADE, related_name="people")
    email = models.CharField(max_length=254)
    row_total = models.IntegerField()
    done_total = models.IntegerField()
    doing_total = models.IntegerField()
    overdue_total = models.IntegerField(null=True, blank=True)
    counted_on = models.DateField()

    class Meta:
        db_table = "ss_sheet_person"
        constraints = [
            models.UniqueConstraint(fields=["sheet", "email"], name="uq_ss_sheet_person_sheet_email"),
        ]
        indexes = [models.Index(fields=["email"], name="ix_ss_sheet_person_email")]


class SsRow(models.Model):
    id = models.BigIntegerField(primary_key=True)
    sheet = models.ForeignKey(SsSheet, on_delete=models.PROTECT, related_name="rows")
    modifier = models.ForeignKey(
        SsUser, on_delete=models.SET_NULL, null=True, blank=True,
        db_column="modifier_email", related_name="modified_rows",
    )
    creator = models.ForeignKey(
        SsUser, on_delete=models.SET_NULL, null=True, blank=True,
        db_column="creator_email", related_name="created_rows",
    )
    modified_at = models.DateTimeField()
    created_at = models.DateTimeField(null=True, blank=True)
    status = models.TextField(null=True, blank=True)
    is_risk = models.BooleanField(default=False)
    risk_title = models.TextField(null=True, blank=True)
    risk_status = models.TextField(null=True, blank=True)
    risk_note = models.TextField(null=True, blank=True)
    assignees = models.JSONField(default=list)
    risk_assignee = models.TextField(null=True, blank=True)
    is_deleted = models.BooleanField(default=False)

    class Meta:
        db_table = "ss_row"
        indexes = [
            models.Index(fields=["modifier", "modified_at"], name="ix_ss_row_modifier"),
            models.Index(fields=["creator", "created_at"], name="ix_ss_row_creator"),
            models.Index(fields=["sheet", "modified_at"], name="ix_ss_row_sheet"),
            models.Index(fields=["is_risk"], condition=models.Q(is_risk=True), name="ix_ss_row_risk"),
            PostgresOnlyGinIndex(fields=["assignees"], name="gin_ss_row_assignees"),
        ]
