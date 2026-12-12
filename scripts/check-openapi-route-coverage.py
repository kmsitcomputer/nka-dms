#!/usr/bin/env python3
"""Compare NKA API Go handler registrations against OpenAPI method/path coverage.

This intentionally checks route/method presence only. It does not validate that
request and response schemas are complete or semantically accurate.
"""
from pathlib import Path
import json
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
SERVER_DIR = ROOT / "apps/api/internal/server"
SPEC = ROOT / "contracts/openapi/nka-api-v1.yaml"
ROUTE_MAP_SOURCE = ROOT / "scripts/audit/generate-api-route-handler-map.go"
route_map = subprocess.run(
    ["go", "run", str(ROUTE_MAP_SOURCE)],
    cwd=ROOT,
    check=True,
    capture_output=True,
    text=True,
)
source_routes = {
    (route["method"], re.sub(r"^/api/v1", "", route["path"]))
    for route in json.loads(route_map.stdout)["routes"]
}

spec_lines = SPEC.read_text().splitlines()
openapi_routes = set()
current_path = None
for line in spec_lines:
    path_match = re.match(r"^  (/[^:]+):\s*$", line)
    if path_match:
        current_path = path_match.group(1)
        continue
    method_match = re.match(r"^    (get|post|put|patch|delete):\s*$", line)
    if current_path and method_match:
        openapi_routes.add((method_match.group(1).upper(), current_path))


def matches(spec_path, route_path):
    left, right = spec_path.split("/"), route_path.split("/")
    return len(left) == len(right) and all(
        expected == actual or (expected.startswith("{") and actual.startswith("{"))
        for expected, actual in zip(left, right)
    )

missing = sorted(
    (method, path)
    for method, path in source_routes
    if not any(spec_method == method and matches(spec_path, path)
               for spec_method, spec_path in openapi_routes)
)
print(f"Source route-method pairs: {len(source_routes)}")
print(f"OpenAPI route-method pairs: {len(openapi_routes)}")
print(f"Missing route-method pairs: {len(missing)}")
for method, path in missing:
    print(f"{method} {path}")
if missing:
    sys.exit(1)
