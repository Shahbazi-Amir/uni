# C03 — development shell
A data-driven RTL shell takes the validated {manifest,sources} from C02. Hash routes include courseId and lessonId; unknown/cross-course routes fall back to the current dashboard. Text is escaped, links are generated from IDs, and the renderer does not mutate data. The sidebar is right-aligned on desktop and stacked on narrow screens. No educational content, assessments, persistence or media are added by C03.

Development preview: engine/core/preview.html?course=<course-id> from a trusted local server exposing only approved public course files. Never expose private files or an unreviewed local tree. The preview loads the existing draft manifest; ML content is not migrated. Fonts use the existing family stack with local fallbacks, no external dependency.

Tests: node tests/shell.test.mjs (13); python tests/shell-browser.py (Playwright/Chromium, in-memory component test using actual shell module and preview CSS). A loopback HTTP navigation attempt was blocked by the test environment administrator; full preview fetch/bootstrap and browser reload over HTTP remain integration checks for T02. No changes to the stable ML HTML.
