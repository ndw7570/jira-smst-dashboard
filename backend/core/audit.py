from core.models.audit import AuditEntry
from users.roles import actor_name_of, actor_role_of


def record(actor, action: str, detail: str = "", *, target=None, default_role: str | None = None) -> AuditEntry:
    return AuditEntry.objects.create(
        actor_id=getattr(actor, "pk", None),
        actor_name=actor_name_of(actor),
        actor_role=actor_role_of(actor, default=default_role),
        action=action,
        detail=detail,
        target_type=target._meta.label if target is not None else "",
        target_id=str(target.pk) if target is not None else "",
    )
