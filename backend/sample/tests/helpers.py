from contextlib import contextmanager

from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase

from sample import roles
from sample.models import Category, Item
from users import tier as tier_svc
from users.models import UserProfile

User = get_user_model()
Tier = UserProfile.Tier


def person(name: str, role=None, tier=Tier.USER):
    user = User.objects.create_user(username=name, password="x")
    UserProfile.objects.create(user=user, role=role)
    tier_svc.set_tier(user, tier)
    user.refresh_from_db()
    return user


class SampleCase(APITestCase):
    def setUp(self):
        self.editor = person("editor", roles.EDITOR)
        self.reviewer = person("reviewer", roles.REVIEWER)
        self.reader = person("reader", "role_c")
        self.nobody = person("nobody")
        self.admin = person("admin", tier=Tier.ADMIN)
        self.category = Category.objects.create(code="c1", name="분류 하나", sort_order=1)

    @contextmanager
    def assertDataQueries(self, expected: int):
        with CaptureQueriesContext(connection) as seen:
            yield
        data = [q["sql"] for q in seen.captured_queries if not q["sql"].startswith(("SAVEPOINT", "RELEASE SAVEPOINT", "ROLLBACK TO SAVEPOINT"))]
        self.assertEqual(len(data), expected, data)

    def as_user(self, user):
        self.client.force_authenticate(user)
        return self.client

    def make_item(self, title="항목", status=Item.Status.DRAFT, owner=None):
        owner = owner or self.editor
        return Item.objects.create(
            title=title, category=self.category, status=status, owner=owner, created_by=owner.pk,
        )
