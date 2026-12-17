import json
from pathlib import Path

from django.test import SimpleTestCase

from usage.services.judge import build, judge

GOLDEN_DIR = Path(__file__).resolve().parent / "golden"


def load_golden(name):
    with open(GOLDEN_DIR / name, encoding="utf-8") as golden_file:
        return json.load(golden_file)


class JudgeGoldenTest(SimpleTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.golden_input = load_golden("input.json")
        cls.expected_R = load_golden("expected.json")

    def judged(self, J_data="golden", S_data="golden"):
        return judge(
            self.golden_input["J_data"] if J_data == "golden" else J_data,
            self.golden_input["S_data"] if S_data == "golden" else S_data,
            self.golden_input["now_ms"],
        )

    def test_build_matches_original_including_key_and_list_order(self):
        actual_R = build(self.golden_input["J_data"], self.golden_input["S_data"], self.golden_input["now_ms"])
        self.assertEqual(actual_R, self.expected_R)
        self.assertEqual(json.dumps(actual_R, ensure_ascii=False), json.dumps(self.expected_R, ensure_ascii=False))

    def test_judge_R_is_build_result(self):
        self.assertEqual(self.judged().R, self.expected_R)

    def test_jira_accounts_cover_every_target_account_before_merge(self):
        users = self.golden_input["J_data"]["users"]
        jira_accounts = self.judged().jira_accounts
        outsider_ids = set(jira_accounts) - set(users)
        self.assertEqual(len(jira_accounts), len(users) + self.expected_R["J"]["outsiders"])
        self.assertEqual(outsider_ids, {"acc-101", "acc-103"})

    def test_ss_accounts_cover_every_target_seat_by_lowercase_email(self):
        ss_accounts = self.judged().ss_accounts
        self.assertEqual(len(ss_accounts), self.expected_R["S"]["seats"])
        self.assertIn("oh.sehun@example.com", ss_accounts)

    def test_account_results_keep_unmerged_boundaries(self):
        jira_accounts = self.judged().jira_accounts
        T7 = self.expected_R["T7"]
        T30 = self.expected_R["T30"]
        self.assertEqual(jira_accounts["acc-003"], {"a7": 1, "a30": 1, "last": T7, "st": "act"})
        self.assertEqual(jira_accounts["acc-004"], {"a7": 0, "a30": 1, "last": T30, "st": "low"})
        self.assertEqual(jira_accounts["acc-006"], {"a7": 0, "a30": 0, "last": None, "st": "none"})
        self.assertEqual(jira_accounts["acc-007"]["st"], "none")
        self.assertEqual(jira_accounts["acc-008"], {"a7": 0, "a30": 1, "last": T7 - 1, "st": "low"})

    def test_missing_jira_data_gives_null_J(self):
        judged = self.judged(J_data=None)
        self.assertIsNone(judged.R["J"])
        self.assertEqual(judged.jira_accounts, {})
        self.assertIsNotNone(judged.R["S"])

    def test_missing_smartsheet_data_gives_null_S(self):
        judged = self.judged(S_data=None)
        self.assertIsNone(judged.R["S"])
        self.assertEqual(judged.ss_accounts, {})
        self.assertTrue(all(person["s"] is None for person in judged.R["persons"]))
