from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("usage", "0007_account_event_reclassify"),
    ]

    operations = [
        migrations.AddField(
            model_name="sssheet",
            name="row_total",
            field=models.IntegerField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="sssheet",
            name="done_total",
            field=models.IntegerField(blank=True, null=True),
        ),
    ]
