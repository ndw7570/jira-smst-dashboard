from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ("usage", "0009_people_work"),
    ]

    operations = [
        migrations.DeleteModel(
            name="SsSheetPerson",
        ),
        migrations.RemoveField(
            model_name="sssheet",
            name="has_assignee_col",
        ),
    ]
