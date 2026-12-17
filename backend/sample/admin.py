from django.contrib import admin

from sample.models import Category, Item, ItemNote


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ("id", "code", "name", "sort_order", "is_deleted")

    def get_queryset(self, request):
        return Category.objects.all_with_deleted()


class ItemNoteInline(admin.TabularInline):
    model = ItemNote
    extra = 0


@admin.register(Item)
class ItemAdmin(admin.ModelAdmin):
    list_display = ("id", "title", "status", "category", "is_deleted")
    list_filter = ("status", "is_deleted")
    inlines = (ItemNoteInline,)

    def get_queryset(self, request):
        return Item.objects.all_with_deleted()
