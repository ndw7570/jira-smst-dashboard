from django.db import models

from core.models.common import SoftDeleteModel


class Category(SoftDeleteModel):
    code = models.CharField(max_length=30)
    name = models.CharField(max_length=50)
    sort_order = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "sample_categories"
        verbose_name = "샘플 분류"
        ordering = ("sort_order", "id")
        constraints = [
            models.UniqueConstraint(
                fields=["code"], condition=models.Q(is_deleted=False), name="uq_sample_category_code_alive",
            ),
        ]

    def __str__(self):
        return self.name
