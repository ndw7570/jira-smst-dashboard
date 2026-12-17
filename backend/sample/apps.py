from django.apps import AppConfig


class SampleConfig(AppConfig):
    name = "sample"
    label = "sample"
    verbose_name = "샘플"
    default_auto_field = "django.db.models.BigAutoField"

    def ready(self):
        import sample.checks
