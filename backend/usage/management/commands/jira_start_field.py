from argparse import ArgumentTypeError

from django.core.management.base import BaseCommand, CommandError

from usage.services.http import ApiCallError
from usage.services.jira_api import JiraApi, jira_http
from usage.services.settings_view import collect_config, config_error

START_NAME = "start date"
DEFAULT_SAMPLE = 200
SAMPLE_JQL = "created >= -365d ORDER BY created DESC"


def positive_int(text):
    try:
        number = int(text)
    except ValueError:
        raise ArgumentTypeError("1 이상 정수") from None
    if number < 1:
        raise ArgumentTypeError("1 이상 정수")
    return number


class Command(BaseCommand):
    help = "Jira 「Start date」 칸 id 와 최근 티켓에서 채워진 비율만 읽기 전용으로 찍는다(티켓 값은 찍지도 저장하지도 않는다)"

    def add_arguments(self, parser):
        parser.add_argument("--sample", type=positive_int, default=DEFAULT_SAMPLE)

    def handle(self, *args, sample=DEFAULT_SAMPLE, **options):
        error = config_error("jira")
        if error:
            raise CommandError(f"Jira {error}")
        api = JiraApi(jira_http(collect_config()))
        try:
            found = [field for field in api.fields() if START_NAME in (field.get("name") or "").lower()]
            if not found:
                self.stdout.write("이름에 「Start date」 가 든 칸이 없습니다. JIRA_START_FIELD 는 비워 둡니다")
                return
            for field in found:
                self.stdout.write(f"{field['id']} {field['name']}")
            issues = api.sample(SAMPLE_JQL, [field["id"] for field in found], sample)
        except ApiCallError as error:
            raise CommandError(str(error)) from error
        if not issues:
            self.stdout.write("받은 티켓이 없어 비율을 셀 수 없습니다")
            return
        for field in found:
            filled = sum(1 for issue in issues if (issue.get("fields") or {}).get(field["id"]))
            self.stdout.write(f"{field['id']}: 채워진 비율 {round(100 * filled / len(issues))}% (최근 티켓 {len(issues)}건)")
