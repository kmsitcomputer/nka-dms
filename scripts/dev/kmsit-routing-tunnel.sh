#!/bin/sh
set -eu

host="kmsit"
car_container="kmsit-routing-osrm-car-1"
motorcycle_container="kmsit-routing-osrm-motorcycle-1"

remote_ip() {
  container="$1"
  ssh -o BatchMode=yes -o ConnectTimeout=10 "$host" \
    "docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' '$container'"
}

car_ip="$(remote_ip "$car_container")"
motorcycle_ip="$(remote_ip "$motorcycle_container")"
case "$car_ip:$motorcycle_ip" in
  *[!0-9.:]*|:*|*:) echo "KMSITRouting OSRM containers have no valid IPv4 address" >&2; exit 1 ;;
esac

exec ssh -N -o BatchMode=yes -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
  -L "0.0.0.0:15002:127.0.0.1:8080" \
  -L "0.0.0.0:15000:${car_ip}:5000" \
  -L "0.0.0.0:15001:${motorcycle_ip}:5000" \
  "$host"
