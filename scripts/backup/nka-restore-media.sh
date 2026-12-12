#!/usr/bin/env bash
# Restore media into isolated volume — never overwrite active DEV volume without Owner OK.
set -euo pipefail
ARCHIVE="${1:?usage: nka-restore-media.sh path-to.tar.gz}"
TARGET_VOL="${NKA_MEDIA_RESTORE_VOLUME:-nka_media_restore_verify}"
docker volume create "$TARGET_VOL" >/dev/null
docker run --rm -v "${TARGET_VOL}:/data" -v "$(cd "$(dirname "$ARCHIVE")" && pwd):/backup:ro" alpine:3.20 \
  sh -c "rm -rf /data/* && tar xzf \"/backup/$(basename "$ARCHIVE")\" -C /data"
COUNT=$(docker run --rm -v "${TARGET_VOL}:/data" alpine:3.20 sh -c "find /data -type f | wc -l")
echo "Restored $COUNT files into volume $TARGET_VOL"