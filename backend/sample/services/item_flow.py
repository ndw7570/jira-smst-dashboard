from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from core import audit
from sample.models import Item

Status = Item.Status

TRANSITIONS = {
    "submit": ({Status.DRAFT, Status.REJECTED}, Status.SUBMITTED),
    "approve": ({Status.SUBMITTED}, Status.APPROVED),
    "reject": ({Status.SUBMITTED}, Status.REJECTED),
}


class TransitionRefused(ValidationError):
    pass


def _locked(item_id: int) -> Item:
    return Item.objects.select_for_update().get(pk=item_id)


def _move(item: Item, step: str) -> None:
    allowed_from, target = TRANSITIONS[step]
    if item.status not in allowed_from:
        raise TransitionRefused(
            f"{item.get_status_display()} 상태에서는 {step} 할 수 없습니다."
        )
    item.status = target


@transaction.atomic
def submit(item_id: int, actor) -> Item:
    item = _locked(item_id)
    _move(item, "submit")
    item.save(update_fields=["status", "updated_at"])
    audit.record(actor, "샘플 제출", item.title, target=item)
    return item


@transaction.atomic
def approve(item_id: int, actor) -> Item:
    item = _locked(item_id)
    _move(item, "approve")
    item.approved_by = actor.pk
    item.approved_at = timezone.now()
    item.save(update_fields=["status", "approved_by", "approved_at", "updated_at"])
    audit.record(actor, "샘플 승인", item.title, target=item)
    return item


@transaction.atomic
def reject(item_id: int, actor, reason: str) -> Item:
    item = _locked(item_id)
    _move(item, "reject")
    item.save(update_fields=["status", "updated_at"])
    audit.record(actor, "샘플 반려", reason, target=item)
    return item

