import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("usage", "0008_ss_sheet_progress"),
    ]

    operations = [
        migrations.AddField(
            model_name="jiraissue",
            name="is_subtask",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="sssheet",
            name="has_assignee_col",
            field=models.BooleanField(blank=True, null=True),
        ),
        migrations.CreateModel(
            name="SsSheetPerson",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("email", models.CharField(max_length=254)),
                ("row_total", models.IntegerField()),
                ("done_total", models.IntegerField()),
                ("doing_total", models.IntegerField()),
                ("overdue_total", models.IntegerField(blank=True, null=True)),
                ("counted_on", models.DateField()),
                (
                    "sheet",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="people",
                        to="usage.sssheet",
                    ),
                ),
            ],
            options={
                "db_table": "ss_sheet_person",
                "indexes": [
                    models.Index(fields=["email"], name="ix_ss_sheet_person_email")
                ],
                "constraints": [
                    models.UniqueConstraint(
                        fields=("sheet", "email"), name="uq_ss_sheet_person_sheet_email"
                    )
                ],
            },
        ),
    ]
