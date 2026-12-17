from drf_spectacular.contrib.rest_framework_simplejwt import SimpleJWTScheme


class TempPasswordGateScheme(SimpleJWTScheme):
    target_class = "users.auth.TempPasswordGateAuthentication"
