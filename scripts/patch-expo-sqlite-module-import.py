#!/usr/bin/env python3
"""Import ExpoSQLite's vendored C API through a dedicated Clang module."""
from pathlib import Path

source = Path(__file__).resolve().parents[1] / "node_modules/expo-sqlite/ios/SQLiteModule.swift"
if not source.exists():
    raise SystemExit(f"expo-sqlite source is missing: {source}")

text = source.read_text()
anchor = "import ExpoModulesCore\n"
addition = "@_implementationOnly import NKAExpoSQLiteC\n"
if text.count(addition) == 1 and "import NKAExpoSQLiteC\n" not in text.replace(addition, "", 1) and "@_implementationOnly \n" not in text:
    print("expo-sqlite C module import already present")
    raise SystemExit(0)
lines = text.splitlines(keepends=True)
lines = [
    line for line in lines
    if line.strip() not in {
        "import NKAExpoSQLiteC",
        "@_implementationOnly import NKAExpoSQLiteC",
        "@_implementationOnly",
    }
]
text = "".join(lines)
if addition in text:
    print("expo-sqlite C module import already present")
elif anchor not in text:
    raise SystemExit("could not find ExpoModulesCore import in SQLiteModule.swift")
else:
    source.write_text(text.replace(anchor, anchor + addition, 1))
    print("added implementation-only NKAExpoSQLiteC import for vendored SQLite declarations")
