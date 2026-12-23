from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from django.test import SimpleTestCase, override_settings
from rest_framework.test import APIClient

from usage.models import JiraIssue, JiraProject, SsSheet, SsSheetPerson
from usage.services.people_work import rate
from usage.tests.factories import make_activity, make_issue, make_jira_user, make_project, make_ss_user, make_workspace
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


def sheet_person(sheet, email, rows, done, doing=0, overdue=0):
    return SsSheetPerson.objects.create(sheet=sheet, email=email, row_total=rows, done_total=done, doing_total=doing,
                                        overdue_total=overdue, counted_on=TODAY)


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
            "done": 1, "rate": 33, "overdue": 1, "activity": 0,
        }])
        self.assertEqual(results["summary"], {
            "people_active": 0, "task_total": 3, "done_total": 1, "rate": 33, "overdue": 1,
        })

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
class SheetTaskTests(PeopleWorkCase):
    def setUp(self):
        super().setUp()
        self.sheet = SsSheet.objects.create(id=11, name="시트 하나", workspace=make_workspace(1, "개발"))
        make_ss_user("a@example.com", "가나다")
        sheet_person(self.sheet, "a@example.com", 3, 1, doing=1, overdue=None)
        sheet_person(self.sheet, "b@example.com", 2, 0, doing=1, overdue=1)

    def test_synthetic_sheet_counts(self):
        results = self.results(PATH + PERIOD)
        a = self.person_of(results, "a@example.com")
        self.assertEqual(a["units"], [{
            "tool": "smartsheet", "id": "s:11", "name": "시트 하나", "task_total": 3, "todo": 1, "doing": 1,
            "done": 1, "rate": 33, "overdue": None, "activity": 0,
        }])
        self.assertEqual((a["name"], a["overdue"]), ("가나다", None))
        b = self.person_of(results, "b@example.com")
        self.assertEqual((b["name"], b["task_total"], b["todo"], b["overdue"]), ("b@example.com", 2, 1, 1))
        self.assertEqual(results["summary"]["overdue"], 1)

    def test_null_overdue_adds_only_numbers(self):
        project = make_project("P01", project_id=10001)
        user = make_jira_user("acc-a", "가나다", "a@example.com")
        jira_ticket(1, project, user, due=TODAY - timedelta(days=3))
        a = self.person_of(self.results(PATH + PERIOD), "a@example.com")
        self.assertEqual((a["tools"], a["unit_count"], a["task_total"], a["overdue"]), (["jira", "smartsheet"], 2, 4, 1))
        self.assertEqual(sorted(unit["id"] for unit in a["units"]), ["j:10001", "s:11"])

    def test_sheet_without_workspace_is_a_unit_and_deleted_sheet_is_not(self):
        other = SsSheet.objects.create(id=12, name="기타 시트")
        gone = SsSheet.objects.create(id=13, name="지운 시트", is_deleted=True)
        sheet_person(other, "a@example.com", 1, 1)
        sheet_person(gone, "a@example.com", 5, 0)
        a = self.person_of(self.results(PATH + PERIOD), "a@example.com")
        self.assertEqual(sorted(unit["id"] for unit in a["units"]), ["s:11", "s:12"])
        self.assertEqual(a["task_total"], 4)

    def test_sheets_without_assignee_count_alive_false_only(self):
        SsSheet.objects.filter(id=11).update(has_assignee_col=False)
        SsSheet.objects.create(id=12, name="둘", has_assignee_col=False)
        SsSheet.objects.create(id=13, name="셋", has_assignee_col=False, is_deleted=True)
        SsSheet.objects.create(id=14, name="넷", has_assignee_col=None)
        SsSheet.objects.create(id=15, name="다섯", has_assignee_col=True)
        self.assertEqual(self.results(PATH + PERIOD)["ss_sheets_without_assignee"], 2)

    def test_tool_filter(self):
        project = make_project("P01", project_id=10001)
        jira_ticket(1, project, make_jira_user("acc-c", "다라마", "c@example.com"))
        jira_only = self.results(PATH + PERIOD + "&tool=jira")
        self.assertEqual([found["email"] for found in jira_only["people"]], ["c@example.com"])
        sheet_only = self.results(PATH + PERIOD + "&tool=smartsheet")
        self.assertEqual(sorted(found["email"] for found in sheet_only["people"]), ["a@example.com", "b@example.com"])
        self.assertEqual(len(self.results(PATH + PERIOD + "&tool=all")["people"]), 3)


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
        self.assertEqual(results["summary"]["people_active"], 1)

    def test_last_activity_ignores_period_and_people_without_anything_are_left_out(self):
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
            "name", "activity", "active_days", "unit_count", "task_total", "rate", "overdue", "units", "units_more",
        })
        self.assertEqual((first["name"], first["activity"], first["unit_count"], first["units_more"]), ("사○○이", 7, 7, 2))
        self.assertEqual(len(first["units"]), 5)
        self.assertEqual(set(first["units"][0]), {"tool", "name", "todo", "doing", "done", "rate"})
        self.assertTrue(all(MASKED.match(row["name"]) for row in found["people"]))
        self.assertNotIn("@", str(found))
        self.assertNotIn("사람01이", str(found))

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
        self.assertEqual(self.tv_results()["people_work"]["people"], [])
