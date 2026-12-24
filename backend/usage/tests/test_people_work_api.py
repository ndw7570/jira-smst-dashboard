from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from django.test import SimpleTestCase, override_settings
from rest_framework.test import APIClient

from usage.models import Activity, JiraIssue, JiraProject, SsSheet, SsUser
from usage.services.people_work import rate
from usage.tests.factories import (
    make_account_days, make_activity, make_issue, make_jira_user, make_project, make_ss_user, make_workspace,
)
from usage.tests.test_api import NOW, ApiCase, Tier, person
from usage.tests.test_tv_api import MASKED, TvCase

PATH = "/api/usage/people-work/"
ME = "/users/me/"
KST = ZoneInfo("Asia/Seoul")
PERIOD = "?start=2026-12-01&end=2026-12-17"
TODAY = date(2026, 12, 17)
on = override_settings(PEOPLE_WORK_ENABLED=True)
both_on = override_settings(PEOPLE_WORK_ENABLED=True, PEOPLE_WORK_TV_ENABLED=True)


def kst(day, hour=12):
    return datetime(day.year, day.month, day.day, hour, tzinfo=KST)


def jira_ticket(issue_id, project, assignee, category="indeterminate", changed=None, due=None, subtask=False,
                deleted=False):
    issue = make_issue(issue_id, project, NOW, assignee=assignee, status_category=category, status_changed_at=changed)
    JiraIssue.objects.filter(id=issue.id).update(due_date=due, is_subtask=subtask, is_deleted=deleted)
    return issue


JIRA_TASK_FIELDS = ("task_total", "todo", "doing", "done", "rate", "overdue")
NO_TASKS = (None, None, None, None, None, None)
NO_JIRA_TASKS = (0, 0, 0, 0, None, 0)


def task_fields(found):
    return tuple(found[name] for name in JIRA_TASK_FIELDS)


class PeopleWorkCase(ApiCase):
    def setUp(self):
        super().setUp()
        self.admin = person("synth-admin", Tier.ADMIN)
        self.client.force_authenticate(self.admin)

    def person_of(self, results, email):
        return next(found for found in results["people"] if found["email"] == email)


class PermissionTests(PeopleWorkCase):
    def test_anonymous_is_401(self):
        self.assertEqual(APIClient().get(PATH).status_code, 401)

    def test_user_and_operator_are_403_without_switch_hint(self):
        for switch in (False, True):
            with self.subTest(switch=switch), override_settings(PEOPLE_WORK_ENABLED=switch):
                for user in (person(f"synth-user-{switch}", Tier.USER), self.operator):
                    self.client.force_authenticate(user)
                    response = self.get(PATH)
                    self.assertEqual((response.status_code, response.json()["code"]), (403, "PERMISSION_DENIED"))

    def test_admin_with_switch_off_is_403_people_work_disabled(self):
        response = self.get(PATH)
        self.assertEqual((response.status_code, response.json()["code"]), (403, "people_work_disabled"))
        self.assertNotIn("results", response.json())

    @on
    def test_admin_and_system_admin_get_200(self):
        self.assertEqual(self.get(PATH).status_code, 200)
        self.client.force_authenticate(person("synth-master", Tier.SYSTEM_ADMIN))
        self.assertEqual(self.get(PATH).status_code, 200)

    @on
    def test_bad_tool_and_bad_period_are_400(self):
        self.assertEqual(self.get(PATH + "?tool=excel").json()["code"], "INVALID_TOOL")
        self.assertEqual(self.get(PATH + "?start=2026-12-10&end=2026-12-01").json()["code"], "INVALID_PERIOD")

    @on
    def test_no_write_methods(self):
        self.assertEqual(self.client.post(PATH, {}, format="json").status_code, 405)


@on
class JiraTaskTests(PeopleWorkCase):
    def setUp(self):
        super().setUp()
        self.project = make_project("P01", "샘플 스페이스", project_id=10001)
        self.a = make_jira_user("acc-a", "가나다", "A@example.com")
        jira_ticket(1, self.project, self.a)
        jira_ticket(2, self.project, self.a, category="new", due=TODAY - timedelta(days=1))
        jira_ticket(3, self.project, self.a, category="done", changed=kst(date(2026, 12, 10)))
        jira_ticket(4, self.project, self.a, category="done", changed=kst(date(2026, 11, 1)))
        for issue_id in (5, 6, 7):
            jira_ticket(issue_id, self.project, self.a, subtask=True)

    def test_synthetic_jira_counts(self):
        results = self.results(PATH + PERIOD)
        a = self.person_of(results, "a@example.com")
        self.assertEqual(
            (a["key"], a["name"], a["tools"], a["task_total"], a["todo"], a["doing"], a["done"], a["rate"], a["overdue"]),
            ("e:a@example.com", "가나다", ["jira"], 3, 1, 1, 1, 33, 1),
        )
        self.assertEqual(a["units"], [{
            "tool": "jira", "id": "j:10001", "name": "샘플 스페이스", "task_total": 3, "todo": 1, "doing": 1,
            "done": 1, "rate": 33, "overdue": 1, "start_date": "2026-12-17", "start_is_created": True,
            "end_date": "2026-12-16", "activity": 0,
        }])
        self.assertEqual(results["summary"], {
            "people_total": 1, "people_active": 0, "task_total": 3, "done_total": 1, "rate": 33, "overdue": 1,
        })
        self.assertEqual((a["activity"], a["activity_jira"], a["activity_smartsheet"]), (0, 0, 0))

    def test_done_on_period_edges_in_kst(self):
        jira_ticket(8, self.project, self.a, category="done", changed=datetime(2026, 11, 30, 15, 0, tzinfo=ZoneInfo("UTC")))
        jira_ticket(9, self.project, self.a, category="done", changed=datetime(2026, 11, 30, 14, 59, tzinfo=ZoneInfo("UTC")))
        a = self.person_of(self.results(PATH + PERIOD), "a@example.com")
        self.assertEqual((a["task_total"], a["done"]), (4, 2))

    def test_done_without_change_time_and_deleted_tickets_are_not_counted(self):
        jira_ticket(10, self.project, self.a, category="done")
        jira_ticket(11, self.project, self.a, deleted=True)
        a = self.person_of(self.results(PATH + PERIOD), "a@example.com")
        self.assertEqual(a["task_total"], 3)

    def test_app_account_is_left_out(self):
        bot = make_jira_user("acc-bot", "자동봇", None, account_type="app")
        jira_ticket(12, self.project, bot)
        make_activity("jira", "acc-bot", date(2026, 12, 5), 12, 10001)
        results = self.results(PATH + PERIOD)
        self.assertEqual([found["key"] for found in results["people"]], ["e:a@example.com"])

    def test_tasks_in_deleted_space_are_left_out_of_units_and_totals(self):
        gone = make_project("P02", project_id=10002)
        JiraProject.objects.filter(id=gone.id).update(is_deleted=True)
        jira_ticket(13, gone, self.a)
        a = self.person_of(self.results(PATH + PERIOD), "a@example.com")
        self.assertEqual((a["task_total"], a["unit_count"]), (3, 1))


@on
class AllPeopleTests(PeopleWorkCase):
    def setUp(self):
        super().setUp()
        self.sheet = SsSheet.objects.create(id=11, name="시트 A", workspace=make_workspace(1, "개발"), row_total=3,
                                            done_total=1)
        self.project = make_project("P01", "샘플 스페이스", project_id=10001)
        self.a = make_jira_user("acc-a", "가나다", "a@example.com")
        jira_ticket(1, self.project, self.a)
        jira_ticket(2, self.project, self.a, category="done", changed=kst(date(2026, 12, 10)))
        make_jira_user("acc-c", "다라마", "c@example.com")
        make_ss_user("b@example.com", "나다라")
        make_activity("smartsheet", "b@example.com", date(2026, 12, 5), 501, 11)

    def test_account_without_work_is_listed_with_zeros_and_nulls(self):
        c = self.person_of(self.results(PATH + PERIOD), "c@example.com")
        self.assertEqual(task_fields(c), NO_JIRA_TASKS)
        self.assertEqual(
            (c["name"], c["tools"], c["unit_count"], c["units"], c["activity"], c["activity_jira"],
             c["activity_smartsheet"], c["active_days"], c["last_activity_day"]),
            ("다라마", [], 0, [], 0, 0, 0, 0, None),
        )
        self.assertEqual(c["daily"], [0] * 17)

    def test_account_without_work_in_period_keeps_its_last_activity_day(self):
        make_activity("jira", "acc-c", date(2026, 11, 2), 900, 10001)
        c = self.person_of(self.results(PATH + PERIOD), "c@example.com")
        self.assertEqual((c["activity"], c["last_activity_day"]), (0, "2026-11-02"))

    def test_sheet_editor_has_smartsheet_activity_and_no_task_numbers(self):
        b = self.person_of(self.results(PATH + PERIOD), "b@example.com")
        self.assertEqual((b["activity"], b["activity_jira"], b["activity_smartsheet"]), (1, 0, 1))
        self.assertEqual(task_fields(b), NO_TASKS)
        self.assertEqual(b["units"], [{
            "tool": "smartsheet", "id": "s:11", "name": "시트 A", "task_total": None, "todo": None, "doing": None,
            "done": None, "rate": None, "overdue": None, "start_date": None, "start_is_created": None,
            "end_date": None, "sheet_rate": 33, "activity": 1,
        }])

    def test_smartsheet_only_person_without_any_account_has_null_jira_numbers(self):
        make_activity("smartsheet", "d@example.com", date(2026, 12, 6), 502, 11)
        d = self.person_of(self.results(PATH + PERIOD), "d@example.com")
        self.assertEqual(task_fields(d), NO_TASKS)
        self.assertEqual((d["activity"], d["tools"]), (1, ["smartsheet"]))

    def test_jira_activity_without_jira_account_or_tickets_gives_zeros(self):
        make_activity("jira", "acc-e", date(2026, 12, 6), 503, 10001)
        e = next(found for found in self.results(PATH + PERIOD)["people"] if found["key"] == "u:acc-e")
        self.assertEqual(task_fields(e), NO_JIRA_TASKS)

    def test_tasks_come_from_jira_only_and_activity_is_split_by_tool(self):
        make_activity("jira", "acc-a", date(2026, 12, 3), 1, 10001)
        make_activity("smartsheet", "a@example.com", date(2026, 12, 3), 504, 11)
        make_activity("smartsheet", "a@example.com", date(2026, 12, 4), 505, 11)
        a = self.person_of(self.results(PATH + PERIOD), "a@example.com")
        self.assertEqual(task_fields(a), (2, 0, 1, 1, 50, 0))
        self.assertEqual((a["activity"], a["activity_jira"], a["activity_smartsheet"]), (3, 1, 2))
        self.assertEqual(a["tools"], ["jira", "smartsheet"])
        self.assertEqual([(unit["id"], unit["task_total"], unit["activity"]) for unit in a["units"]],
                         [("s:11", None, 2), ("j:10001", 2, 1)])
        self.assertNotIn("sheet_rate", a["units"][1])

    def test_sheet_rate_rounds_half_up_and_is_null_without_rows(self):
        for row_total, done_total, expected in ((8, 1, 13), (3, 2, 67), (0, 0, None), (None, None, None)):
            with self.subTest(row_total=row_total):
                SsSheet.objects.filter(id=11).update(row_total=row_total, done_total=done_total)
                b = self.person_of(self.results(PATH + PERIOD), "b@example.com")
                self.assertEqual(b["units"][0]["sheet_rate"], expected)

    def test_summary_counts_everyone_and_jira_tasks_only(self):
        results = self.results(PATH + PERIOD)
        self.assertEqual(sorted(found["email"] for found in results["people"]),
                         ["a@example.com", "b@example.com", "c@example.com"])
        self.assertEqual(results["summary"], {
            "people_total": 3, "people_active": 1, "task_total": 2, "done_total": 1, "rate": 50, "overdue": 0,
        })
        self.assertNotIn("ss_sheets_without_assignee", results)

    def test_tool_smartsheet_has_no_task_numbers(self):
        results = self.results(PATH + PERIOD + "&tool=smartsheet")
        self.assertEqual([found["email"] for found in results["people"]], ["b@example.com"])
        self.assertEqual(task_fields(results["people"][0]), NO_TASKS)
        self.assertEqual(results["summary"], {
            "people_total": 1, "people_active": 1, "task_total": None, "done_total": None, "rate": None,
            "overdue": None,
        })

    def test_tool_jira_lists_jira_accounts_and_jira_work_only(self):
        results = self.results(PATH + PERIOD + "&tool=jira")
        self.assertEqual(sorted(found["email"] for found in results["people"]), ["a@example.com", "c@example.com"])
        self.assertTrue(all(task_fields(found)[0] is not None for found in results["people"]))

    def test_people_outside_the_account_list_without_work_are_left_out(self):
        make_jira_user("acc-off", "꺼진이", "off@example.com", active=False)
        make_jira_user("acc-bot", "자동봇", None, account_type="app")
        make_ss_user("gone@example.com", "떠난이")
        SsUser.objects.filter(email="gone@example.com").update(is_deleted=True)
        emails = {found["email"] for found in self.results(PATH + PERIOD)["people"]}
        self.assertEqual(emails, {"a@example.com", "b@example.com", "c@example.com"})

    def test_past_period_uses_the_saved_account_list(self):
        make_jira_user("acc-old", "예전이", "old@example.com", active=False)
        make_account_days("jira", [date(2026, 12, 5)], ["acc-old"])
        emails = {found["email"] for found in self.results(PATH + "?start=2026-12-01&end=2026-12-06")["people"]}
        self.assertEqual(emails, {"old@example.com", "a@example.com", "b@example.com"})

@on
class ActivityTests(PeopleWorkCase):
    def setUp(self):
        super().setUp()
        self.project = make_project("P01", "하나", project_id=10001)
        self.gone = make_project("P02", "지움", project_id=10002)
        JiraProject.objects.filter(id=self.gone.id).update(is_deleted=True)
        make_jira_user("acc-a", "가나다", "a@example.com")
        SsSheet.objects.create(id=11, name="시트")
        make_activity("jira", "acc-a", date(2026, 12, 2), 101, 10001)
        make_activity("jira", "acc-a", date(2026, 12, 3), 101, 10001)
        make_activity("jira", "acc-a", date(2026, 12, 3), 102, 10002)
        make_activity("smartsheet", "a@example.com", date(2026, 12, 3), 101, 11)
        make_activity("jira", "acc-a", date(2026, 11, 20), 103, 10001)
        make_activity("jira", "acc-z", date(2026, 12, 9), 101, 10001)

    def test_activity_days_daily_and_last_day(self):
        results = self.results(PATH + "?start=2026-12-01&end=2026-12-05")
        a = self.person_of(results, "a@example.com")
        self.assertEqual((a["activity"], a["active_days"], a["last_activity_day"]), (3, 2, "2026-12-03"))
        self.assertEqual(a["daily"], [0, 1, 3, 0, 0])
        self.assertEqual(a["tools"], ["jira", "smartsheet"])
        self.assertEqual([(unit["id"], unit["activity"]) for unit in a["units"]], [("s:11", 1), ("j:10001", 1)])
        self.assertEqual(a["unit_count"], 2)
        self.assertEqual((a["task_total"], a["rate"], a["overdue"]), (0, None, 0))
        self.assertEqual((a["activity_jira"], a["activity_smartsheet"]), (2, 1))
        self.assertEqual(a["units"][0]["sheet_rate"], None)
        self.assertEqual(results["summary"]["people_active"], 1)

    def test_last_activity_ignores_period_and_people_without_account_or_work_are_left_out(self):
        results = self.results(PATH + "?start=2026-11-19&end=2026-11-21")
        a = self.person_of(results, "a@example.com")
        self.assertEqual((a["activity"], a["last_activity_day"]), (1, "2026-12-03"))
        self.assertEqual([found["email"] for found in results["people"]], ["a@example.com"])

    def test_item_unit_is_the_last_row_in_period(self):
        make_activity("jira", "acc-a", date(2026, 12, 4), 101, 10002)
        a = self.person_of(self.results(PATH + "?start=2026-12-01&end=2026-12-05"), "a@example.com")
        self.assertEqual([(unit["id"], unit["activity"]) for unit in a["units"]], [("s:11", 1)])
        self.assertEqual(a["activity"], 3)

    def test_people_sorted_by_activity(self):
        make_activity("jira", "acc-z", date(2026, 12, 3), 105, 10001)
        make_activity("jira", "acc-z", date(2026, 12, 4), 106, 10001)
        make_activity("jira", "acc-z", date(2026, 12, 5), 107, 10001)
        make_activity("jira", "acc-z", date(2026, 12, 5), 108, 10001)
        results = self.results(PATH + "?start=2026-12-01&end=2026-12-05")
        self.assertEqual([found["key"] for found in results["people"]], ["u:acc-z", "e:a@example.com"])


class RateTests(SimpleTestCase):
    def test_rate_rounds_half_up(self):
        self.assertEqual((rate(1, 8), rate(1, 3), rate(2, 3), rate(0, 0), rate(0, 5)), (13, 33, 67, None, 0))


class MeTests(PeopleWorkCase):
    def test_admin_gets_switch_value(self):
        self.assertIs(self.results(ME)["people_work_enabled"], False)
        with on:
            self.assertIs(self.results(ME)["people_work_enabled"], True)

    @on
    def test_non_admin_does_not_get_the_field(self):
        for user in (self.operator, person("synth-plain", Tier.USER)):
            self.client.force_authenticate(user)
            self.assertNotIn("people_work_enabled", self.results(ME))


def busy_person(n, units=1):
    user = make_jira_user(f"acc-{n:02d}", f"사람{n:02d}이", f"p{n:02d}@example.com")
    for u in range(units):
        project = make_project(f"K{n:02d}{u}", f"스페이스{n:02d}{u}", project_id=n * 100 + u)
        make_activity("jira", user.account_id, date(2026, 12, 10), n * 1000 + u, project.id)
    return user


class TvPeopleWorkTests(TvCase):
    def test_absent_unless_both_switches_are_on(self):
        busy_person(1)
        for values in ({}, {"PEOPLE_WORK_ENABLED": True}, {"PEOPLE_WORK_TV_ENABLED": True}):
            with self.subTest(values=values), override_settings(**values):
                self.assertNotIn("people_work", self.tv_results())

    @both_on
    def test_top_ten_masked_without_key_and_email(self):
        for n in range(1, 13):
            busy_person(n, units=1 if n != 3 else 7)
        found = self.tv_results()["people_work"]
        self.assertEqual(found["days"], 30)
        self.assertEqual(len(found["people"]), 10)
        first = found["people"][0]
        self.assertEqual(set(first), {
            "name", "activity", "activity_jira", "activity_smartsheet", "active_days", "unit_count", "task_total",
            "rate", "overdue", "units", "units_more",
        })
        self.assertEqual((first["name"], first["activity"], first["unit_count"], first["units_more"]), ("사○○이", 7, 7, 2))
        self.assertEqual((first["activity_jira"], first["activity_smartsheet"]), (7, 0))
        self.assertEqual(len(first["units"]), 5)
        self.assertEqual(set(first["units"][0]), {"tool", "name", "todo", "doing", "done", "rate", "activity"})
        self.assertTrue(all(MASKED.match(row["name"]) for row in found["people"]))
        self.assertNotIn("@", str(found))
        self.assertNotIn("사람01이", str(found))

    @both_on
    def test_tv_numbers_add_up_per_person(self):
        make_jira_user("acc-a", "가나다", "a@example.com")
        make_jira_user("acc-b", "나다라", "b@example.com")
        item = 0
        for p in range(4):
            project = make_project(f"P0{p}", project_id=10001 + p)
            for _ in range(p + 1):
                item += 1
                make_activity("jira", "acc-a", date(2026, 12, 10), item, project.id)
        for k in range(3):
            SsSheet.objects.create(id=11 + k, name=f"시트 {k}", row_total=4, done_total=2)
            for _ in range(k + 2):
                item += 1
                make_activity("smartsheet", "a@example.com", date(2026, 12, 11), item, 11 + k)
        item += 1
        make_activity("smartsheet", "b@example.com", date(2026, 12, 11), item, 11)
        for row in self.tv_results()["people_work"]["people"]:
            with self.subTest(name=row["name"]):
                self.assertEqual(row["activity"], row["activity_jira"] + row["activity_smartsheet"])
                self.assertEqual(len(row["units"]) + row["units_more"], row["unit_count"])
        first = self.tv_results()["people_work"]["people"][0]
        self.assertEqual((first["activity_jira"], first["activity_smartsheet"], first["unit_count"]), (10, 9, 7))
        self.assertEqual((len(first["units"]), first["units_more"]), (5, 2))
        self.assertLessEqual(sum(unit["activity"] for unit in first["units"] if unit["tool"] == "jira"), first["activity_jira"])
        self.assertLessEqual(sum(unit["activity"] for unit in first["units"] if unit["tool"] == "smartsheet"), first["activity_smartsheet"])

    @both_on
    def test_same_activity_sorted_by_real_name_before_masking(self):
        make_jira_user("acc-x", "나중이", "x@example.com")
        make_jira_user("acc-y", "가장먼저", "y@example.com")
        project = make_project("P01", project_id=10001)
        make_activity("jira", "acc-x", date(2026, 12, 10), 1, project.id)
        make_activity("jira", "acc-y", date(2026, 12, 10), 2, project.id)
        names = [row["name"] for row in self.tv_results()["people_work"]["people"]]
        self.assertEqual(names, ["가○○저", "나○이"])

    @both_on
    def test_people_without_activity_are_not_on_tv(self):
        project = make_project("P01", project_id=10001)
        jira_ticket(1, project, make_jira_user("acc-a", "가나다", "a@example.com"))
        make_ss_user("c@example.com", "다라마")
        self.assertEqual(self.tv_results()["people_work"]["people"], [])

    @both_on
    def test_smartsheet_share_is_activity_only(self):
        SsSheet.objects.create(id=11, name="시트 A", row_total=3, done_total=1)
        project = make_project("P01", project_id=10001)
        a = make_jira_user("acc-a", "가나다", "a@example.com")
        jira_ticket(1, project, a, category="done", changed=kst(date(2026, 12, 10)))
        make_activity("jira", "acc-a", date(2026, 12, 10), 1, project.id)
        make_activity("smartsheet", "a@example.com", date(2026, 12, 10), 501, 11)
        make_activity("smartsheet", "a@example.com", date(2026, 12, 11), 502, 11)
        make_activity("smartsheet", "b@example.com", date(2026, 12, 11), 503, 11)
        rows = self.tv_results()["people_work"]["people"]
        first, second = rows
        self.assertEqual(
            (first["activity"], first["activity_jira"], first["activity_smartsheet"], first["task_total"],
             first["rate"], first["overdue"]),
            (3, 1, 2, 1, 100, 0),
        )
        self.assertEqual(first["units"][0], {
            "tool": "smartsheet", "name": "시트 A", "todo": None, "doing": None, "done": None, "rate": None,
            "activity": 2,
        })
        self.assertEqual((first["units"][1]["done"], first["units"][1]["activity"]), (1, 1))
        self.assertEqual((second["task_total"], second["rate"], second["overdue"]), (None, None, None))


DATE_FIELDS = ("start_date", "start_is_created", "end_date")
NO_DATES = (None, None, None)


def date_fields(found):
    return tuple(found[name] for name in DATE_FIELDS)


def dated_ticket(issue_id, project, assignee, created, start=None, due=None, category="indeterminate", changed=None,
                 key=None, parent=(None, None), priority=None):
    issue = make_issue(issue_id, project, NOW, assignee=assignee, created_at=created, status_category=category,
                       status_changed_at=changed)
    JiraIssue.objects.filter(id=issue.id).update(
        start_date=start, due_date=due, issue_key=key or f"{project.key}-{issue_id}",
        summary=f"합성 티켓 {issue_id}", parent_key=parent[0], parent_summary=parent[1], priority=priority,
    )
    return issue


@on
class StartEndDateTests(PeopleWorkCase):
    def setUp(self):
        super().setUp()
        self.project = make_project("P01", "샘플 스페이스", project_id=10001)
        self.a = make_jira_user("acc-a", "가나다", "a@example.com")
        dated_ticket(1, self.project, self.a, kst(date(2026, 11, 25)), start=date(2026, 12, 3), due=date(2026, 12, 20))
        dated_ticket(2, self.project, self.a, datetime(2026, 11, 30, 16, 0, tzinfo=ZoneInfo("UTC")),
                     due=date(2026, 12, 10))

    def test_space_row_takes_earliest_start_from_created_day_and_latest_due(self):
        a = self.person_of(self.results(PATH + PERIOD), "a@example.com")
        self.assertEqual(date_fields(a["units"][0]), ("2026-12-01", True, "2026-12-20"))
        self.assertEqual(date_fields(a), ("2026-12-01", True, "2026-12-20"))

    def test_real_start_on_the_same_day_turns_the_created_mark_off(self):
        dated_ticket(3, self.project, self.a, kst(date(2026, 12, 5)), start=date(2026, 12, 1))
        a = self.person_of(self.results(PATH + PERIOD), "a@example.com")
        self.assertEqual(date_fields(a), ("2026-12-01", False, "2026-12-20"))
        self.assertEqual(date_fields(a["units"][0]), ("2026-12-01", False, "2026-12-20"))

    def test_person_row_spans_spaces(self):
        other = make_project("P02", "둘째", project_id=10002)
        dated_ticket(4, other, self.a, kst(date(2026, 12, 9)), start=date(2026, 11, 20), due=date(2027, 1, 5))
        a = self.person_of(self.results(PATH + PERIOD), "a@example.com")
        self.assertEqual(date_fields(a), ("2026-11-20", False, "2027-01-05"))
        units = {unit["id"]: date_fields(unit) for unit in a["units"]}
        self.assertEqual(units, {"j:10001": ("2026-12-01", True, "2026-12-20"),
                                 "j:10002": ("2026-11-20", False, "2027-01-05")})

    def test_end_is_null_without_any_due(self):
        JiraIssue.objects.update(due_date=None)
        a = self.person_of(self.results(PATH + PERIOD), "a@example.com")
        self.assertEqual(date_fields(a), ("2026-12-01", True, None))

    def test_tickets_outside_the_task_range_do_not_move_dates(self):
        dated_ticket(5, self.project, self.a, kst(date(2026, 10, 1)), category="done", changed=kst(date(2026, 11, 1)),
                     due=date(2027, 3, 1))
        dated_ticket(6, self.project, self.a, kst(date(2026, 10, 1)), due=date(2027, 3, 1))
        JiraIssue.objects.filter(id=6).update(is_subtask=True)
        gone = make_project("P03", project_id=10003)
        JiraProject.objects.filter(id=gone.id).update(is_deleted=True)
        dated_ticket(7, gone, self.a, kst(date(2026, 10, 1)), due=date(2027, 3, 1))
        a = self.person_of(self.results(PATH + PERIOD), "a@example.com")
        self.assertEqual(date_fields(a), ("2026-12-01", True, "2026-12-20"))

    def test_people_and_units_without_tickets_get_nulls(self):
        make_jira_user("acc-c", "다라마", "c@example.com")
        SsSheet.objects.create(id=11, name="시트 A")
        make_activity("smartsheet", "a@example.com", date(2026, 12, 5), 501, 11)
        make_activity("smartsheet", "b@example.com", date(2026, 12, 5), 502, 11)
        quiet = make_project("P04", project_id=10004)
        make_activity("jira", "acc-a", date(2026, 12, 6), 900, quiet.id)
        results = self.results(PATH + PERIOD)
        self.assertEqual(date_fields(self.person_of(results, "c@example.com")), NO_DATES)
        self.assertEqual(date_fields(self.person_of(results, "b@example.com")), NO_DATES)
        units = {unit["id"]: date_fields(unit) for unit in self.person_of(results, "a@example.com")["units"]}
        self.assertEqual((units["s:11"], units["j:10004"]), (NO_DATES, NO_DATES))

    def test_tool_smartsheet_gives_nulls(self):
        SsSheet.objects.create(id=11, name="시트 A")
        make_activity("smartsheet", "a@example.com", date(2026, 12, 5), 501, 11)
        a = self.person_of(self.results(PATH + PERIOD + "&tool=smartsheet"), "a@example.com")
        self.assertEqual(date_fields(a), NO_DATES)
        self.assertEqual(date_fields(a["units"][0]), NO_DATES)


TICKETS = "/api/usage/people-work/tickets/"
TICKET_FIELDS = {
    "key", "url", "summary", "parent_key", "parent_summary", "stage", "start_date", "start_is_created", "end_date",
    "done_date", "overdue", "priority", "updated_at",
}


def tickets_of(person_key, stage, extra=""):
    return f"{TICKETS}?person={person_key}&stage={stage}&start=2026-12-01&end=2026-12-17{extra}"


class TicketPermissionTests(PeopleWorkCase):
    def test_anonymous_is_401(self):
        self.assertEqual(APIClient().get(tickets_of("e:a@example.com", "doing")).status_code, 401)

    def test_user_and_operator_are_403(self):
        for switch in (False, True):
            with self.subTest(switch=switch), override_settings(PEOPLE_WORK_ENABLED=switch):
                for user in (person(f"synth-user-{switch}", Tier.USER), self.operator):
                    self.client.force_authenticate(user)
                    response = self.get(tickets_of("e:a@example.com", "doing"))
                    self.assertEqual((response.status_code, response.json()["code"]), (403, "PERMISSION_DENIED"))

    def test_admin_with_switch_off_is_403_people_work_disabled(self):
        response = self.get(tickets_of("e:a@example.com", "doing"))
        self.assertEqual((response.status_code, response.json()["code"]), (403, "people_work_disabled"))
        self.assertNotIn("results", response.json())

    @on
    def test_admin_and_system_admin_get_200(self):
        self.assertEqual(self.get(tickets_of("e:a@example.com", "doing")).status_code, 200)
        self.client.force_authenticate(person("synth-master", Tier.SYSTEM_ADMIN))
        self.assertEqual(self.get(tickets_of("e:a@example.com", "doing")).status_code, 200)

    @on
    def test_bad_queries_are_400_invalid_ticket_query(self):
        for query in (
            "?stage=doing", "?person=&stage=doing", "?person=e:a@example.com", "?person=e:a@example.com&stage=open",
            "?person=e:a@example.com&stage=doing&unit=s:3", "?person=e:a@example.com&stage=doing&unit=j:x",
            "?person=e:a@example.com&stage=doing&unit=10001", "?person=e:a@example.com&stage=doing&page=0",
            "?person=e:a@example.com&stage=doing&page=abc", "?person=e:a@example.com&stage=doing&page=-1",
            "?person=e:a@example.com&stage=doing&page=1.5",
        ):
            with self.subTest(query=query):
                response = self.get(TICKETS + query)
                self.assertEqual(response.status_code, 400)
                self.assertEqual((response.json()["code"], response.json()["code_no"]), ("INVALID_TICKET_QUERY", 40009))

    @on
    def test_bad_period_is_400_invalid_period(self):
        body = self.get(TICKETS + "?person=e:a@example.com&stage=doing&start=2026-12-10&end=2026-12-01").json()
        self.assertEqual(body["code"], "INVALID_PERIOD")

    @on
    def test_unknown_person_is_200_with_zero(self):
        self.assertEqual(self.results(tickets_of("e:nobody@example.com", "doing")),
                         {"total": 0, "page": 1, "page_size": 50, "tickets": []})

    @on
    def test_no_write_methods(self):
        self.assertEqual(self.client.post(TICKETS, {}, format="json").status_code, 405)


@on
@override_settings(JIRA_BASE_URL="https://jira.example.test/")
class TicketListTests(PeopleWorkCase):
    def setUp(self):
        super().setUp()
        self.project = make_project("P01", "샘플 스페이스", project_id=10001)
        self.other = make_project("P02", "둘째", project_id=10002)
        self.a = make_jira_user("acc-a", "가나다", "a@example.com")
        dated_ticket(1, self.project, self.a, kst(date(2026, 11, 25)), start=date(2026, 12, 3), due=date(2026, 12, 20),
                     parent=("P01-100", "합성 에픽"), priority="High", key="P01-1")
        dated_ticket(2, self.project, self.a, datetime(2026, 11, 30, 16, 0, tzinfo=ZoneInfo("UTC")),
                     due=date(2026, 12, 10), key="P01-2")
        dated_ticket(3, self.project, self.a, kst(date(2026, 12, 2)), category="new", key="P01-3")
        dated_ticket(4, self.project, self.a, kst(date(2026, 12, 2)), category="done",
                     changed=datetime(2026, 12, 9, 16, 30, tzinfo=ZoneInfo("UTC")), due=date(2026, 12, 1), key="P01-4")
        dated_ticket(5, self.other, self.a, kst(date(2026, 12, 2)), category="undefined", key="P02-5")

    def keys(self, stage, extra=""):
        return [ticket["key"] for ticket in self.results(tickets_of("e:a@example.com", stage, extra))["tickets"]]

    def test_doing_lists_only_doing_tickets_sorted_by_end_date(self):
        results = self.results(tickets_of("e:a@example.com", "doing"))
        self.assertEqual((results["total"], results["page"], results["page_size"]), (3, 1, 50))
        self.assertEqual([ticket["key"] for ticket in results["tickets"]], ["P01-2", "P01-1", "P02-5"])
        self.assertEqual({ticket["stage"] for ticket in results["tickets"]}, {"doing"})

    def test_todo_and_done_stages(self):
        self.assertEqual(self.keys("todo"), ["P01-3"])
        self.assertEqual(self.keys("done"), ["P01-4"])

    def test_ticket_fields(self):
        first, second, _ = self.results(tickets_of("e:a@example.com", "doing"))["tickets"]
        self.assertEqual(set(first), TICKET_FIELDS)
        self.assertEqual(second, {
            "key": "P01-1", "url": "https://jira.example.test/browse/P01-1", "summary": "합성 티켓 1",
            "parent_key": "P01-100", "parent_summary": "합성 에픽", "stage": "doing", "start_date": "2026-12-03",
            "start_is_created": False, "end_date": "2026-12-20", "done_date": None, "overdue": False,
            "priority": "High", "updated_at": "2026-12-17T03:00:00Z",
        })
        self.assertEqual(
            (first["start_date"], first["start_is_created"], first["end_date"], first["parent_key"], first["overdue"]),
            ("2026-12-01", True, "2026-12-10", None, True),
        )

    def test_done_ticket_has_kst_done_day_and_is_not_overdue(self):
        done = self.results(tickets_of("e:a@example.com", "done"))["tickets"][0]
        self.assertEqual((done["done_date"], done["overdue"], done["stage"]), ("2026-12-10", False, "done"))

    def test_unit_limits_to_one_space(self):
        self.assertEqual(self.keys("doing", "&unit=j:10002"), ["P02-5"])
        self.assertEqual(self.keys("doing", "&unit=j:99999"), [])

    @override_settings(JIRA_BASE_URL="")
    def test_url_is_null_without_base_url(self):
        tickets = self.results(tickets_of("e:a@example.com", "doing"))["tickets"]
        self.assertEqual([ticket["url"] for ticket in tickets], [None, None, None])

    def test_same_end_date_is_sorted_by_key(self):
        JiraIssue.objects.filter(id__in=[1, 2]).update(due_date=date(2026, 12, 12))
        self.assertEqual(self.keys("doing"), ["P01-1", "P01-2", "P02-5"])

    def test_range_follows_people_work(self):
        dated_ticket(6, self.project, self.a, kst(date(2026, 10, 1)), category="done", changed=kst(date(2026, 11, 1)))
        dated_ticket(7, self.project, self.a, kst(date(2026, 10, 1)))
        JiraIssue.objects.filter(id=7).update(is_subtask=True)
        dated_ticket(8, self.project, self.a, kst(date(2026, 10, 1)))
        JiraIssue.objects.filter(id=8).update(is_deleted=True)
        gone = make_project("P03", project_id=10003)
        JiraProject.objects.filter(id=gone.id).update(is_deleted=True)
        dated_ticket(9, gone, self.a, kst(date(2026, 10, 1)))
        dated_ticket(10, self.project, make_jira_user("acc-b", "나다라", "b@example.com"), kst(date(2026, 10, 1)))
        self.assertEqual(self.keys("doing"), ["P01-2", "P01-1", "P02-5"])
        self.assertEqual(self.keys("done"), ["P01-4"])

    def test_person_key_from_people_work_gathers_every_jira_account(self):
        second = make_jira_user("acc-a2", "가나다 둘", "A@Example.com")
        dated_ticket(11, self.project, second, kst(date(2026, 12, 2)), due=date(2026, 12, 5), key="P01-11")
        a = self.person_of(self.results(PATH + PERIOD), "a@example.com")
        self.assertEqual(a["doing"], 4)
        found = self.results(tickets_of(a["key"], "doing"))
        self.assertEqual((found["total"], found["tickets"][0]["key"]), (4, "P01-11"))

    def test_name_keyed_person_without_email(self):
        nameless = make_jira_user("acc-n", "라마바", None)
        dated_ticket(12, self.project, nameless, kst(date(2026, 12, 2)), key="P01-12")
        key = next(found["key"] for found in self.results(PATH + PERIOD)["people"] if found["name"] == "라마바")
        self.assertEqual([ticket["key"] for ticket in self.results(tickets_of(key, "doing"))["tickets"]], ["P01-12"])

    def test_app_account_tickets_are_not_listed(self):
        bot = make_jira_user("acc-bot", "자동봇", None, account_type="app")
        dated_ticket(13, self.project, bot, kst(date(2026, 12, 2)))
        for key in ("u:acc-bot", "n:자동봇"):
            with self.subTest(key=key):
                self.assertEqual(self.results(tickets_of(key, "doing"))["total"], 0)

    def test_fifty_one_tickets_leave_one_on_page_two(self):
        JiraIssue.objects.all().delete()
        for n in range(51):
            dated_ticket(100 + n, self.project, self.a, kst(date(2026, 12, 2)), key=f"P01-{100 + n}")
        first = self.results(tickets_of("e:a@example.com", "doing"))
        second = self.results(tickets_of("e:a@example.com", "doing", "&page=2"))
        third = self.results(tickets_of("e:a@example.com", "doing", "&page=3"))
        self.assertEqual((first["total"], len(first["tickets"])), (51, 50))
        self.assertEqual((second["total"], second["page"], len(second["tickets"])), (51, 2, 1))
        self.assertEqual((third["total"], third["tickets"]), (51, []))
        self.assertEqual(second["tickets"][0]["key"], "P01-150")

    def test_from_to_period_is_accepted(self):
        query = f"{TICKETS}?person=e:a@example.com&stage=done&from=2026-12-11&to=2026-12-17"
        self.assertEqual(self.results(query)["total"], 0)


class TicketSchemaTests(PeopleWorkCase):
    def test_schema_describes_the_tickets_api(self):
        schema = self.client.get("/schema/?format=json").json()
        operation = schema["paths"][TICKETS]["get"]
        names = {param["name"] for param in operation["parameters"]}
        self.assertTrue({"person", "stage", "unit", "start", "end", "page"} <= names)
        components = schema["components"]["schemas"]
        self.assertEqual(set(components["UsagePeopleWorkTicket"]["properties"]), TICKET_FIELDS)
        self.assertEqual(set(components["UsagePeopleWorkTickets"]["properties"]),
                         {"total", "page", "page_size", "tickets"})
        for name in ("UsagePeopleWorkPerson", "UsagePeopleWorkUnit"):
            self.assertTrue(set(DATE_FIELDS) <= set(components[name]["properties"]), name)


def active_person(n, name, activity):
    make_jira_user(f"acc-t{n:02d}", name, f"t{n:02d}@example.com")
    for item in range(activity):
        make_activity("jira", f"acc-t{n:02d}", date(2026, 12, 10), n * 100 + item, 10001)


RANK_NAMES = ("가민준", "나서연", "다하준", "라지우", "마서윤", "바도윤", "사하은", "아시우", "자지아", "차예준", "카수아", "타이안")


class TvActiveRankTests(TvCase):
    def setUp(self):
        super().setUp()
        make_project("P01", project_id=10001)
        for n, name in enumerate(RANK_NAMES):
            active_person(n, name, 0 if n >= 10 else n + 1)

    @both_on
    def test_top_and_least_do_not_overlap_and_least_has_no_zero(self):
        found = self.tv_results()["people_work"]
        top, least = found["top_active"], found["least_active"]
        self.assertEqual([row["activity"] for row in top], [10, 9, 8, 7, 6])
        self.assertEqual([row["activity"] for row in least], [1, 2, 3, 4, 5])
        self.assertEqual([row["name"] for row in top], ["차○준", "자○아", "아○우", "사○은", "바○윤"])
        self.assertEqual(set(top[0]), {"name", "activity"})
        self.assertFalse({row["name"] for row in top} & {row["name"] for row in least})
        self.assertNotIn(0, [row["activity"] for row in least])
        self.assertTrue(all(MASKED.match(row["name"]) for row in top + least))
        self.assertNotIn("@", str(top + least))

    @both_on
    def test_least_shrinks_when_few_people_are_active(self):
        Activity.objects.filter(user_key__in=[f"acc-t{n:02d}" for n in range(3, 10)]).delete()
        found = self.tv_results()["people_work"]
        self.assertEqual([row["activity"] for row in found["top_active"]], [3, 2, 1])
        self.assertEqual(found["least_active"], [])

    @both_on
    def test_least_people_carry_the_people_fields_for_those_not_in_people_least_first(self):
        for n in (10, 11):
            active_person(30 + n, RANK_NAMES[n][::-1], n + 1)
        found = self.tv_results()["people_work"]
        people, least = found["people"], found["least_people"]
        self.assertEqual([row["activity"] for row in people], [12, 11, 10, 9, 8, 7, 6, 5, 4, 3])
        self.assertEqual([row["activity"] for row in least], [1, 2])
        self.assertEqual(set(least[0]), set(people[0]))
        self.assertFalse({row["name"] for row in people} & {row["name"] for row in least})
        self.assertTrue(all(MASKED.match(row["name"]) for row in least))
        self.assertNotIn("@", str(least))

    @both_on
    def test_least_people_is_empty_when_everyone_fits_in_people(self):
        self.assertEqual(self.tv_results()["people_work"]["least_people"], [])

    @both_on
    def test_ties_sort_by_masked_name(self):
        Activity.objects.all().delete()
        active_person(20, "하나중", 2)
        active_person(21, "가나중", 2)
        names = [row["name"] for row in self.tv_results()["people_work"]["top_active"]]
        self.assertEqual(names, ["가○중", "하○중"])

    def test_absent_when_one_switch_is_off(self):
        for values in ({}, {"PEOPLE_WORK_ENABLED": True}, {"PEOPLE_WORK_TV_ENABLED": True}):
            with self.subTest(values=values), override_settings(**values):
                self.assertNotIn("people_work", self.tv_results())

    @both_on
    def test_tv_people_have_no_dates(self):
        people = str(self.tv_results()["people_work"]["people"])
        for field in DATE_FIELDS:
            self.assertNotIn(field, people)
