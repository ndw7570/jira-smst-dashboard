from django.db import models


class AuditImmutable(Exception):
    pass


class AuditQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise AuditImmutable("감사 기록은 고칠 수 없습니다.")

    def delete(self):
        raise AuditImmutable("감사 기록은 지울 수 없습니다.")


class AuditEntry(models.Model):
    SYSTEM_ROLE = "system"
    SELF_ROLE = "self"

    occurred_at = models.DateTimeField(auto_now_add=True)
    actor_id = models.IntegerField(null=True, blank=True)
    actor_name = models.CharField(max_length=150)
    actor_role = models.CharField(max_length=20)
    action = models.CharField(max_length=100)
    detail = models.TextField(blank=True, default="")
    target_type = models.CharField(max_length=100, blank=True, default="")
    target_id = models.CharField(max_length=64, blank=True, default="")

    objects = AuditQuerySet.as_manager()

    class Meta:
        db_table = "audit_entries"
        base_manager_name = "objects"
        indexes = [
            models.Index(fields=["-occurred_at"], name="ix_audit_time"),
            models.Index(fields=["target_type", "target_id", "-occurred_at"], name="ix_audit_target_time"),
        ]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise AuditImmutable("감사 기록은 고칠 수 없습니다.")
        kwargs["force_insert"] = True
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise AuditImmutable("감사 기록은 지울 수 없습니다.")

    def __str__(self):
        return f"{self.actor_name} {self.action}"
