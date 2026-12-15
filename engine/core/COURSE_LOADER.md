# Course loader v1 — C02

`loadCourse(readJson, expectedId?)` reads course.json, validates the manifest before any further read, reads sourceRegistry, validates metadata and optional sourceIds arrays on lesson and syllabus objects, and returns {manifest,sources}. Rejects duplicate ids, unknown/duplicate links and invalid status, verified metadata or rights evidence. Errors name the failed stage. No mutation, writes or network calls by the loader itself.

The caller provides a reader rooted in a single course directory; it must enforce actual filesystem containment including symlinks, or equivalent fetch allowlisting. The loader rejects lexical path traversal before calling that reader. A rights-evidence string is only structural evidence, not verification of legality; never publish from this check alone. Empty existing ML registry loads as draft only; no academic or publication approval implied.

`node tests/course-loader.test.mjs` uses non-educational technical fixtures and the real draft manifest/registry. No content was added.
