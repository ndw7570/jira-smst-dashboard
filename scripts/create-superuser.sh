#!/bin/sh
set -eu

if [ "$#" -gt 1 ]; then
    echo "usage: $0 [username]" >&2
    exit 2
fi

cd "$(dirname "$0")/.."

if ! docker compose version >/dev/null 2>&1; then
    echo "error: docker compose v2 is not available (or this user cannot run docker; try sudo)" >&2
    exit 1
fi

if [ ! -t 0 ]; then
    echo "error: run this in an interactive terminal, the password is typed at the prompt" >&2
    exit 1
fi

if [ -z "$(docker compose ps --status running -q web)" ]; then
    echo "error: the web service is not running, start it with: docker compose up -d" >&2
    exit 1
fi

if [ "$#" -eq 1 ]; then
    exec docker compose exec web python manage.py createsuperuser --username "$1"
fi

exec docker compose exec web python manage.py createsuperuser
