#!/usr/bin/env python3
"""Inventory local ML files; optionally organize the sample-exam folder.
No file contents are uploaded, renamed individually, or deleted."""
import argparse
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "ML_Package"
REPORT = ROOT / "local" / "machine-learning-inventory.json"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--organize", action="store_true", help="Move the known sample folder into exams/samples, without overwriting.")
args = parser.parse_args()
if not PACKAGE.is_dir():
    sys.exit("ML_Package not found")
if args.organize:
    candidates = [PACKAGE / name for name in (
        "نمون سوالات یادگیری ماشین", "نمونه سوالات یادگیری ماشین",
        "نمونه سؤالات یادگیری ماشین", "نمون سؤالات یادگیری ماشین",
    )]
    found = [p for p in candidates if p.is_dir() and not p.is_symlink()]
    target = PACKAGE / "exams" / "samples"
    if len(found) > 1:
        sys.exit("Multiple matching folders; no files moved.")
    if found:
        if target.exists() or target.is_symlink():
            sys.exit("Destination exams/samples already exists; no files moved.")
        target.parent.mkdir(exist_ok=True)
        if target.parent.is_symlink():
            sys.exit("Destination parent is a symlink; no files moved.")
        found[0].rename(target)
        print(f"Moved {found[0].name} -> exams/samples")
    elif target.is_dir():
        print("Sample folder already organized.")
    else:
        print("No matching sample folder found; nothing moved.")
files = []
for p in sorted(PACKAGE.rglob("*")):
    if p.is_file() and not p.is_symlink() and p.name != ".DS_Store" and not any(part.startswith(".") for part in p.relative_to(PACKAGE).parts):
        files.append({"path": p.relative_to(PACKAGE).as_posix(), "bytes": p.stat().st_size})
existing = {f["path"] for f in files}
references = set()
errors = []
def collect(value):
    if isinstance(value, dict):
        for v in value.values():
            collect(v)
    elif isinstance(value, list):
        for v in value:
            collect(v)
    elif isinstance(value, str) and re.fullmatch(r"(?:slides|notes|notes2|personal|podcasts|books|exercises|exams|solutions|figures|sources)/[^\r\n]+\.(?:pdf|m4a|mp3|wav|png|jpg|jpeg|webp|svg|mp4)", value, re.I):
        references.add(value)
try:
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    match = re.search(r"\bconst\s+APP_DATA\s*=\s*", html)
    if not match:
        raise ValueError("APP_DATA not found")
    data, _ = json.JSONDecoder().raw_decode(html[match.end():])
    collect(data)
except (OSError, ValueError) as exc:
    errors.append(str(exc))
report = {
    "course": "machine-learning",
    "fileCount": len(files),
    "totalBytes": sum(f["bytes"] for f in files),
    "files": files,
    "declaredReferences": sorted(references),
    "missingDeclaredReferences": sorted(references - existing),
    "notes": errors,
}
REPORT.parent.mkdir(exist_ok=True)
REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"{len(files)} local files; {len(references)} declared references; {len(references-existing)} missing references.")
print("Report: local/machine-learning-inventory.json")
if errors:
    print("APP_DATA inventory incomplete:", *errors, sep="\n")
    sys.exit(1)
