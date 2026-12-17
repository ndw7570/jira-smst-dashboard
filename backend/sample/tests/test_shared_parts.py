import django_filters
from django.db import connection
from django.test import SimpleTestCase
from django.test.utils import CaptureQueriesContext

from core.serializers import soft_exclusion
from core.tests.fixture_app.models import Decision
from core.views.common import BaseCommonViewSet
from sample.models import Category, Item
from sample.serializers import ItemWriteSerializer
from sample.tests.helpers import SampleCase
from sample.tests.test_frame_contract import viewset_for

CATEGORIES = "/api/sample/categories/"
ITEMS = "/api/sample/items/"


class SharedSerializersTest(SimpleTestCase):
    def test_only_the_soft_delete_family_is_shared(self):
        shared = {name for name, value in vars(soft_exclusion).items()
                  if isinstance(value, type) and name.endswith("Serializer")}

        self.assertEqual(shared, {
            "BaseSerializer", "SoftDeleteSerializer", "BasePlainSerializer", "SoftDeletePlainSerializer",
        })


class DecisionFilter(django_filters.FilterSet):
    title = django_filters.CharFilter(field_name="title", lookup_expr="exact")

    class Meta:
        model = Decision
        fields = ["title"]


class DecisionByFilterSetView(BaseCommonViewSet):
    queryset = Decision.objects.all()
    serializer_class = ItemWriteSerializer
    filterset_class = DecisionFilter
    allowed_roles = {"*": ("role_a",)}


class TwoFilterStylesTest(SampleCase):
    def test_filter_fields_style(self):
        self.make_item(title="찾을 것")
        self.make_item(title="다른 것")

        res = self.as_user(self.reader).get(f"{ITEMS}?title=찾을")

        self.assertEqual([r["title"] for r in res.data["results"]], ["찾을 것"])

    def test_filterset_style_filters(self):
        keep = Decision.objects.create(title="keep")
        Decision.objects.create(title="drop")
        view = viewset_for(DecisionByFilterSetView, self.admin, "list", "?title=keep")

        rows = view.filter_queryset(view.get_queryset())

        self.assertEqual([r.pk for r in rows], [keep.pk])

    def test_filterset_style_rejects_unknown_params(self):
        view = viewset_for(DecisionByFilterSetView, self.admin, "list", "?nope=1")

        with self.assertRaises(Exception) as caught:
            view.get_queryset()
        self.assertEqual(caught.exception.get_codes(), {"nope": "unknown_query_param"})


class SelectListTest(SampleCase):
    def test_list_joins_what_select_list_declares(self):
        from sample.views import ItemViewSet

        qs = viewset_for(ItemViewSet, self.reader, "list").get_queryset()

        self.assertIn("category", qs.query.select_related)

    def test_list_query_count_stays_flat(self):
        other = Category.objects.create(code="c9", name="분류 아홉")
        for i in range(5):
            Item.objects.create(title=f"t{i}", category=other)
        self.as_user(self.reader)

        with self.assertDataQueries(3):
            self.client.get(ITEMS)


class OptionsViewTest(SampleCase):
    def test_options_return_only_declared_fields(self):
        res = self.as_user(self.reader).get(f"{CATEGORIES}?view=options")

        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["results"], [{"id": self.category.pk, "name": "분류 하나"}])

    def test_options_read_only_declared_columns(self):
        self.as_user(self.reader)

        with CaptureQueriesContext(connection) as seen:
            self.client.get(f"{CATEGORIES}?view=options")

        sql = next(q["sql"] for q in seen.captured_queries if "sample_categories" in q["sql"])
        self.assertNotIn("sort_order", sql.split("FROM")[0])

    def test_options_skip_deleted_rows(self):
        Category.objects.create(code="gone", name="지움").delete()

        res = self.as_user(self.reader).get(f"{CATEGORIES}?view=options")

        self.assertEqual(len(res.data["results"]), 1)

    def test_options_honour_filters(self):
        Category.objects.create(code="c2", name="둘째")

        res = self.as_user(self.reader).get(f"{CATEGORIES}?view=options&code=c2")

        self.assertEqual([r["name"] for r in res.data["results"]], ["둘째"])

    def test_viewset_without_option_fields_says_so(self):
        res = self.as_user(self.reader).get("/api/sample/notes/?view=options")

        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["code"], "VALIDATION_FAILED")

    def test_unknown_view_value_is_400(self):
        res = self.as_user(self.reader).get(f"{CATEGORIES}?view=tree")

        self.assertEqual(res.status_code, 400)
