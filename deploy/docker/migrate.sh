#!/bin/sh
set -e
until goose -dir /migrations status 2>/dev/null; do
  echo "waiting for postgres..."
  sleep 2
done
goose -dir /migrations up