# C04 — study state

A course-scoped storage adapter uses uni:study:v1:<courseId>, version 1 and entries indexed by lessonId. Notes are plain text; progress has not-started, in-progress and complete states. Reads and saves validate identity and shape; corrupt or unknown-version records are never overwritten silently. Removed lesson records are retained, excluded from current progress. Explicit Save is required; unsaved edits are not persisted. No study data is sent to Git or any server.

The preview uses browser localStorage if available, otherwise shows an error. On HTTP origins, storage is origin-scoped; future local server should use a stable origin. Legacy ML storage is untouched. Multiple simultaneous tabs and cross-version migration are not implemented here.

Tests: node tests/study-store.test.mjs (16), python tests/study-browser.py (Chromium DOM with injected in-memory storage, two course IDs with identical lesson ID), rerun C03 unit and browser tests. Native Node 22 Web Storage with --experimental-webstorage and --localstorage-file was also verified across two processes. Real browser-origin persistence and full HTTP preview remain T02 integration gates because network navigation is blocked in this test environment.

L02: the study form now checks the last-read lesson entry before a save; a stale form refuses to overwrite a changed entry and retains the unsaved text for copying. Different lesson edits are preserved by reading current state before writing. This is optimistic conflict detection, not a transactional multi-tab lock; close other tabs before backup/restore. Real HTTP persistence is covered by T02.
