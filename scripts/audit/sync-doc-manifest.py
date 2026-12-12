#!/usr/bin/env python3
"""Regenerate doc/MANIFEST.json and doc/SHA256SUMS.txt from the doc tree.

Both files are hand-maintained today and drift: entries go stale when a document is
edited and new evidence files are never added. This walks the tree instead, excluding the
two integrity files themselves (a file cannot hold its own hash).

Paths are stored relative to doc/, matching the existing convention.
"""
import hashlib
import json
import pathlib

DOC = pathlib.Path(__file__).resolve().parents[2] / "doc"
MANIFEST = DOC / "MANIFEST.json"
SUMS = DOC / "SHA256SUMS.txt"
SELF = {MANIFEST.name, SUMS.name}


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def main():
    entries = []
    for path in sorted(DOC.rglob("*")):
        if not path.is_file() or path.name in SELF:
            continue
        entries.append({"path": str(path.relative_to(DOC)), "sha256": digest(path)})

    MANIFEST.write_text(json.dumps(entries, indent=2) + "\n")
    SUMS.write_text("".join(f"{e['sha256']}  {e['path']}\n" for e in entries))
    print(f"registered {len(entries)} files under doc/")


if __name__ == "__main__":
    main()
