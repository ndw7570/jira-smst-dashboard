from datetime import date

from usage.services.period import Period
from usage.services.persons import build_persons
from usage.services.tool_summary import ToolFacts
from usage.tests.base import PostgresTestCase
from usage.tests.factories import make_jira_user, make_ss_user

TODAY = date(2026, 12, 17)
PERIOD = Period(date(2026, 12, 11), TODAY, TODAY)


def facts(accounts, used=(), last=None, items=None, item_units=None, unit_names=None):
    return ToolFacts(
        accounts=frozenset(accounts),
        accounts_note=None,
        used_keys=frozenset(used),
        last_by_key=last or {},
        items_by_key=items or {},
        units_by_key={},
        item_units=item_units or {},
        unit_names=unit_names or {},
    )


class PersonsTest(PostgresTestCase):
    def test_same_email_across_tools_is_one_person(self):
        make_jira_user("J1", "홍길동", email="Hong@X.test")
        make_ss_user("hong@x.test", "길동 홍")
        jira = facts({"J1"}, used={"J1"}, last={"J1": date(2026, 12, 15)}, items={"J1": {1, 2}},
                     item_units={1: 101, 2: 101}, unit_names={101: "Alpha"})
        smartsheet = facts({"hong@x.test"}, last={"hong@x.test": date(2026, 11, 2)})
        persons = build_persons(PERIOD, {"jira": jira, "smartsheet": smartsheet})
        self.assertEqual(persons, [{
            "name": "홍길동",
            "email": "hong@x.test",
            "j": {"used": True, "last": "2026-12-15", "count": 2, "units": [["Alpha", 2]]},
            "s": {"used": False, "last": "2026-11-02", "count": 0, "units": []},
        }])

    def test_two_accounts_of_one_tool_merge(self):
        make_jira_user("J1", "김철수", email="kim@x.test")
        make_jira_user("J2", "김철수2", email="KIM@x.test")
        jira = facts(
            {"J1", "J2"}, used={"J2"},
            last={"J1": date(2026, 12, 16), "J2": date(2026, 12, 12)},
            items={"J1": {1, 2}, "J2": {2, 3}},
            item_units={1: 101, 2: 102, 3: 102},
            unit_names={101: "Alpha", 102: "Beta"},
        )
        persons = build_persons(PERIOD, {"jira": jira, "smartsheet": None})
        self.assertEqual(len(persons), 1)
        self.assertEqual(persons[0]["j"], {
            "used": True, "last": "2026-12-16", "count": 3, "units": [["Beta", 2], ["Alpha", 1]],
        })
        self.assertIsNone(persons[0]["s"])

    def test_name_priority_jira_then_smartsheet_then_key(self):
        make_jira_user("J1", "", email="a@x.test")
        make_ss_user("a@x.test", "에스 이름")
        make_ss_user("b@x.test", "")
        jira = facts({"J1"})
        smartsheet = facts({"a@x.test", "b@x.test"})
        persons = build_persons(PERIOD, {"jira": jira, "smartsheet": smartsheet})
        self.assertEqual([(p["name"], p["email"]) for p in persons],
                         [("b@x.test", "b@x.test"), ("에스 이름", "a@x.test")])
        make_jira_user("J1", "제이 이름", email="a@x.test")
        persons = build_persons(PERIOD, {"jira": jira, "smartsheet": smartsheet})
        self.assertIn("제이 이름", [p["name"] for p in persons])

    def test_person_without_key(self):
        make_jira_user("J-NONE", "", email=None)
        make_jira_user("J-OTHER", " _ ", email=None)
        jira = facts({"J-NONE", "J-OTHER", "J-MISSING"}, used={"J-NONE"}, items={"J-NONE": {1}},
                     item_units={1: 101}, unit_names={101: "Alpha"})
        persons = build_persons(PERIOD, {"jira": jira, "smartsheet": None})
        self.assertEqual(sorted(p["name"] for p in persons), [" _ ", "J-MISSING", "J-NONE"])
        self.assertEqual({p["email"] for p in persons}, {""})
        none = next(p for p in persons if p["name"] == "J-NONE")
        self.assertEqual(none["j"]["count"], 1)

    def test_unused_first_then_name_and_missing_account_is_not_unused(self):
        make_jira_user("J1", "다", email="c@x.test")
        make_jira_user("J2", "가", email="a@x.test")
        make_jira_user("J3", "나", email="b@x.test")
        make_ss_user("c@x.test", "다")
        make_ss_user("e@x.test", "라")
        jira = facts({"J1", "J2", "J3"}, used={"J1", "J3"}, items={"J1": {1}, "J3": {2}},
                     item_units={1: 101, 2: 101}, unit_names={101: "Alpha"})
        smartsheet = facts({"c@x.test", "e@x.test"}, used={"e@x.test"}, items={"e@x.test": {9}},
                           item_units={9: 11}, unit_names={11: "S1"})
        persons = build_persons(PERIOD, {"jira": jira, "smartsheet": smartsheet})
        self.assertEqual([p["name"] for p in persons], ["가", "다", "나", "라"])
        self.assertIsNone(next(p for p in persons if p["name"] == "나")["s"])

    def test_no_tools_gives_empty_list(self):
        self.assertEqual(build_persons(PERIOD, {"jira": None, "smartsheet": None}), [])
