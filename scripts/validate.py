#!/usr/bin/env python3
"""Initial structural checks; not an academic or licensing verification."""
import json
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
errors = []
for manifest in sorted((root / "courses").glob("*/course.json")):
    try:
        data = json.loads(manifest.read_text(encoding="utf-8"))
        if data["id"] != manifest.parent.name:
            errors.append(f"{manifest}: course id mismatch")
        if data["schemaVersion"] != 1 or not isinstance(data["lessons"], list):
            errors.append(f"{manifest}: invalid manifest")
        registry = json.loads((manifest.parent / data["sourceRegistry"]).read_text(encoding="utf-8"))
        if not isinstance(registry, list):
            raise ValueError("source registry must be an array")
        ids = set()
        for source in registry:
            sid = source["id"]
            if not sid or sid in ids:
                errors.append(f"{manifest}: missing/duplicate source id {sid}")
            ids.add(sid)
            if source["reviewStatus"] not in ("pending", "verified", "rejected"):
                errors.append(f"{sid}: invalid review status")
            if source["publicationStatus"] not in ("pending", "link_only", "approved", "prohibited"):
                errors.append(f"{sid}: invalid publication status")
            if source["publicationStatus"] == "approved" and not source.get("rightsEvidence"):
                errors.append(f"{sid}: missing rights evidence")
            if source["reviewStatus"] == "verified" and not all(source.get(k) for k in ("title", "institution", "url")):
                errors.append(f"{sid}: verified source metadata incomplete")
        print(f"{data['id']}: {len(data['lessons'])} lessons, {len(registry)} source records")
    except (OSError, ValueError, KeyError, TypeError) as exc:
        errors.append(f"{manifest}: {exc}")
try:
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=root).decode().split("\0")
    for path in tracked:
        if path == "index.html" or path.startswith(("ML_Package/", "local/")):
            errors.append(f"Local-only file tracked/staged: {path}")
except (OSError, subprocess.CalledProcessError):
    errors.append("Could not check git index")
if errors:
    print("\n".join(errors), file=sys.stderr)
    sys.exit(1)
print("Structural checks passed; this does not verify academic accuracy or publication rights.")
