from django.conf import settings
from django.db import models

from core.models.common import SoftDeleteModel


class Item(SoftDeleteModel):
    class Status(models.TextChoices):
        DRAFT = "draft", "작성"
        SUBMITTED = "submitted", "제출"
        APPROVED = "approved", "승인"
        REJECTED = "rejected", "반려"

    title = models.CharField(max_length=100)
    body = models.TextField(blank=True, default="")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.DRAFT)
    category = models.ForeignKey("sample.Category", on_delete=models.PROTECT, related_name="items")
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+",
    )
    created_by = models.IntegerField(null=True, blank=True)
    approved_by = models.IntegerField(null=True, blank=True)
    approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "sample_items"
        verbose_name = "샘플 항목"
        indexes = [models.Index(fields=["status", "-id"], name="ix_sample_item_status")]

    def __str__(self):
        return self.title


class ItemNote(SoftDeleteModel):
    item = models.ForeignKey(Item, on_delete=models.CASCADE, related_name="notes")
    body = models.CharField(max_length=500)
    created_by = models.IntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "sample_item_notes"
        verbose_name = "샘플 메모"
        ordering = ("id",)

    def __str__(self):
        return self.body[:30]
