from django.db import models

from core.models.common import SoftDeleteModel


class Decision(SoftDeleteModel):
    title = models.CharField(max_length=50, default="")
    approved_by = models.IntegerField(null=True, blank=True)
    updated_by = models.IntegerField(null=True, blank=True)


class Dept(SoftDeleteModel):
    code = models.CharField(max_length=10, unique=True)


class Emp(SoftDeleteModel):
    dept = models.ForeignKey(Dept, to_field="code", on_delete=models.PROTECT, related_name="emps")


class Memo(SoftDeleteModel):
    dept = models.ForeignKey(Dept, to_field="code", on_delete=models.CASCADE, related_name="memos")
