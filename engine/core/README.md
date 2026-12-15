# Core manifest v1 — C01

`validateManifest(value, expectedId?)` returns `{ok, errors}` without mutating input. It checks shape, not file existence, academic accuracy or publication rights.
- Required: schemaVersion=1; id lower-case ASCII alphanumeric segments separated by hyphens; title.fa/en nonblank; status draft or verified (not a publication grant); syllabus array; languages fa and en once; lessons array of {id,title:{fa,en}} with unique ids; sourceRegistry safe relative .json path. Empty draft is accepted, not a release.
- Additional fields may be present; syllabus item semantics and source/link validation belong to C02. No filesystem/network access in the validator. Consumers must resolve within the course directory and check symlinks before opening.
- `node tests/manifest.test.mjs`: structural fixtures only and existing ML manifest. No educational content added.
