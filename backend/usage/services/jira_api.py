import base64
from itertools import islice

from django.conf import settings

from usage.services.http import ApiCallError, Http

SEARCH_FIELDS = [
    "assignee",
    "reporter",
    "project",
    "updated",
    "created",
    "status",
    "statuscategorychangedate",
    "summary",
    "duedate",
    "priority",
    "issuetype",
    "parent",
]
ID_FIELDS = ["id"]
SEARCH_PAGE_SIZE = 100
PROJECT_PAGE_SIZE = 50
ASSIGNABLE_MAX = 1000
AUDIT_PAGE_SIZE = 1000


def flagged_field():
    return settings.JIRA_FLAGGED_FIELD


def start_field():
    return settings.JIRA_START_FIELD


def search_fields():
    return [*SEARCH_FIELDS, flagged_field(), *filter(None, [start_field()])]


def jira_http(config):
    credential = f"{config.jira_email}:{config.jira_token}".encode()
    headers = {
        "Authorization": "Basic " + base64.b64encode(credential).decode(),
        "Accept": "application/json",
    }
    return Http(config.jira_base_url.rstrip("/"), headers)


class JiraApi:
    def __init__(self, http):
        self.http = http

    def search_jql(self, jql):
        yield from self.search_pages(jql, search_fields())

    def search_ids(self, jql):
        yield from self.search_pages(jql, ID_FIELDS)

    def sample(self, jql, fields, limit):
        return list(islice(self.search_pages(jql, fields, min(limit, SEARCH_PAGE_SIZE)), limit))

    def search_pages(self, jql, fields, page_size=SEARCH_PAGE_SIZE):
        body = {"jql": jql, "fields": fields, "maxResults": page_size}
        while True:
            page = self.http.post("/rest/api/3/search/jql", body)
            yield from page.get("issues", [])
            token = page.get("nextPageToken")
            if not token:
                return
            body = {**body, "nextPageToken": token}

    def approximate_count(self, jql):
        return self.http.post("/rest/api/3/search/approximate-count", {"jql": jql})["count"]

    def projects(self):
        path = "/rest/api/3/project/search"
        start = 0
        while True:
            page = self.http.get(path, {"expand": "insight", "startAt": start, "maxResults": PROJECT_PAGE_SIZE})
            if "isLast" not in page:
                raise ApiCallError(None, "GET", path, kind="BAD_RESPONSE")
            values = page.get("values", [])
            yield from values
            if page["isLast"] or not values:
                return
            start += PROJECT_PAGE_SIZE

    def project_lead(self, project_id):
        return self.http.get(f"/rest/api/3/project/{project_id}", {"expand": "lead"}).get("lead")

    def application_roles(self):
        return self.http.get("/rest/api/3/applicationrole", {})

    def audit_records(self):
        path = "/rest/api/3/auditing/record"
        offset = 0
        while True:
            page = self.http.get(path, {"offset": offset, "limit": AUDIT_PAGE_SIZE})
            if "records" not in page:
                raise ApiCallError(None, "GET", path, kind="BAD_RESPONSE")
            records = page["records"]
            yield from records
            offset += len(records)
            if not records or offset >= page.get("total", 0):
                return

    def assignable(self, project_key):
        return self.http.get(
            "/rest/api/3/user/assignable/search",
            {"project": project_key, "maxResults": ASSIGNABLE_MAX},
        )

    def fields(self):
        return self.http.get("/rest/api/3/field", {})

    def myself(self):
        return self.http.get("/rest/api/3/myself", {})
