from django.test import TestCase

from core.models.audit import AuditEntry, AuditImmutable


def entry():
    return AuditEntry.objects.create(actor_name="a", actor_role="system", action="x")


class AuditIsImmutableTest(TestCase):
    def test_instance_cannot_be_changed(self):
        row = entry()
        row.action = "고침"

        with self.assertRaises(AuditImmutable):
            row.save()

    def test_instance_cannot_be_deleted(self):
        with self.assertRaises(AuditImmutable):
            entry().delete()

    def test_queryset_cannot_update_or_delete(self):
        entry()

        with self.assertRaises(AuditImmutable):
            AuditEntry.objects.all().update(action="고침")
        with self.assertRaises(AuditImmutable):
            AuditEntry.objects.all().delete()

    def test_new_entries_still_save(self):
        self.assertIsNotNone(entry().pk)
