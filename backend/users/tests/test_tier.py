from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from core.models.audit import AuditEntry
from users import tier as tier_svc
from users.models import UserProfile

User = get_user_model()
Tier = UserProfile.Tier


def who(name: str, tier=Tier.USER, role=None, active=True) -> User:
    user = User.objects.create_user(username=name, password="x", is_active=active)
    UserProfile.objects.create(user=user, role=role)
    tier_svc.set_tier(user, tier)
    user.refresh_from_db()
    return user


class ChainTest(APITestCase):
    def setUp(self):
        self.master = who("t-master", Tier.SYSTEM_ADMIN)
        self.admin = who("t-admin", Tier.ADMIN)
        self.user = who("t-user", role="role_a")

    def patch(self, actor, target, tier):
        self.client.force_authenticate(actor)
        return self.client.patch(
            f"/users/accounts/{target.pk}/tier/", {"tier": tier}, format="json",
        )

    def test_a_master_sets_an_admin(self):
        res = self.patch(self.master, self.user, Tier.ADMIN)

        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(tier_svc.tier_of(User.objects.get(pk=self.user.pk)),
                         Tier.ADMIN)

    def test_an_admin_cannot_set_an_admin(self):
        res = self.patch(self.admin, self.user, Tier.ADMIN)

        self.assertEqual(res.status_code, 403)

    def test_an_admin_may_still_push_someone_down_to_user(self):
        other = who("t-other", Tier.USER, role="role_a")

        self.assertEqual(self.patch(self.admin, other, Tier.USER).status_code, 409)

    def test_a_plain_user_sets_nothing(self):
        res = self.patch(self.user, self.admin, Tier.USER)

        self.assertEqual(res.status_code, 403)

    def test_nobody_sets_their_own(self):
        res = self.patch(self.master, self.master, Tier.USER)

        self.assertEqual(res.status_code, 403)

    def test_an_upper_tier_cannot_be_pushed_down(self):
        res = self.patch(self.admin, self.master, Tier.USER)

        self.assertEqual(res.status_code, 403)
        self.assertEqual(tier_svc.tier_of(User.objects.get(pk=self.master.pk)),
                         Tier.SYSTEM_ADMIN)

    def test_the_last_master_is_held(self):
        other = who("t-master2", Tier.SYSTEM_ADMIN)

        self.assertEqual(self.patch(other, self.master, Tier.USER).status_code, 200)
        self.assertEqual(self.patch(other, other, Tier.USER).status_code, 403)
        self.assertEqual(
            UserProfile.objects.filter(tier=Tier.SYSTEM_ADMIN).count(), 1,
        )

    def test_setting_it_to_what_it_already_is_is_refused(self):
        res = self.patch(self.master, self.admin, Tier.ADMIN)

        self.assertEqual(res.status_code, 409)
        self.assertIn("이미", res.data["message"])

    def test_a_locked_account_cannot_be_raised(self):
        locked = who("t-locked", Tier.USER, active=False)

        res = self.patch(self.master, locked, Tier.ADMIN)

        self.assertEqual(res.status_code, 409)

    def test_it_lands_in_the_audit_trail(self):
        self.patch(self.master, self.user, Tier.ADMIN)

        entry = AuditEntry.objects.filter(action="권한 변경").latest("occurred_at")
        self.assertIn(f"#{self.user.pk}", entry.detail)
        self.assertNotIn("t-user", entry.detail)
        self.assertIn("관리자", entry.detail)


class FullPowerTest(APITestCase):
    def test_an_admin_holds_every_role(self):
        from users.roles import has_role

        boss = who("fp-admin", Tier.ADMIN)

        for allowed in (("role_a",), ("role_c", "role_b")):
            self.assertTrue(has_role(boss, allowed), allowed)

    def test_a_user_holds_only_their_own(self):
        from users.roles import has_role

        person = who("fp-user", Tier.USER, role="role_a")

        self.assertTrue(has_role(person, ("role_a",)))
        self.assertFalse(has_role(person, ("role_c",)))

    def test_django_admin_opens_for_the_master_only(self):
        self.assertFalse(who("fp-a", Tier.ADMIN).is_staff)
        self.assertTrue(who("fp-m", Tier.SYSTEM_ADMIN).is_staff)

    def test_the_two_axes_never_drift(self):
        for tier in (Tier.USER, Tier.OPERATOR, Tier.ADMIN, Tier.SYSTEM_ADMIN):
            person = who(f"drift-{tier}", tier)

            self.assertEqual(tier_svc.tier_of(person), tier)
            self.assertEqual(person.is_superuser, tier == Tier.SYSTEM_ADMIN, tier)
            self.assertEqual(person.is_staff, tier == Tier.SYSTEM_ADMIN, tier)

    def test_a_lone_is_superuser_flag_grants_nothing(self):
        poked = User.objects.create_user(username="poked", password="x",
                                         is_superuser=True)
        UserProfile.objects.create(user=poked)

        self.assertEqual(tier_svc.tier_of(poked), Tier.USER)

    def test_a_createsuperuser_account_is_not_stranded(self):
        boot = User.objects.create_superuser(username="boot", password="x")

        self.assertEqual(tier_svc.tier_of(boot), Tier.SYSTEM_ADMIN)


class RoleChangeAcrossTiersTest(APITestCase):
    def setUp(self):
        self.master = who("rc-master", Tier.SYSTEM_ADMIN)
        self.admin = who("rc-admin", Tier.ADMIN, role="role_a")
        self.user = who("rc-user", Tier.USER, role="role_a")

    def patch(self, actor, target, role="role_e"):
        self.client.force_authenticate(actor)
        return self.client.patch(
            f"/users/accounts/{target.pk}/role/", {"role": role}, format="json",
        )

    def test_an_admin_cannot_touch_a_master_with_a_reason(self):
        res = self.patch(self.admin, self.master)

        self.assertEqual(res.status_code, 403)
        self.assertIn("높거나 같은 권한", res.data["message"])

    def test_an_admin_cannot_touch_a_master(self):
        self.assertEqual(self.patch(self.admin, self.master).status_code, 403)

    def test_changing_your_own_role_is_allowed(self):
        self.assertEqual(self.patch(self.admin, self.admin).status_code, 200)

    def test_a_same_tier_account_cannot_have_its_role_changed(self):
        peer = who("rc-admin2", Tier.ADMIN, role="role_a")

        res = self.patch(self.admin, peer)

        self.assertEqual(res.status_code, 403, res.data)
        peer.refresh_from_db()
        self.assertEqual(peer.profile.role, "role_a")

    def test_the_plain_path_still_works(self):
        self.assertEqual(self.patch(self.admin, self.user).status_code, 200)


class ListShowsEveryoneTest(APITestCase):
    def test_an_admin_sees_the_master(self):
        master = who("ls-master", Tier.SYSTEM_ADMIN)
        boss = who("ls-boss", Tier.ADMIN)

        self.client.force_authenticate(boss)
        body = self.client.get("/users/accounts/").data
        names = {row["username"] for row in body["results"]}

        self.assertIn(master.username, names)

    def test_an_admin_sees_everyone_above(self):
        who("ls-master2", Tier.SYSTEM_ADMIN)
        who("ls-admin0", Tier.ADMIN)
        boss = who("ls-admin", Tier.ADMIN)

        self.client.force_authenticate(boss)
        body = self.client.get("/users/accounts/").data

        self.assertEqual(len(body["results"]), 3)


class AssignableRoleTest(APITestCase):
    def setUp(self):
        self.boss = who("ar-boss", Tier.SYSTEM_ADMIN)

    def patch(self, target, role, actor=None):
        self.client.force_authenticate(actor or self.boss)
        return self.client.patch(
            f"/users/accounts/{target.pk}/role/", {"role": role}, format="json",
        )

    def test_an_admin_may_take_the_all_role(self):
        dev = who("ar-dev", Tier.ADMIN, role="role_a")

        res = self.patch(dev, "all")

        self.assertEqual(res.status_code, 200, res.data)
        dev.refresh_from_db()
        self.assertEqual(dev.profile.role, "all")

    def test_a_plain_user_may_not(self):
        person = who("ar-user", Tier.USER, role="role_a")

        self.assertEqual(self.patch(person, "all").status_code, 403)

    def test_an_admin_takes_a_seat_role(self):
        res = self.patch(who("ar-sup", Tier.ADMIN), "role_a")

        self.assertEqual(res.status_code, 200, res.data)

    def test_a_system_admin_takes_no_role_at_all(self):
        actor = who("ar-top4", Tier.SYSTEM_ADMIN)

        for role in ("role_a", "all"):
            res = self.patch(who(f"ar-sys-{role}", Tier.SYSTEM_ADMIN), role,
                             actor=actor)

            self.assertEqual(res.status_code, 403, f"{role}: {res.data}")
            self.assertIn("업무를 보는 자리가 아닙니다", res.data["message"], role)

    def test_a_stale_role_does_not_leak_into_the_audit_trail(self):
        from users.roles import actor_role_of

        boss = who("ar-stale", Tier.SYSTEM_ADMIN, role="role_b")

        self.assertEqual(boss.profile.role, "role_b")
        self.assertEqual(actor_role_of(boss), AuditEntry.SYSTEM_ROLE)

    def test_the_seats_still_work_everywhere(self):
        for name, t in [("ar-s1", Tier.USER), ("ar-s2", Tier.ADMIN)]:
            person = who(name, t, role="role_a")
            self.assertEqual(
                self.patch(person, "role_b").status_code, 200, t,
            )


class SelfRoleTest(APITestCase):
    def test_tiers_with_a_role_slot_change_their_own(self):
        for name, t in [("se-admin", Tier.ADMIN)]:
            person = who(name, t, role="role_a")
            self.client.force_authenticate(person)
            res = self.client.patch(
                f"/users/accounts/{person.pk}/role/",
                {"role": "role_b"}, format="json",
            )
            self.assertEqual(res.status_code, 200, f"{t}: {res.data}")

    def test_changing_your_own_role_leaves_no_audit_line(self):
        person = who("se-noaudit", Tier.ADMIN, role="role_a")
        before = AuditEntry.objects.count()

        self.client.force_authenticate(person)
        res = self.client.patch(
            f"/users/accounts/{person.pk}/role/",
            {"role": "role_b"}, format="json",
        )

        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(AuditEntry.objects.count(), before)

    def test_changing_someone_elses_role_still_leaves_one(self):
        boss = who("se-boss", Tier.ADMIN)
        person = who("se-target", Tier.USER, role="role_a")
        before = AuditEntry.objects.count()

        self.client.force_authenticate(boss)
        res = self.client.patch(
            f"/users/accounts/{person.pk}/role/",
            {"role": "role_b"}, format="json",
        )

        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(AuditEntry.objects.count(), before + 1)

    def test_the_only_admin_is_not_stuck(self):
        alone = who("se-alone", Tier.ADMIN, role="role_a")

        self.client.force_authenticate(alone)
        res = self.client.patch(
            f"/users/accounts/{alone.pk}/role/",
            {"role": "role_c"}, format="json",
        )

        self.assertEqual(res.status_code, 200, res.data)
        alone.refresh_from_db()
        self.assertEqual(alone.profile.role, "role_c")

    def test_changing_your_role_does_not_lock_you_out(self):
        person = who("se-back", Tier.ADMIN, role="role_a")
        self.client.force_authenticate(person)
        self.client.patch(
            f"/users/accounts/{person.pk}/role/",
            {"role": "role_d"}, format="json",
        )

        back = self.client.patch(
            f"/users/accounts/{person.pk}/role/",
            {"role": "role_a"}, format="json",
        )

        self.assertEqual(back.status_code, 200, back.data)

    def test_a_plain_user_still_cannot(self):
        person = who("se-plain", Tier.USER, role="role_a")

        self.client.force_authenticate(person)
        res = self.client.patch(
            f"/users/accounts/{person.pk}/role/",
            {"role": "role_b"}, format="json",
        )

        self.assertEqual(res.status_code, 403)

    def test_an_admin_still_cannot_change_their_own_tier(self):
        dev = who("se-dev2", Tier.ADMIN)

        self.client.force_authenticate(dev)
        res = self.client.patch(
            f"/users/accounts/{dev.pk}/tier/", {"tier": Tier.USER}, format="json",
        )

        self.assertEqual(res.status_code, 403)


class RoleOrderTest(APITestCase):
    def test_the_all_role_comes_first_for_an_admin(self):
        from users.roles import SEAT_ROLES, assignable_roles

        got = assignable_roles(Tier.ADMIN)

        self.assertEqual(got[0], "all")
        self.assertEqual(tuple(got[1:]), tuple(SEAT_ROLES))


class LastSystemAdminTest(APITestCase):
    def demote(self, actor, target):
        self.client.force_authenticate(actor)
        return self.client.patch(
            f"/users/accounts/{target.pk}/tier/", {"tier": Tier.USER}, format="json",
        )

    def test_a_flag_only_system_admin_counts(self):
        boot = User.objects.create_superuser(username="lm-boot", password="x")
        listed = who("lm-listed", Tier.SYSTEM_ADMIN)

        self.assertEqual(self.demote(boot, listed).status_code, 200)

    def test_a_locked_system_admin_does_not_count(self):
        actor = who("lm-actor", Tier.SYSTEM_ADMIN)
        locked = who("lm-locked", Tier.SYSTEM_ADMIN)
        User.objects.filter(pk=locked.pk).update(is_active=False)

        self.assertEqual(self.demote(locked, actor).status_code, 409)

    def test_the_count_is_taken_under_a_lock(self):
        target = who("lm-b", Tier.SYSTEM_ADMIN)

        self.assertTrue(tier_svc.other_system_admin_holders(target).query.select_for_update)

    def test_the_locked_count_has_no_outer_join(self):
        target = who("lm-c", Tier.SYSTEM_ADMIN)

        self.assertNotIn("JOIN", str(tier_svc.other_system_admin_holders(target).query))
