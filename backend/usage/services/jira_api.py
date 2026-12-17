import base64

from usage.services.http import ApiCallError, Http

SEARCH_FIELDS = [
    "assignee",
    "reporter",
    "project",
    "updated",
    "created",
    "status",
    "statuscategorychangedate",
]
SEARCH_PAGE_SIZE = 100
PROJECT_PAGE_SIZE = 50
ASSIGNABLE_MAX = 1000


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
        body = {"jql": jql, "fields": SEARCH_FIELDS, "maxResults": SEARCH_PAGE_SIZE}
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

    def assignable(self, project_key):
        return self.http.get(
            "/rest/api/3/user/assignable/search",
            {"project": project_key, "maxResults": ASSIGNABLE_MAX},
        )

    def myself(self):
        return self.http.get("/rest/api/3/myself", {})
