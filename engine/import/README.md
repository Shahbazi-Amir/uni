# I01 — course import

From the repository root on the development branch (Node 18+, Python 3.9+):

- `node scripts/import-course.mjs /path/to/course-directory` inspects only; emits a structural report and does not write.
- Add `--stage` to copy a supplied draft to `local/course-imports/courses/<course-id>/` (ignored by Git). No overwrite of an existing destination, no modification of the original, no Git/network action. Review data before any publication.
- `python3 scripts/serve-uni.py <course-id> --staged` serves the staged course using the unchanged shared engine modules and same loopback restrictions; open the printed URL. Without --staged the existing tracked courses layout is used.

Required course.json, source registry below sources/, and questions/registry.json (empty arrays accepted as incomplete drafts). Validate using core loader and question bank; check timeline/solution references, safe relative file paths and symlinks, existence and rights status of registered PDF/audio assets. Only registered approved public-assets media plus the three metadata files are copied; other files stay in the original local location. Metadata bytes are preserved; drafts are not silently promoted or downgraded. Reports warn about empty data, missing verified slides and pending/unapproved sources; a structurally valid draft is not approval for publication or academic verification. Figure asset import and content/codec validation are not implemented here.

Tests: `node tests/course-import.test.mjs` (40 structural and real local HTTP assertions, two technical course IDs, no overwrite and no source mutation). Real ML manifest reports incomplete/empty data. No educational content added. Trusted local workspace only; concurrent adversarial file replacement is not supported. Full browser boot is T02.
