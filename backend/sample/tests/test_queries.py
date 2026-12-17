from sample.models import Category, Item, ItemNote
from sample.tests.helpers import SampleCase

ITEMS = "/api/sample/items/"


class ListQueryTests(SampleCase):
    def setUp(self):
        super().setUp()
        self.first = self.make_item("서버 점검")
        self.second = self.make_item("메일 확인", status="submitted")
        self.client = self.as_user(self.reader)

    def results(self, query=""):
        res = self.client.get(f"{ITEMS}{query}")
        self.assertEqual(res.status_code, 200, res.data)
        return res.data["results"]

    def test_declared_filter(self):
        self.assertEqual([r["id"] for r in self.results("?title=서버")], [self.first.pk])

    def test_multi_value_filter(self):
        rows = self.results("?status=draft&status=submitted")
        self.assertEqual({r["id"] for r in rows}, {self.first.pk, self.second.pk})

    def test_isnull_filter(self):
        Item.objects.filter(pk=self.second.pk).update(approved_by=self.reviewer.pk)
        self.assertEqual([r["id"] for r in self.results("?unapproved=true")], [self.first.pk])

    def test_undeclared_param_is_refused(self):
        self.assertEqual(self.client.get(f"{ITEMS}?secret=1").status_code, 400)

    def test_default_ordering(self):
        self.assertEqual([r["id"] for r in self.results()], [self.second.pk, self.first.pk])

    def test_paginated_envelope(self):
        res = self.client.get(f"{ITEMS}?page_size=1")
        self.assertEqual(res.data["meta"]["count"], 2)
        self.assertEqual(len(res.data["results"]), 1)

    def test_no_page_returns_every_row_in_the_envelope(self):
        res = self.client.get(f"{ITEMS}?no_page=1")
        self.assertIsInstance(res.data["results"], list)

    def test_view_level_pagination_off(self):
        res = self.client.get("/api/sample/categories/")
        self.assertIsInstance(res.data["results"], list)

    def test_list_rows_are_short(self):
        row = self.results()[0]
        self.assertIn("category_name", row)
        self.assertNotIn("notes", row)
        self.assertNotIn("is_deleted", row)

    def test_detail_switch_on_list(self):
        row = self.results("?detail=true")[0]
        self.assertIn("notes", row)

    def test_retrieve_is_detail(self):
        ItemNote.objects.create(item=self.first, body="메모")
        res = self.client.get(f"{ITEMS}{self.first.pk}/")
        self.assertEqual(res.data["results"]["notes"][0]["body"], "메모")

    def test_list_query_count_does_not_grow(self):
        other = Category.objects.create(code="c2", name="분류 둘")
        for i in range(5):
            Item.objects.create(title=f"t{i}", category=other)
        with self.assertDataQueries(3):
            self.client.get(ITEMS)


class SoftDeleteViewTests(SampleCase):
    def setUp(self):
        super().setUp()
        self.item = self.make_item()
        self.note = ItemNote.objects.create(item=self.item, body="메모")

    def test_destroy_hides_row_and_children(self):
        res = self.as_user(self.editor).delete(f"{ITEMS}{self.item.pk}/")
        self.assertEqual(res.status_code, 200)
        self.assertFalse(Item.objects.filter(pk=self.item.pk).exists())
        self.assertFalse(ItemNote.objects.filter(pk=self.note.pk).exists())
        self.assertTrue(ItemNote.objects.all_with_deleted().get(pk=self.note.pk).is_deleted)

    def test_deleted_mode_lists_only_deleted(self):
        self.item.delete()
        res = self.as_user(self.admin).get(f"{ITEMS}?soft_delete_mode=deleted")
        self.assertEqual([r["id"] for r in res.data["results"]], [self.item.pk])

    def test_is_deleted_shows_only_in_all_mode(self):
        res = self.as_user(self.admin).get(f"{ITEMS}?soft_delete_mode=all")
        self.assertIn("is_deleted", res.data["results"][0])

    def test_is_deleted_cannot_be_written(self):
        self.item.delete()
        self.as_user(self.editor).patch(
            f"{ITEMS}{self.item.pk}/?soft_delete_mode=all", {"is_deleted": False}, format="json",
        )
        self.assertTrue(Item.objects.all_with_deleted().get(pk=self.item.pk).is_deleted)

    def test_prefetch_skips_deleted_children(self):
        ItemNote.objects.create(item=self.item, body="지움").delete()
        res = self.as_user(self.reader).get(f"{ITEMS}{self.item.pk}/")
        self.assertEqual([n["body"] for n in res.data["results"]["notes"]], ["메모"])

    def test_child_still_reaches_deleted_parent(self):
        self.item.delete()
        note = ItemNote.objects.all_with_deleted().get(pk=self.note.pk)
        self.assertTrue(note.item.is_deleted)
