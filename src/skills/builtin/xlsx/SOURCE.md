# Source

| | |
| --- | --- |
| Skill | `xlsx` |
| Category | sheets |
| Upstream | https://github.com/anthropics/skills |
| Path | `skills/xlsx` |
| Commit | `719bc4d` |
| Licence | Apache-2.0 (per-skill LICENSE.txt in this folder) |
| Vendored | 2026-12-30 by Mythopus |

Trimmed for distribution: `scripts/office/schemas/**` (remote OOXML XSD dumps, ~950 KB) is
not vendored. The python helpers, validators and `LICENSE.txt` are complete.

This directory is a vendored copy of the upstream skill, kept in sync by hand. Mythopus seeds it
into `.mythopus/skills/xlsx/` on first start. Edit the copy in your data directory, not this one:
a catalogue version bump only re-seeds skills that are missing, and never overwrites a skill you
have changed.
