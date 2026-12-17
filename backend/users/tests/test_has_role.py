from django.contrib.auth import get_user_model
from django.test import TestCase

from users.models import UserProfile
from users.roles import grantable_roles, has_role, role_choices
from users.tier import grantable_tiers

User = get_user_model()


def user(role=None, tier=UserProfile.Tier.USER) -> User:
    u = User.objects.create(username=f"hr-{role}-{tier}")
    UserProfile.objects.create(user=u, role=role, tier=tier)
    return u


class HasRoleTest(TestCase):
    def test_matching_role_passes(self):
        self.assertTrue(has_role(user("role_b"), ("role_b",)))

    def test_other_role_is_blocked(self):
        self.assertFalse(has_role(user("role_a"), ("role_b",)))

    def test_no_role_is_blocked(self):
        self.assertFalse(has_role(user(), ("role_b",)))

    def test_an_admin_tier_passes_everything(self):
        boss = user(tier=UserProfile.Tier.ADMIN)
        self.assertTrue(has_role(boss, ("role_b",)))
        self.assertTrue(has_role(boss, ("role_a",)))

    def test_no_tier_passes_an_empty_table(self):
        for t in UserProfile.Tier.values:
            self.assertFalse(has_role(user(tier=t), ()), t)

    def test_nobody_else_passes_an_empty_table(self):
        self.assertFalse(has_role(user("role_a"), ()))

    def test_anonymous_is_blocked(self):
        from django.contrib.auth.models import AnonymousUser

        self.assertFalse(has_role(AnonymousUser(), ("role_a",)))

    def test_none_is_blocked(self):
        self.assertFalse(has_role(None, ("role_a",)))


class GrantChainTest(TestCase):
    def who(self, name, role=None, tier=UserProfile.Tier.USER):
        u = User.objects.create_user(username=name, password="x")
        UserProfile.objects.create(user=u, role=role, tier=tier)
        return u

    def test_a_role_without_a_tier_grants_nothing(self):
        for role in ("role_c", "role_b",
                     "role_a"):
            self.assertEqual(grantable_roles(self.who(f"c-{role}", role)), (), role)

    def test_an_admin_grants_every_role(self):
        boss = self.who("c-admin", tier=UserProfile.Tier.ADMIN)

        for role, _ in role_choices():
            self.assertIn(role, grantable_roles(boss), role)

    def test_there_are_exactly_four_tiers_in_rank_order(self):
        from users.tier import RANK

        self.assertEqual(UserProfile.Tier.values, ["user", "operator", "admin", "master"])
        self.assertEqual([RANK[t] for t in UserProfile.Tier.values], [0, 1, 2, 3])

    def test_an_operator_grants_no_tier(self):
        self.assertEqual(grantable_tiers(self.who("c-op", tier=UserProfile.Tier.OPERATOR)), ())

    def test_an_operator_has_no_full_power(self):
        op = self.who("c-op2", role="role_a", tier=UserProfile.Tier.OPERATOR)

        self.assertTrue(has_role(op, ("role_a",)))
        self.assertFalse(has_role(op, ("role_b",)))

    def test_the_all_role_goes_to_the_admin_tier(self):
        from users.roles import assignable_roles

        self.assertIn("all", assignable_roles(UserProfile.Tier.ADMIN))
        self.assertNotIn("all", assignable_roles(UserProfile.Tier.USER))

    def test_a_system_admin_receives_no_role(self):
        from users.roles import assignable_roles

        self.assertEqual(assignable_roles(UserProfile.Tier.SYSTEM_ADMIN), ())
        for t in UserProfile.Tier.values:
            if t != UserProfile.Tier.SYSTEM_ADMIN:
                self.assertTrue(assignable_roles(t), t)

    def test_an_admin_cannot_set_a_tier_of_its_own(self):
        boss = self.who("c-admin2", tier=UserProfile.Tier.ADMIN)

        self.assertEqual(grantable_tiers(boss), (UserProfile.Tier.USER, UserProfile.Tier.OPERATOR))

    def test_a_system_admin_sets_admin(self):
        boss = self.who("c-sysadmin", tier=UserProfile.Tier.SYSTEM_ADMIN)

        self.assertEqual(grantable_tiers(boss), (UserProfile.Tier.USER, UserProfile.Tier.OPERATOR, UserProfile.Tier.ADMIN))

    def test_a_plain_user_sets_nothing(self):
        self.assertEqual(grantable_tiers(self.who("c-user")), ())
