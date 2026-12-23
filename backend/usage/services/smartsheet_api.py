from usage.services.http import ApiCallError, Http

SMARTSHEET_BASE_URL = "https://api.smartsheet.com/2.0"
REPORT_PAGE_SIZE = 10000
USERS_PAGE_SIZE = 100
SHARES_PAGE_SIZE = 100
CHILDREN_PAGE_SIZE = 100
SHEETS_PAGE_SIZE = 50
GROUPS_PAGE_SIZE = 100
CONTACT_LEVEL = {"level": "1"}


def smartsheet_http(config):
    headers = {
        "Authorization": f"Bearer {config.ss_token}",
        "Accept": "application/json",
    }
    return Http(SMARTSHEET_BASE_URL, headers)


class SmartsheetApi:
    def __init__(self, http):
        self.http = http

    def report(self, report_id):
        for page in self.report_pages(report_id):
            yield from page.get("rows", [])

    def report_pages(self, report_id):
        path = f"/reports/{report_id}"
        page_number = 1
        while True:
            page = self.http.get(path, {"pageSize": REPORT_PAGE_SIZE, "page": page_number, "include": "objectValue"})
            if "totalRowCount" not in page:
                raise ApiCallError(None, "GET", path, kind="BAD_RESPONSE")
            yield page
            if page["totalRowCount"] <= page_number * REPORT_PAGE_SIZE:
                return
            page_number += 1

    def report_columns(self, report_id):
        page = self.http.get(f"/reports/{report_id}", {"pageSize": 1, "page": 1})
        return page.get("columns", [])

    def report_head(self, report_id):
        path = f"/reports/{report_id}"
        page = self.http.get(path, {"pageSize": 1, "page": 1})
        if "totalRowCount" not in page:
            raise ApiCallError(None, "GET", path, kind="BAD_RESPONSE")
        return page

    def plan_users(self, plan_id):
        page_number = 1
        while True:
            page = self.http.get(
                "/users",
                {"planId": plan_id, "include": "lastLogin", "page": page_number, "pageSize": USERS_PAGE_SIZE},
            )
            yield from page.get("data", [])
            if page_number >= page.get("totalPages", 1):
                return
            page_number += 1

    def sheets(self):
        page_number = 1
        while True:
            page = self.http.get("/sheets", {"include": "ownerInfo", "page": page_number, "pageSize": SHEETS_PAGE_SIZE})
            if "totalPages" not in page:
                raise ApiCallError(None, "GET", "/sheets", kind="BAD_RESPONSE")
            yield from page.get("data", [])
            if page_number >= page["totalPages"]:
                return
            page_number += 1

    def sheet_columns(self, sheet_id, with_contacts=False):
        path = f"/sheets/{sheet_id}/columns"
        params = {"includeAll": "true", **(CONTACT_LEVEL if with_contacts else {})}
        page = self.http.get(path, params)
        if "data" not in page:
            raise ApiCallError(None, "GET", path, kind="BAD_RESPONSE")
        return page["data"]

    def sheet_column_rows(self, sheet_id, column_ids, with_contacts=False):
        path = f"/sheets/{sheet_id}"
        params = {"columnIds": ",".join(str(column_id) for column_id in column_ids)}
        if with_contacts:
            params.update({"include": "objectValue", **CONTACT_LEVEL})
        sheet = self.http.get(path, params)
        if "rows" not in sheet:
            raise ApiCallError(None, "GET", path, kind="BAD_RESPONSE")
        return sheet["rows"]

    def groups(self):
        page_number = 1
        while True:
            page = self.http.get("/groups", {"page": page_number, "pageSize": GROUPS_PAGE_SIZE})
            if "totalPages" not in page:
                raise ApiCallError(None, "GET", "/groups", kind="BAD_RESPONSE")
            yield from page.get("data", [])
            if page_number >= page["totalPages"]:
                return
            page_number += 1

    def group(self, group_id):
        return self.http.get(f"/groups/{group_id}", {})

    def workspace_shares(self, workspace_id):
        params = {"assetType": "workspace", "assetId": workspace_id, "maxItems": SHARES_PAGE_SIZE}
        while True:
            page = self.http.get("/shares", params)
            yield from page.get("items", [])
            last_key = page.get("lastKey")
            if not last_key:
                return
            params = {**params, "lastKey": last_key}

    def workspace_metadata(self, workspace_id):
        return self.http.get(f"/workspaces/{workspace_id}/metadata", {})

    def workspace_children(self, workspace_id):
        yield from self.children(f"/workspaces/{workspace_id}/children")

    def folder_children(self, folder_id):
        yield from self.children(f"/folders/{folder_id}/children")

    def children(self, path):
        params = {"childrenResourceTypes": "sheets,folders", "maxItems": CHILDREN_PAGE_SIZE}
        while True:
            page = self.http.get(path, params)
            yield from page.get("data", [])
            last_key = page.get("lastKey")
            if not last_key:
                return
            params = {**params, "lastKey": last_key}

    def me(self):
        return self.http.get("/users/me", {})
