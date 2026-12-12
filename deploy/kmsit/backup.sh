#!/bin/sh
set -eu
umask 077

ROOT=${NKA_DEPLOY_ROOT:-/www/wwwroot/nka-dms}
RELEASE="$ROOT/release"
ENV_FILE="$ROOT/.env"
COMPOSE="$RELEASE/deploy/kmsit/docker-compose.kmsit.yml"
BACKUP_DIR="$ROOT/backups"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)

test -r "$ENV_FILE"
test -f "$COMPOSE"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

docker compose --project-name nka-dms-prod --env-file "$ENV_FILE" -f "$COMPOSE" \
  exec -T postgres sh -ec 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > "$BACKUP_DIR/nka-dms-$STAMP.dump"

MEDIA_VOLUME=$(docker inspect "$(docker compose --project-name nka-dms-prod --env-file "$ENV_FILE" -f "$COMPOSE" ps -q api)" --format '{{range .Mounts}}{{if eq .Destination "/data/media"}}{{.Name}}{{end}}{{end}}')
test -n "$MEDIA_VOLUME"
docker run --rm -v "$MEDIA_VOLUME:/media:ro" -v "$BACKUP_DIR:/backup" alpine:3.20 \
  tar -C /media -czf "/backup/nka-dms-media-$STAMP.tar.gz" .

sha256sum "$BACKUP_DIR/nka-dms-$STAMP.dump" "$BACKUP_DIR/nka-dms-media-$STAMP.tar.gz" \
  > "$BACKUP_DIR/nka-dms-$STAMP.sha256"
chmod 600 "$BACKUP_DIR/nka-dms-$STAMP.dump" "$BACKUP_DIR/nka-dms-media-$STAMP.tar.gz" "$BACKUP_DIR/nka-dms-$STAMP.sha256"
printf '%s\n' "$STAMP"
