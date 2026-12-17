from django.contrib import admin
from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from core.models.audit import AuditEntry
from users import account_delete
from users.models import UserProfile

User = get_user_model()


def plain(name: str, role="role_c", tier=UserProfile.Tier.USER) -> User:
    user = User.objects.create_user(username=name, password="x", email=f"{name}@example.com",
                                    first_name="길동", last_name="홍")
    UserProfile.objects.create(user=user, role=role, tier=tier)
    return user


def boss(name: str) -> User:
    return plain(name, tier=UserProfile.Tier.ADMIN)


class AnonymizeInsteadOfDeleteTest(APITestCase):
    def setUp(self):
        self.hr = boss("del-boss")
        self.target = plain("del-target", role="role_b")

    def remove(self, actor, target):
        self.client.force_authenticate(actor)
        return self.client.delete(f"/users/accounts/{target.pk}/")

    def test_the_row_stays_but_is_locked_and_anonymous(self):
        res = self.remove(self.hr, self.target)

        self.assertEqual(res.status_code, 200, res.data)
        row = User.objects.get(pk=self.target.pk)
        self.assertFalse(row.is_active)
        self.assertEqual(row.username, f"deleted-{self.target.pk}")
        self.assertEqual((row.email, row.first_name, row.last_name), ("", "", ""))
        self.assertFalse(row.has_usable_password())

    def test_role_and_tier_are_cleared(self):
        self.remove(self.hr, self.target)

        profile = UserProfile.objects.get(user_id=self.target.pk)
        self.assertIsNone(profile.role)
        self.assertEqual(profile.tier, UserProfile.Tier.USER)

    def test_authored_rows_keep_their_author(self):
        from core.tests.fixture_app.models import Decision

        row = Decision.objects.create(title="결정", approved_by=self.target.pk, updated_by=self.target.pk)

        self.remove(self.hr, self.target)

        row.refresh_from_db()
        self.assertEqual((row.approved_by, row.updated_by), (self.target.pk, self.target.pk))

    def test_the_same_address_can_be_issued_again(self):
        name = self.target.username

        self.remove(self.hr, self.target)

        User.objects.create_user(username=name, password="x")

    def test_the_history_keeps_who_did_it(self):
        AuditEntry.objects.create(
            actor_id=self.target.pk, actor_name="주재홍",
            actor_role="role_b", action="샘플 검토",
        )

        self.remove(self.hr, self.target)

        self.assertEqual(AuditEntry.objects.get(action="샘플 검토").actor_name, "주재홍")

    def test_removing_is_itself_recorded(self):
        self.remove(self.hr, self.target)

        self.assertTrue(
            AuditEntry.objects.filter(action="계정 삭제", detail__contains=f"#{self.target.pk}").exists(),
        )
        self.assertFalse(
            AuditEntry.objects.filter(detail__contains="del-target").exists(),
        )

    def test_doing_it_twice_is_a_conflict(self):
        self.remove(self.hr, self.target)

        self.assertEqual(self.remove(self.hr, self.target).status_code, 409)


class WhoMayRemoveTest(APITestCase):
    def setUp(self):
        self.hr = boss("who-boss")
        self.target = plain("who-target")

    def remove(self, actor, target):
        self.client.force_authenticate(actor)
        return self.client.delete(f"/users/accounts/{target.pk}/")

    def test_nobody_removes_their_own_account(self):
        self.assertEqual(self.remove(self.hr, self.hr).status_code, 403)
        self.assertTrue(User.objects.get(pk=self.hr.pk).is_active)

    def test_the_system_admin_is_never_removed(self):
        top = plain("who-sysadmin", tier=UserProfile.Tier.SYSTEM_ADMIN)

        self.assertEqual(self.remove(self.hr, top).status_code, 403)

    def test_a_peer_admin_cannot_be_removed(self):
        peer = plain("who-admin", tier=UserProfile.Tier.ADMIN)

        self.assertEqual(self.remove(self.hr, peer).status_code, 403)
        self.assertTrue(User.objects.get(pk=peer.pk).is_active)

    def test_a_system_admin_removes_an_admin(self):
        top = plain("who-top", tier=UserProfile.Tier.SYSTEM_ADMIN)
        peer = plain("who-admin2", tier=UserProfile.Tier.ADMIN)

        self.assertEqual(self.remove(top, peer).status_code, 200)

    def test_a_tier_without_granting_power_is_refused(self):
        general = plain("who-ga", role="role_e")

        self.assertEqual(self.remove(general, self.target).status_code, 403)


class NoHardDeletePathTest(APITestCase):
    def test_django_admin_cannot_delete_accounts(self):
        model_admin = admin.site._registry[User]

        self.assertFalse(model_admin.has_delete_permission(request=None))

    def test_service_never_calls_delete(self):
        import inspect

        self.assertNotIn(".delete(", inspect.getsource(account_delete))
