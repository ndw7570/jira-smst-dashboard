#!/bin/sh
set -eu

ensure_superuser() {
    if [ -z "${DJANGO_SUPERUSER_USERNAME:-}" ] || [ -z "${DJANGO_SUPERUSER_PASSWORD:-}" ]; then
        echo "superuser: skipped, DJANGO_SUPERUSER_USERNAME and DJANGO_SUPERUSER_PASSWORD are not both set"
        return
    fi
    if python manage.py shell -c "import os, sys; from django.contrib.auth import get_user_model; sys.exit(0 if get_user_model().objects.filter(**{get_user_model().USERNAME_FIELD: os.environ['DJANGO_SUPERUSER_USERNAME']}).exists() else 1)"; then
        echo "superuser: skipped, account already exists"
        return
    fi
    python manage.py createsuperuser --noinput
    echo "superuser: created"
}

case "${1:-}" in
    web)
        python manage.py migrate --noinput
        python manage.py createcachetable
        ensure_superuser
        python manage.py collectstatic --noinput
        exec gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers 3 --timeout 60 --access-logfile - --error-logfile -
        ;;
    collector)
        until python manage.py migrate --check >/dev/null 2>&1; do
            echo "collector: database not migrated yet, retrying in 5s"
            sleep 5
        done
        exec python manage.py collect --loop
        ;;
    *)
        echo "usage: entrypoint.sh web|collector" >&2
        exit 2
        ;;
esac
