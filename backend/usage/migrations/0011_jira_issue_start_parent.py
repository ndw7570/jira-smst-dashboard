from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("usage", "0010_drop_ss_sheet_person"),
    ]

    operations = [
        migrations.AddField(
            model_name="jiraissue",
            name="parent_key",
            field=models.CharField(blank=True, max_length=50, null=True),
        ),
        migrations.AddField(
            model_name="jiraissue",
            name="parent_summary",
            field=models.CharField(blank=True, max_length=255, null=True),
        ),
        migrations.AddField(
            model_name="jiraissue",
            name="start_date",
            field=models.DateField(blank=True, null=True),
        ),
    ]
