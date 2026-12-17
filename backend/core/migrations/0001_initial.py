from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name="AuditEntry",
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
                ("occurred_at", models.DateTimeField(auto_now_add=True)),
                ("actor_id", models.IntegerField(blank=True, null=True)),
                ("actor_name", models.CharField(max_length=150)),
                ("actor_role", models.CharField(max_length=20)),
                ("action", models.CharField(max_length=100)),
                ("detail", models.TextField(blank=True, default="")),
                (
                    "target_type",
                    models.CharField(blank=True, default="", max_length=100),
                ),
                ("target_id", models.CharField(blank=True, default="", max_length=64)),
            ],
            options={
                "db_table": "audit_entries",
                "base_manager_name": "objects",
                "indexes": [
                    models.Index(fields=["-occurred_at"], name="ix_audit_time"),
                    models.Index(
                        fields=["target_type", "target_id", "-occurred_at"],
                        name="ix_audit_target_time",
                    ),
                ],
            },
        ),
    ]
