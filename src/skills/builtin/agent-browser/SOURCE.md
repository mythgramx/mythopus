# Source

| | |
| --- | --- |
| Skill | `agent-browser` |
| Category | browser |
| Upstream | https://github.com/vercel-labs/agent-browser |
| Path | `skills/agent-browser/SKILL.md + skill-data/<name>/SKILL.md` |
| Commit | `e461e8e` |
| Licence | Apache-2.0 (Vercel) |
| Vendored | 2026-12-30 by Mythopus |

Adapted for Mythopus: the discovery stub is unchanged in substance, but the sections that told the
agent to call `agent-browser skills get <name>` now point at the bundled `references/*.md` files,
because a seeded skill must work without the CLI installed. The upstream `allowed-tools` and
`hidden` frontmatter keys were dropped (Claude Code directives that this app does not use).

This directory is a vendored copy of the upstream skill, kept in sync by hand. Mythopus seeds it
into `.mythopus/skills/agent-browser/` on first start. Edit the copy in your data directory, not this one:
a catalogue version bump only re-seeds skills that are missing, and never overwrites a skill you
have changed.
