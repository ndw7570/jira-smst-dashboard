import base64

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
]
SEARCH_PAGE_SIZE = 100
PROJECT_PAGE_SIZE = 50
ASSIGNABLE_MAX = 1000
AUDIT_PAGE_SIZE = 1000


def flagged_field():
    return settings.JIRA_FLAGGED_FIELD


def search_fields():
    return [*SEARCH_FIELDS, flagged_field()]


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
        body = {"jql": jql, "fields": search_fields(), "maxResults": SEARCH_PAGE_SIZE}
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

    def audit_records(self, since):
        path = "/rest/api/3/auditing/record"
        offset = 0
        while True:
            params = {"offset": offset, "limit": AUDIT_PAGE_SIZE}
            if since is not None:
                params["from"] = since
            page = self.http.get(path, params)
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

    def myself(self):
        return self.http.get("/rest/api/3/myself", {})
