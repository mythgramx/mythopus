# AGENTS.md — repository memory

Persistent context for any AI agent working in this repo. Read this before touching code.
It documents what exists, why it exists, and the rules that must not be broken.

---

## 1. TL;DR

Mythopus is an **autonomous, local, general-purpose coding agent**. It is not a chatbot:
the agent runs a ReAct loop on the user's own machine, calls real OS-level tools with absolute
paths, and streams every token, tool event and status change to a web UI in real time.

Two processes:

| Process | Port | Tech | Entry |
| --- | --- | --- | --- |
| Backend | `1000` (`PORT`) | Node + TypeScript (tsx, no build step) + Express 5 | `src/server/index.ts` |
| Web UI | `2000` (`WEB_PORT`) | React 19 + Vite 7 (proxies `/api` → `:1000`) | `webui/src/main.tsx` |

Data: `.mythopus/` next to the launch directory (SQLite + uploads + cache + logs).

A third mode turns the same agent into an ACP agent for editors: `npx --yes mythopus` (see §6.13).

The product is **Mythopus**. The GitHub project is `mythgramx/mythopus`; `webui/src/lib/links.ts` points
issue reports and documentation links at it. Some checkout folders, git history and the legacy identifiers
below still say `mythgram`. `.mythgram` data, `MYTHGRAM_*` env vars and `mythgram.*` browser keys are
accepted only for migration compatibility; a datadir from any earlier release is adopted on first start
(`src/datadir/index.ts`, `src/util/env.ts`, `webui/src/lib/legacyStorage.ts`, `src/acp/config.ts`).

### Non-negotiable rules

1. **Native tool calling only.** Tools are Zod schemas converted with `z.toJSONSchema` and sent in the
   request's `tools` array. Execution happens from `tool_calls` in the response. No XML, no Markdown,
   no JSON-in-text protocol, **not even as a fallback**.
2. **SQLite via `node:sqlite` only.** Never `better-sqlite3`. Never bundle another DB engine.
3. **OpenAI-compatible providers only** (built-in, custom, Ollama, LM Studio).
4. **No iteration cap on the ReAct loop.** Do not add one "for safety".
5. **Local execution, no sandbox.** Tools act on the user's real filesystem and shell.
6. **Absolute paths.** Every filesystem tool requires an absolute path (`requireAbsolute`).
7. **A browser refresh must never interrupt, duplicate or lose a running session.** The backend owns the
   run; the UI is only a viewer that replays and re-attaches.
8. **Context management is explicit and protected.** Two strategies: `compaction` (default) and `sliding`.
   Both run before a model call, never touch the system prompt or the latest user input, and must keep
   `eventsToConversation()` replay consistent. Do not add ad-hoc truncation elsewhere.
9. **UI**: black, Vercel-like, premium. **No gradients** except the small Working status orb and its
   text shine, the user-prompt truncation fade, and the composer abort button's pastel mesh pebble.
   No emoji-heavy or "AI slop" markup.
10. **Streaming**: real provider deltas pushed immediately (`stream: true`, SSE). Never simulate typing,
    never poll, never wait for a complete response before rendering.
11. **Ports are fixed**: backend `1000`, UI `2000`. The Vite proxy exists so cloud/preview hosts work
    where `localhost` is not reachable from the browser.
12. Works on macOS, Linux and Windows — no POSIX-only assumptions in JS, no native builds.

---

## 2. Commands

```bash
npm install                     # backend deps (Node >= 22.5 required for node:sqlite)
cd webui && npm install         # UI deps

npm run dev                     # backend, tsx watch (does not start the UI)
npm start                       # backend, no watch
cd webui && npm run dev         # UI dev server on :2000 with /api proxy

npm test                        # providers + activity + tool + modes + task modes + terminal + custom-agent + context + failover + retry + composio + mcp + acp + search + scrape + memory + knowledge + teams (incl. CEO + prompts) + schedules + daemon + voice + channels + profiles + storage + instructions + prompt context + kanban + permissions + datadir + system prompt + session suite  (732 tests)
npm run acp                     # ACP agent over stdio (same as `npx --yes mythopus`)

npm run daemon -- start         # supervisor + server detached (survives terminal close / crash / reboot)
npm run daemon -- status        # state, pids, health, restarts, boot service (--json)
npm run daemon -- install       # write + enable the boot service (systemd user / launchd / Task Scheduler)
npm run daemon -- logs          # server log (--supervisor, --lines N, --follow)
npm run typecheck               # tsc --noEmit for backend AND webui
npm run lint                    # oxlint src webui/src
npm run build                   # typecheck + vite build into webui/dist (backend serves it)

./start.sh                      # install-if-needed, start backend + UI detached, logs in .run/
./stop.sh                       # free ports 1000/2000 (lsof → ss → netstat → /proc → pkill)

./scripts/setup.sh              # Node check, backend + UI deps, git hooks
./scripts/dev.sh                # backend watch + Vite foreground (Ctrl+C stops both)
./scripts/check.sh              # lint + typecheck only
./scripts/test.sh <area>        # one test area (--list); no args = full suite
./scripts/run-full-test.sh      # lint + typecheck + tests + UI build
./scripts/clean.sh              # webui/dist, .run, root logs (--all: node_modules)
```

`start.sh` writes `.run/backend.pid`, `.run/webui.pid`, `.run/backend.log`, `.run/webui.log`.
Both processes are detached (`setsid`/`nohup`), so closing the terminal or the browser does not stop them.

Git hooks live in `.husky/` (installed by the `prepare` script on `npm install`, or `./scripts/setup.sh`):
`pre-commit` runs `npm run lint`, `pre-push` runs `npm run typecheck` (so the UI dependencies must be
installed).

Tests use the **real filesystem** in a temp dir; there are no mocks. Do not introduce mocks for tools —
if a test needs an external binary that may be missing, assert on the graceful failure path instead.

---

## 3. Runtime topology

```
browser ──HTTP/SSE/WS──► Vite :2000 ──proxy /api──► Express :1000 ──► agent ──► provider (HTTPS)
                              │                        │
                              └── static UI (prod)      ├── .mythopus/db/mythopus.sqlite (node:sqlite + writer thread)
                                                       ├── .mythopus/uploads/<sessionId>/…
                                                       └── user's filesystem + shell (absolute paths)
```

* In dev the UI is served by Vite; in prod (`npm run build`) the backend serves `webui/dist` with an
  SPA fallback for any non-`/api` GET.
* SSE and WebSocket both go through the Vite proxy (`ws: true`). Do not introduce a second origin.

### Environment variables

| Name | Default | Purpose |
| --- | --- | --- |
| `PORT` | `1000` | backend HTTP port |
| `WEB_PORT` | `2000` | Vite port (read by `webui/vite.config.ts`) |
| `API_TARGET` | `http://127.0.0.1:1000` | Vite proxy target |
| `MYTHOPUS_ROOT` | `process.cwd()` | root containing `.mythopus/` and the default workspace; legacy `MYTHGRAM_ROOT` is accepted |
| `MYTHOPUS_PROFILE` | — | internal: force a profile id for this process; normal launches read `.mythopus/active-profile` and the respawn clears this variable |
| `MYTHOPUS_PUBLIC_URL` | — | public base URL used for MCP OAuth redirects when no proxy headers are present |
| `MYTHOPUS_LOG_LEVEL` | `info` | `debug` \| `info` \| `warn` \| `error`; legacy `MYTHGRAM_LOG_LEVEL` is accepted |
| `MYTHOPUS_SELFHEAL_INTERVAL_MINUTES` | — | overrides `selfheal_interval_minutes`; `0` keeps the boot and manual scans only |
| `MYTHOPUS_DB_FILE` | — | internal: set by `src/db/index.ts` for the writer thread only; legacy `MYTHGRAM_DB_FILE` is accepted |
| `MYTHOPUS_GITHUB_API_URL` | `https://api.github.com` | GitHub API base for `github_repository_search` (tests point this at a local server) |
| `MYTHOPUS_FIRECRAWL_URL` | `https://api.firecrawl.dev/v2` | Firecrawl base for `fatch_web_urls` scraping (tests point this at a local server) |
| `MYTHOPUS_BING_URL` · `MYTHOPUS_BING_IMAGES_URL` | `https://www.bing.com/search` · `/images/search` | keyless fallback engines for `web_search` / `image_search` |
| `MYTHOPUS_DDG_HOME_URL` · `_HTML_URL` · `_LITE_URL` · `_IMAGES_URL` · `_IJS_URL` | DuckDuckGo hosts | override the keyless DuckDuckGo endpoints; tests point these at a local server |
| `BACKEND_PORT` / `WEB_PORT` | — | read by `start.sh` / `stop.sh` |

---

## 4. Repository map

```
.
├── AGENTS.md                  ← this file
├── README.md                  ← user-facing docs (features, setup, screenshots)
├── docs/channels.md           ← Telegram / WhatsApp / WeChat / Discord / Slack / webchat setup and limits
├── .agents/                   ← agent skills: ui-ux-pro-max, frontend-design; see .agents/README.md
├── skills-lock.json           ← pinned source + hash for installed agent skills
├── package.json               ← backend deps + scripts (type: module)
├── tsconfig.json              ← backend TS config (NodeNext, strict, erasableSyntaxOnly)
├── .oxlintrc.json             ← lint rules
├── start.sh / stop.sh         ← portable lifecycle scripts
├── bin/mythopus.js            ← `npx --yes mythopus`: tsx loader, console→stderr, ACP stdio entry
├── scripts/
│   └── generate-ui-prompt.ts  ← library + rules → src/agents/prompt/generative-ui.md (npm run gen:ui-prompt)
├── src/
│   ├── acp/
│   │   ├── main.ts            ← ACP process: root resolution, stores, runtime, ndJsonStream(stdin/stdout)
│   │   ├── app.ts             ← AgentApp handlers: initialize, session/new, session/prompt, session/cancel
│   │   ├── session.ts         ← AcpSession (AgentRunSession) → SessionUpdate notifications, 16 ms coalescing
│   │   ├── runtime.ts         ← provider/model/agent resolution shared with the app settings
│   │   ├── config.ts          ← `~/.mythopus/acp.json` read/write + root resolution order
│   │   ├── store.ts           ← app side: sync the config file, ACP overview, selected agent
│   │   ├── tools.ts           ← ACP_BLOCKED_TOOLS (app-only UI tools) + allow-list filter
│   │   └── acp.test.ts        ← handshake, prompt turn, real tool call, cancel, config, custom agent
│   ├── acpclient/
│   │   ├── types.ts           ← AcpAgentRecord/View, AcpRunSummary, AcpCallResult, session records
│   │   ├── presets.ts         ← 15-agent catalogue (Claude Code, Codex, Gemini CLI, OpenCode, …) with logos
│   │   ├── store.ts           ← SQLite acp_agents / acp_sessions / acp_runs CRUD + output files
│   │   ├── connection.ts      ← one child process: ndJsonStream, initialize, session/new|prompt|cancel,
│   │   │                        fs.readTextFile/writeTextFile + requestPermission handlers, stderr tail
│   │   ├── run.ts             ← AcpRun: RAM buffer, 16 ms delta coalescing, 2 s flush, snapshot
│   │   ├── manager.ts         ← acpAgentManager: connect/disconnect/remove, per-chat ACP sessions,
│   │   │                        call/interrupt/abort/reset, per-(chat, agent) turn lock, event replay
│   │   ├── fixtures/fake-acp-agent.mjs ← hand-written ndJSON agent used by the tests
│   │   └── acpclient.test.ts  ← real child process: connect, stream, permission, sessions, abort, removal
│   ├── agents/
│   │   ├── agent.ts           ← ReAct loop, tool execution, stream degradation, images
│   │   ├── taskModes.ts       ← TaskMode type, TASK_MODES, normalizeTaskMode(), loads task-modes.md
│   │   ├── taskModes.test.ts  ← the four modes, fallback, expanded Plan-first, Ask and Swarm contracts
│   │   ├── systemPrompt.test.ts ← the 16 sections, size budget, every tool named, placeholders, persona append
│   │   └── prompt/
│   │       ├── system-prompt.md   ← the foundation: 16 sections, loaded once per process, templated per turn
│   │       ├── compose.ts         ← renderSystemPrompt() placeholders + composeSystemPrompt(foundation + persona)
│   │       └── task-modes.md      ← expanded Default / Plan first / Ask / Swarm contracts, marker-delimited
│   ├── daemon/
│   │   ├── index.ts           ← entry for `npm run daemon` and the installed boot service
│   │   ├── cli.ts             ← start/stop/restart/status/logs/run/install/uninstall/doctor
│   │   ├── supervisor.ts      ← owns the server: spawn, health watchdog, backoff, crash-loop breaker, resume
│   │   ├── service.ts         ← systemd user unit / launchd plist / Windows scheduled task + wrapper
│   │   ├── command.ts         ← tsx loader resolution, `node --import <loader> <entry>` argument builder
│   │   ├── proc.ts            ← liveness, SIGTERM→SIGKILL, port listeners (lsof/ss/netstat/fuser//proc), sleep inhibitors
│   │   ├── state.ts           ← single-instance lock (pid + owner), atomic status.json, heartbeat
│   │   ├── logs.ts            ← size-capped RotatingLog + tail/follow for `daemon logs`
│   │   ├── paths.ts           ← `.mythopus/daemon/` layout
│   │   ├── types.ts           ← DaemonStatus, DaemonState, SupervisorOptions
│   │   └── daemon.test.ts     ← real child processes: restart, backoff, hang kill, lock, rotation, unit content
│   ├── activity/
│   │   ├── index.ts           ← task activity calendar: local-day session counts, Sunday-to-today range, 53-week graph payload
│   │   └── activity.test.ts   ← calendar range, zero fill, local-day grouping from real session rows
│   ├── datadir/index.ts       ← `.mythopus/` bootstrap, legacy `.mythgram/` migration, profile-scoped paths, default workspace
│   ├── profiles/
│   │   ├── index.ts           ← profile registry, active marker, logo assets, per-profile data dirs, CRUD
│   │   ├── identicon.ts       ← seeded identicon design + dependency-free PNG encoder (profile logos)
│   │   ├── identicon.test.ts  ← determinism, mirroring, minimum fill, PNG structure, seed validation
│   │   └── profiles.test.ts   ← default profile, generated/uploaded logo, activation marker, edit/delete rules
│   ├── lsp/
│   │   ├── client.ts          ← language server over stdio: Content-Length framing, id-correlated requests, doc sync
│   │   ├── servers.ts         ← built-in server table, `.mythopus/lsp/lsp.json` overrides, root detection, PATH lookup
│   │   ├── format.ts          ← LSP results → compact `path:line:character  source` text
│   │   └── index.ts           ← operation runner, per-(server, root) client cache, 10 min idle reaper
│   ├── db/
│   │   ├── index.ts           ← opens/spawns the writer, exposes query/exec helpers
│   │   ├── sqlite.ts          ← `node:sqlite` open + PRAGMAs + driver fallback
│   │   ├── schema.ts          ← SCHEMA_SQL (all tables/indexes)
│   │   └── repo.ts            ← typed data access: sessions, events, providers, models, settings, uploads
│   ├── providers/
│   │   ├── types.ts           ← ProviderDef, ProviderConfig, ChatMessage, ToolSpec, StreamChunk, ProviderError
│   │   ├── registry.ts        ← assembles built-ins + custom rows
│   │   ├── service.ts         ← resolveProvider (merges stored keys/headers), getModels cache
│   │   ├── client.ts          ← streaming OpenAI-compatible client (SSE + non-SSE fallback)
│   │   ├── metadata.ts        ← models.dev catalog merge, k/m parsing, vision/tools inference
│   │   └── <provider>.ts      ← 40 built-in provider definitions (one file each; openai, anthropic and
│   │                            gemini are the first-party labs, the rest are OpenAI-compatible gateways)
│   ├── search/
│   │   ├── settings.ts        ← search/scrape provider + key settings (stored keys, env fallback, masked view)
│   │   ├── util.ts            ← bounded fetch (size cap, 2 min timeout), entities, link/image helpers
│   │   ├── duckduckgo.ts      ← keyless HTML/lite search and image results
│   │   ├── tavily.ts · exa.ts · serpapi.ts   ← keyed providers (Exa has no image search)
│   │   ├── github.ts          ← GitHub repository search (optional token raises the rate limit)
│   │   └── util.test.ts       ← helpers + the network-error message
│   ├── scrape/
│   │   ├── extract.ts         ← HTML → Markdown/text/JSON, links, images, same-site crawl targets
│   │   ├── firecrawl.ts       ← hosted scrape/crawl transport
│   │   ├── types.ts           ← ScrapedPage, CrawlOptions
│   │   ├── index.ts           ← scraper selection + crawl queue
│   │   └── extract.test.ts    ← extraction and crawl tests over local HTML fixtures
│   ├── schedules/
│   │   ├── cron.ts            ← 5-field cron parser + Intl timezone math (DST-safe, no deps)
│   │   ├── next.ts            ← next-run computation for once/interval/daily/weekly/monthly/cron
│   │   ├── types.ts           ← trigger/webhook/schedule types, validation, descriptions, secrets
│   │   ├── webhook.ts         ← payload templating (`{{payload}}`, `{{field:…}}`) and prompt assembly
│   │   ├── store.ts           ← SQLite schedules + schedule_runs CRUD, run history, crash recovery
│   │   ├── manager.ts         ← tick loop, run lifecycle, stop, webhook dispatch, test event
│   │   └── schedules.test.ts  ← cron/timezone/next-run, store, tick, webhook auth/filter/idempotency
│   ├── permissions/
│   │   ├── types.ts           ← permission mode/request/decision records, PERMISSION_GATED_TOOLS
│   │   ├── store.ts           ← `.mythopus/permissions/permissions.json`: modes (built-ins + custom),
│   │   │                        the stored default, and the "approve for all sessions" grants
│   │   ├── gate.ts            ← PermissionGate: asks before a gated tool runs, holds the request,
│   │   │                        3-minute timeout, session/always grants, abort handling
│   │   └── permissions.test.ts ← seeding/CRUD, grants, target text, every decision, timeout, abort
│   ├── kanban/
│   │   ├── types.ts           ← board/column/card records, templates, priority/column kinds
│   │   ├── store.ts           ← board, column, card, checklist, label, comment and activity persistence
│   │   └── kanban.test.ts     ← templates, WIP limits, reorder, block/unblock, archive, activity log
│   ├── skills/
│   │   ├── index.ts           ← skills.json registry, built-in seeding/restore, create/copy/import/update/delete, repair
│   │   ├── builtins.ts        ← the 47-skill built-in catalogue (name, category, source, licence) + version
│   │   ├── builtin/<name>/    ← vendored skill bodies (SKILL.md, references, scripts) + SOURCE.md provenance
│   │   └── skills.test.ts     ← seeding, non-destructive re-seed, restore, prune, shadowing, topic coverage
│   ├── subagents/
│   │   ├── store.ts           ← `.mythopus/sub-agent/sub-agent.json` registry + system-prompt.md files
│   │   ├── tools.ts           ← allowed-tool filtering (forbidden tools never exposed)
│   │   ├── manager.ts         ← run lifecycle, background launch, output files, WS broadcast
│   │   ├── runtime.ts         ← isolated sub-agent loop shared with call_sub_agents
│   │   └── types.ts           ← SubAgentRecord, SubAgentRuntime, call results
│   ├── customagents/
│   │   ├── store.ts           ← `.mythopus/custom-agent/custom-agent.json` registry + system-prompt.md files
│   │   └── types.ts           ← CustomAgentRecord, CustomAgentView
│   ├── composio/
│   │   ├── client.ts          ← Composio v3.1 REST client (toolkits, tools, accounts, auth configs, execute)
│   │   ├── catalog.ts         ← OAuth-only catalog cache, account merge, findConnector, subAgentToolkitSlugs
│   │   ├── connect.ts         ← auth config + Connect Link + status polling, connect/disconnect
│   │   ├── store.ts           ← SQLite connector settings + per-connector state (legacy JSON migration)
│   │   ├── tools.ts           ← native ToolSpec registry for connected apps, per-toolkit filtering
│   │   ├── types.ts           ← ComposioToolkit, ConnectorView, ConnectorConfig, ComposioTool
│   │   ├── composio.test.ts   ← catalog/connect/tool-schema tests (real temp store, mock HTTP)
│   │   └── store-migration.test.ts ← legacy connectors.json → SQLite migration test
│   ├── generativeui/
│   │   └── index.ts           ← `generative_ui` setting + the generated prompt section appended to the system prompt
│   ├── mcp/
│   │   ├── client.ts          ← MCP client: initialize, tools/list, tools/call, notifications, result formatting
│   │   ├── rpc.ts             ← JSON-RPC 2.0 framing (Content-Length headers, SSE data frames, id matching)
│   │   ├── stdio.ts           ← local transport: spawn command, stdin/stdout pipes, stderr capture
│   │   ├── http.ts            ← remote transport: Streamable HTTP with automatic HTTP+SSE fallback
│   │   ├── oauth.ts           ← discovery, dynamic client registration, PKCE, token refresh
│   │   ├── config.ts          ← `mcpServers` JSON parsing/validation for local servers
│   │   ├── public-url.ts      ← public base URL for OAuth redirects behind the Vite/cloud proxy
│   │   ├── manager.ts         ← connection lifecycle, exposed `<server>__<tool>` specs, tool execution, events
│   │   ├── store.ts           ← SQLite `mcp_servers` / `mcp_tools` / `mcp_settings` + OAuth tokens
│   │   ├── types.ts           ← McpServerRecord, McpToolRecord, McpConnectState, transport contracts
│   │   └── mcp.test.ts        ← stdio + HTTP transport, tool naming, result formatting, OAuth PKCE tests
│   ├── context/
│   │   ├── index.ts           ← shared context policy: settings, threshold checks, manageContext()
│   │   ├── shared.ts          ← token estimate, conversation split, transcript formatting, summary message
│   │   ├── sliding/index.ts   ← sliding-window strategy (drop oldest whole turns)
│   │   ├── compact/index.ts   ← compaction strategy: summarize old context, replace it
│   │   ├── compact/agent.ts   ← summary agent prompt + streaming runner
│   │   ├── compact/manager.ts ← context run registry, live event buffer, snapshot/SSE/abort
│   │   ├── compact/run.ts     ← ContextRun (same RAM buffer + 2 s flush contract as sessions)
│   │   └── context.test.ts    ← split/sliding/compaction/replay unit tests
│   ├── retry/index.ts         ← streamWithRetry(): shared provider retry policy, failover hand-off, backoff, classification
│   ├── retry/retry.test.ts    ← schedule, classification, abort, partial discard, unlimited retries, candidate adaptation
│   ├── failover/index.ts      ← re-exports the failover plan/store/types
│   ├── failover/plan.ts       ← buildFailoverState(): combo or [active, ...fallbacks], quarantine filtering
│   ├── failover/store.ts      ← fallback chain, combos, default combo, provider cooldown (5 min) in the settings table
│   ├── failover/types.ts      ← FailoverEntry/Combo/FailoverState/ResilienceFailure
│   ├── failover/failover.test.ts ← normalize, round-trip, combo order, quarantine skip and cooldown expiry
│   ├── modes/
│   │   ├── types.ts           ← ModeRecord / ModeView (instructions + custom agent + pinned + materials)
│   │   ├── builtins.ts        ← 11 built-in modes (code, mobile-app, game-dev, design, slides, research,
│   │   │                        write, sheets, data-analysis, lead-generator, marketing) + catalogue version
│   │   ├── store.ts           ← modes.json CRUD, one pinned mode, built-in seeding, material availability
│   │   ├── icon.ts            ← mode icon spec (lucide:/svg:/img:), SVG safety, icon colour rules
│   │   ├── prompt.ts          ← modeContextText(): the instructions injected when a mode activates
│   │   └── modes.test.ts      ← CRUD, pinning, validation, seeding, material availability, activation, replay
│   ├── instructions/index.ts  ← custom-instructions registry (.mythopus/instructions/instructions.json) + CRUD
│   ├── promptcontext/index.ts ← `/` + `@` context selections → catalogue, file resolution, prompt text and event payload
│   ├── promptcontext/files.ts ← workspace text-file search for the `@` reference picker
│   ├── storage/
│   │   ├── zip.ts             ← dependency-free ZIP writer/reader (store method, CRC32)
│   │   ├── index.ts           ← storageOverview, clearStorage, createBackup, stageRestore, wipeData
│   │   └── storage.test.ts    ← categories, cleanup, backup round-trip, restore staging, wipe
│   ├── memory/index.ts        ← memory.json registry, built-in MEMORY/USER/SOUL/TEMP-MEMORY, first-request context
│   ├── memory/agent/          ← background memory agent: settings, prompt, ReAct runner, run buffer, per-chat idle timer
│   ├── knowledge/index.ts     ← knowledge.json registry, entry folders + KNOWLEDGE.md guides, upload/docs/curl/text
│   ├── teams/
│   │   ├── types.ts           ← team/agent/CEO/chat records, normalizers, delegationDirection, report helpers
│   │   ├── store.ts           ← SQLite teams/team_agents/team_chats/team_agent_chats/team_agent_events + ceo_*
│   │   ├── chat.ts            ← TeamAgentChat: per-agent conversation, buffer, flush, notifications
│   │   ├── manager.ts         ← teamChatManager: team + CEO chats, runs, delegation, report sweep, SSE
│   │   ├── prompt.ts          ← teamSection(): roster + event model + delegation protocol + role block
│   │   ├── prompt.test.ts     ← per-role prompt content (team awareness, roster ids, anti-polling rules)
│   │   └── ceo.test.ts        ← CEO store, roster scoping, delegation hierarchy, reminder tests
│   ├── todos/index.ts         ← per-session todo list store (.mythopus/todos/<sessionId>.json)
│   ├── artifacts/index.ts     ← artifacts.json registry, save/list/show/update/delete, media rejection
│   ├── slides/index.ts        ← slides.json registry, organize/manage slide projects, per-slide files
│   ├── designs/index.ts       ← designs.json registry, save HTML designs, update/delete
│   ├── selfheal/
│   │   ├── index.ts           ← selfHealManager: boot + periodic + manual scans, repairs, persisted report
│   │   ├── port.ts            ← the port the server actually listens on (for the report and the probe)
│   │   └── selfheal.test.ts   ← real temp datadir + SQLite: folders, registries, uploads, zombies, staging
│   ├── session/
│   │   ├── events.ts          ← AgentEvent union, StoredEvent, `materialize()` → message list
│   │   ├── replayCache.ts     ← exact per-stream replay window: rows a flush merged, kept verbatim
│   │   ├── retryState.ts      ← RetryTracker + readRetryState(): live wait and per-turn attempt history
│   │   ├── retryState.test.ts ← replay, success, retry message_end, turn reset and live remaining time
│   │   ├── session.ts         ← AgentSession: seq, RAM buffer, delta coalescing, queue, abort, snapshot
│   │   ├── manager.ts         ← lifecycle: create/start/abort/delete, snapshot, flush, crash recovery
│   │   ├── bus.ts             ← global EventEmitter feeding the sidebar WS
│   │   └── contextAttachment.test.ts ← `/` context: one event, replayed into the request, clean without context
│   ├── terminal/
│   │   └── index.ts           ← persistent PTY-backed shell sessions (script + external stty resize, idle reaper)
│   ├── tools/
│   │   ├── index.ts           ← ALL_TOOLS + toolSpecs() (Zod → JSON Schema)
│   │   ├── types.ts           ← defineTool/ok/fail, ToolContext, ToolResult
│   │   ├── shared.ts          ← text-extension allow-list + shared walk/read helpers
│   │   └── <name>/{tool.ts,tool.test.ts}   ← 69 tools (incl. search/scrape, list/connect application + MCP servers, memory/knowledge search, kanban)
│   ├── server/
│   │   ├── index.ts           ← Express bootstrap, middleware, static UI, WS, graceful shutdown
│   │   ├── lifecycle.ts       ← deferred shutdown + restart hand-off for profile switches
│   │   ├── terminal.ts        ← `/api/terminal` WebSocket bridge (input, resize, restart, output replay)
│   │   ├── sse.ts             ← per-session stream: SSE (replay ?after= / Last-Event-ID, heartbeat, `ready`,
│   │   │                        `reset`) plus the `?poll=1` JSON batch used when a proxy buffers SSE
│   │   ├── fsutil.ts          ← directory listing / path validation helpers
│   │   └── routes/{sessions,activity,providers,models,settings,fs,uploads,skills,artifacts,slides,designs,subagents,customAgents,connectors,mcp,memory,knowledge,teams,ceos,automations,automationHooks,channels,workspace,browser,profiles,instructions,promptContext,storage}.ts
│   │       activity.ts        ← `GET /api/activity`: 53-week local-day session counts for the Profile activity graph
│   │       profiles.ts        ← profile CRUD, activate/restart, logo serving
│   │       promptContext.ts   ← `/` palette catalogue + `@` workspace file search: instructions, skills, memory, sub-agents, knowledge, MCP, connectors, files
│   │       kanban.ts          ← board/column/card CRUD, comments, archive-done, `/api/ws` `kanban` events
│   │       storage.ts         ← storage overview, category cleanup, backup download, restore upload, delete-all
│   │       automations.ts     ← schedule CRUD, run/stop/enable/duplicate/rotate/test, runs, preview
│   │       voice.ts           ← voice status/settings, install/uninstall, server control, voices, preview, audio
│   │       automationHooks.ts ← public webhook endpoint, mounted before express.json (raw body for HMAC)
│   │       channels.ts       ← channel CRUD/connect/test, webchat widget + outbox, WhatsApp/WeChat webhooks
│   ├── channels/
│   │   ├── types.ts           ← InboundMessage, OutboundMessage/File, ChannelAdapter, WebhookAdapter
│   │   ├── catalog.ts         ← per-kind fields, secrets, transport and setup guide (single source for the UI)
│   │   ├── store.ts           ← channels, channel_conversations, channel_state, channel_outbox CRUD
│   │   ├── manager.ts         ← lifecycle, inbound routing, commands, per-conversation session, final delivery
│   │   ├── blocked.ts         ← tools hidden from channel chats (UI-only interactions)
│   │   ├── prompt.ts          ← CHANNEL_PROMPT_SECTION: final-answer-only contract for the model
│   │   ├── util.ts            ← bounded HTTP, downloads, chunking, MIME, safe names, sha1/hmac
│   │   ├── widget.ts          ← dependency-free webchat page (inline CSS/JS, localStorage conversation id)
│   │   ├── adapters/
│   │   │   ├── telegram.ts    ← long polling, getMe, getFile, sendMessage/Document/Audio/Photo
│   │   │   ├── discord.ts     ← REST channel polling, attachment download, multipart send
│   │   │   ├── slack.ts       ← auth.test, conversations.history polling, chat.postMessage, files v2
│   │   │   ├── whatsapp.ts    ← Cloud API webhook (HMAC), Graph media download, text/media send
│   │   │   ├── wechat.ts      ← Official Account webhook (signature, XML), media, customer-service send
│   │   │   └── webchat.ts     ← outbox-backed widget transport with local file copies
│   │   └── {store,delivery,adapters/adapters}.test.ts
│   ├── voice/
│   │   ├── index.ts           ← voiceManager: status/settings/voices, synthesize, download/delete, audio serving
│   │   ├── paths.ts           ← `<datadir>/voice/` layout + `MYTHOPUS_VOICE_*` overrides
│   │   ├── settings.ts        ← VoiceSettings in the settings table (enabled, autoSpeak, voice, delivery)
│   │   ├── installer.ts       ← python detection, venv (or `pip --target`) + piper-tts install, probe, uninstall
│   │   ├── server.ts          ← managed Piper HTTP server: spawn, health, port handover, log tail
│   │   ├── piper_server.py    ← the bundled server (PiperVoice + SynthesisConfig, stdlib only)
│   │   ├── catalog.ts         ← voices.json catalogue, streaming download with progress, delete
│   │   ├── speech.ts          ← markdown → speakable text, WAV synthesis, clip storage/pruning
│   │   └── speech.test.ts     ← speakable text, WAV duration, clip storage, path guards, pruning
│   ├── util/
│   │   ├── ids.ts             ← newId() (crypto, no modulo bias), 30-char session ids
│   │   ├── async.ts           ← sleep, Mutex, mapLimit, withTimeout
│   │   ├── fs.ts              ← requireAbsolute, ensureDir, humanBytes
│   │   ├── store.ts           ← shared JSON-store helpers (ids, safe names, path guards, atomic writes)
│   │   ├── localSearch.ts     ← term/phrase line search + `path:line: text` rendering for memory/knowledge
│   │   └── logger.ts          ← leveled logger
│   └── worker/writer.ts       ← worker_threads SQLite writer (batched transactions)
└── webui/
    ├── vite.config.ts         ← port 2000, `/api` proxy (ws: true), host:true, injects `__MYTHOPUS_VERSION__` from the root package.json
    ├── index.html
    ├── public/favicon.svg     ← app icon (logo on a black tile)
    └── src/
        ├── main.tsx           ← StrictMode + router
        ├── App.tsx            ← layout, icon rail, WS subscription, routes (/chat/*, /profile, /settings, /archive, /skills, /sub-agents, /custom-agents, /artifacts, /slides, /designs, /connectors, /side-by-side)
        ├── pages/Home.tsx     ← prompt box with agent/workspace/model pickers, Home-only brand + version badge → /chat/session=<id>
        ├── pages/Chat.tsx     ← session view: SessionStream, composer, abort, context dashboard, draft handoff, header menu, dialogs
        ├── pages/Settings.tsx ← settings page: Models / Preferences / Context / Retries / Failover / Modes / Memory / Search / Connectors / MCP / ACP / ACP agents / Voice / Data / About
        ├── pages/Profile.tsx  ← profile list, active profile hero, create/edit dialog, switch and delete
        ├── pages/Archive.tsx  ← archived chat list with Unarchive
        ├── pages/Memory.tsx   ← memory files: list/search, create/edit/delete, first-request toggle, settings banner
        ├── pages/Knowledge.tsx ← knowledge base: entries with files, add via upload/docs/curl/text, file preview
        ├── pages/MultiAgent.tsx ← team list + team editor (leader, Add team member, unlimited members)
        ├── pages/Automations.tsx ← lazy page: schedule/webhook cards, trigger + webhook editor, run history
        ├── pages/Kanban.tsx   ← lazy board page: columns, drag + Alt-arrow moves, filters, stats, quick add
        ├── pages/Skills.tsx   ← skill manager: create/edit/rename/delete/import/repair
        ├── pages/SubAgents.tsx ← sub-agent manager: create/edit/delete, tool allow-list, system-prompt upload
        ├── pages/CustomAgents.tsx ← custom-agent manager: create/edit/delete, tool selection, prompt upload, start chat
        ├── pages/Artifacts.tsx ← artifact manager: search, type filter, create/edit/delete, thumbnail cards + full preview popup
        ├── pages/Slides.tsx   ← slide project manager: preview, rename, delete, zip export (PNG/JPG/PPTX)
        ├── pages/Designs.tsx  ← design gallery: responsive preview, rename, delete, download
        ├── pages/Channels.tsx ← channel cards, add/configure dialog, kind catalogue, setup guide, widget/webhook links
        ├── pages/Connectors.tsx ← Composio connectors: API key, searchable OAuth grid, connect/disconnect, sub-agent toggles
        ├── pages/Mcp.tsx      ← MCP servers: resource strip, search/filter, cards, add dialog, detail (tools/settings/delete)
        ├── pages/SideBySide.tsx ← two independent Chat panes with left/right session pickers and swap
        ├── lib/generative-ui/
        │   ├── library.ts     ← OpenUI library: Intelligent UI primitives + MapView + CopyToClipboard (single source of truth)
        │   ├── map.tsx        ← keyless OpenStreetMap component (iframe, no API key)
        │   ├── theme.ts       ← Mythopus tokens → OpenUI Theme (light/dark), ThemeProvider wiring
        │   ├── prompt.ts      ← generatePrompt(library, options) — what the prompt generator writes
        │   ├── prompt-options.ts ← the rules the model is given (fence, size, tone, interaction)
        │   ├── segments.ts    ← splits assistant text into markdown / ```openui-lang programs (streaming-safe)
        │   └── segments.test.ts ← fence splitting, partial fences, CRLF, tilde fences
        ├── components/
        │   ├── ActivityGraph.tsx ← Profile 53-week green task activity grid, day readout, labels and legend
        │   ├── AppSelect.tsx  ← application dropdown (portal listbox, keyboard) used instead of native `<select>`
        │   ├── Messages.tsx   ← turn-grouped messages, Mythopus brand, Working indicator, inline tool rows, turn actions, search focus
        │   ├── RetryStatus.tsx ← live retry card, per-turn retry history and the composer status strip
        │   ├── ModesSettings.tsx ← Settings → Modes: create/edit/delete/pin a mode, choose its agent and icon
        │   ├── CustomThemeDialog.tsx ← create/edit/delete a custom theme: seven colour anchors, live preview, contrast errors
        │   ├── ModeIcon.tsx   ← renders one mode icon (lucide lazy chunk, sanitized SVG, uploaded image)
        │   ├── ModeIconPicker.tsx ← icon editor: searchable Lucide catalogue, SVG paste, upload, colour picker
        │   ├── SpeechCard.tsx ← generated-voice player: play/pause, seek, download, voice + clip metadata
        │   ├── VoiceSettings.tsx ← Settings → Voice: install, voices, catalogue download, delivery sliders, test
        │   ├── ContextDashboard.tsx ← context icon + mini dashboard: usage ring, tokens, model/provider/workspace, conversation counts
        │   ├── KanbanCard.tsx ← one board card: priority rail, labels, checklist/due/assignee/comments meta
        │   ├── KanbanCardDialog.tsx ← card inspector: description, checklist, activity, column/priority/labels/blocked
        │   ├── KanbanBoardDialog.tsx ← board settings: name, template, WIP enforcement, column editor
        │   ├── ChatActionsMenu.tsx ← header three-dot menu (details, export, download, side by side, search, print, new chat, link, report, clear, archive, fork, pin, rename, delete)
        │   ├── ChatDetailsDialog.tsx ← full session metadata, usage, message/tool counts, Copy JSON
        │   ├── ExportChatDialog.tsx ← Markdown / HTML export choice
        │   ├── ClearConversationDialog.tsx ← per-turn selection or clear-all confirmation
        │   ├── SearchDialog.tsx ← in-chat/all-chats search with message focus
        │   ├── GenerativeUi.tsx ← lazy boundary: the OpenUI renderer chunk loads on the first program
        │   ├── GenerativeUiProgram.tsx ← parser + Renderer, error surface, clipboard, `@ToAssistant` → composer
        │   ├── Markdown.tsx   ← memoized markdown blocks (GFM, tables, task lists, highlight.js)
        │   ├── PromptBox.tsx  ← composer: textarea, task-mode picker, mode blocks, `/` context palette, `@` file references, add-file/folder menu, workspace + model pickers, provider-logo chip, send/stop/add-to-queue, connect-apps band on Home only
        │   ├── PromptContext.tsx ← `/` palette (searchable groups) + `@` workspace file picker + attached-context chips; PromptContextTextarea for other prompt boxes
        │   ├── PromptContextMenu.tsx ← palette chrome: portal, viewport-aware placement above/below the composer, real file-icons-js glyphs, empty states, keyboard footer
        │   ├── promptContextUtils.tsx ← context-kind icons/hints, file-type glyphs, match highlighting, workspace label
        │   ├── InstructionsSettings.tsx ← Settings → Custom instructions: list, search, create/edit/delete
        │   ├── StorageSettings.tsx ← Settings → Storage (categories, cleanup, delete-all) and Settings → Backup (ZIP download/restore)
        │   ├── ChatSidePanel.tsx ← right rail + panel: Files, Browser, Attached files, Terminal, Artifacts, Slides, Design, Sub-agents
        │   ├── BrowserPanel.tsx ← browser-style URL preview: address bar, history, reload, proxied iframe, external tab
        │   ├── TerminalPanel.tsx ← xterm.js PTY terminal over `/api/terminal`, persistent per chat/workspace
        │   ├── ArtifactPreview.tsx ← type-aware artifact viewer; `thumbnail` cards, `full` panel/modal modes (markdown/docs/text/code/JSON/CSV/HTML/design/slides) with raw toggle
        │   ├── SlideViewer.tsx ← slide navigation + download dialog (PNG/JPG/PPTX zip)
        │   ├── DesignPreview.tsx ← fixed-viewport design iframe, desktop/tablet/mobile/custom preview
        │   ├── DesignCanvas.tsx ← pannable/zoomable design canvas for the chat side panel
        │   ├── FileBrowser.tsx ← workspace tree and highlighted file viewer, side by side
        │   ├── StopPebble.tsx ← animated pastel mesh pebble behind the composer stop button
        │   ├── QueuedPrompts.tsx ← pending prompt list above the chat composer with remove actions
        │   ├── ModelPicker.tsx ← wide Models & providers popup: choose models, search models/providers/config, API keys, provider + model configuration, custom providers/models, reasoning efforts, temperature
        │   ├── ProviderLogo.tsx ← provider favicon/initials logo and website link (shared by settings and composer)
        │   ├── VersionBadge.tsx ← app version pill from `__MYTHOPUS_VERSION__` (Home brand + Settings rail foot)
        │   ├── ConnectorLogo.tsx ← connector logo with website favicon + initials fallbacks
        │   ├── McpLogo.tsx    ← MCP server logo (favicon/initials, local servers use McpIcon)
        │   ├── McpIcon.tsx    ← official Model Context Protocol mark (inline SVG, currentColor)
        │   ├── GithubIcon.tsx ← GitHub mark for the Home repository link (raster-free, currentColor)
        │   ├── HomeFeatures.tsx ← the Home feature gallery: 30 static SVG plates in five groups (no motion)
        │   ├── ConnectorConnectCard.tsx ← pending/connected/failed connector card with OAuth Connect button
        │   ├── Sidebar.tsx    ← 52px icon rail that expands into a chat-history sidebar with per-chat menu
        │   ├── ProfileAvatar.tsx ← profile logo (generated or uploaded), app mark, initials fallback
        │   ├── ProfileMenu.tsx ← rail/footer profile button and popover (Go to profile, edit, switch, create, Settings, Report a bug, About)
        │   ├── ProfileDialog.tsx ← create/edit profile dialog: generated-logo grid (infinite scroll), upload fallback, switch-now
        │   ├── ChatMenu.tsx   ← 380px chat-details flyout: status/workspace/provider/model/times/tokens, copy, rename, pin, delete
        │   ├── WorkspacePicker.tsx ← folder browser with absolute paths, "use as default"
        │   ├── Logo.tsx       ← inline masked app mark used by the rail and sidebar
        │   ├── PageSkeleton.tsx ← lazy-page fallback skeleton (cards + page head)
        ├── lib/
        │   ├── confirm.tsx    ← `ConfirmHost` + `confirmAction()`: application confirm dialog, never `window.confirm`
        │   ├── api.ts         ← typed fetch wrapper for every endpoint
        │   ├── activity.ts    ← task activity intensity levels shared by the Profile graph
        │   ├── clipboard.ts   ← copy helper with a `document.execCommand` fallback
        │   ├── highlight.ts   ← extension/shebang → highlight.js language map for the file viewer
        │   ├── device.ts      ← coarse-pointer / mobile user-agent detection for input behavior
        │   ├── drafts.ts      ← localStorage-backed Home/chat prompt drafts, scoped per profile
        │   ├── limits.ts      ← `128k` / `1m` / `200000` token-limit parsing shared by Settings and the model picker
        │   ├── modeIcon.ts    ← mode icon spec parse/encode + SVG sanitizing + icon colour helpers
        │   ├── kanban.ts      ← due-date/priority labels, WIP state, filter matching, board label/assignee lists
        │   ├── reasoning.ts   ← built-in reasoning efforts, custom-effort validation/normalization, picker labels
        │   ├── legacyStorage.ts ← one-time mythgram.* → mythopus.* browser-key migration
        │   ├── theme.ts      ← 80-palette catalogue (7 built-in collections + custom), light/dark/system, per-side slots, useTheme()
        │   ├── theme.test.ts ← 80 built-in palettes, 8 collection records, CSS + pre-paint parity, WCAG contrast floor
        │   ├── customTheme.ts ← custom palette store: seven anchors → full token map, localStorage CRUD, change events
        │   ├── customTheme.test.ts ← token contract, contrast guard, hex validation, store CRUD
        │   ├── useProfileRestart.tsx ← activate, wait for health with the new profile, restart overlay
        │   ├── useResizable.ts ← pointer/touch/keyboard sidebar resize with persisted widths
        │   ├── exportChat.ts  ← Markdown/HTML/JSON builders, downloads and print
        │   ├── slidesExport.ts ← html2canvas slide capture + JSZip/pptxgenjs export
        │   ├── links.ts       ← repository URL + prefilled bug-report links (openBugReport)
        │   ├── sessionAssets.ts ← asset IDs created by this chat, parsed from tool output
        │   ├── subAgentBus.ts ← in-page request to open a sub-agent run in the side panel
        │   ├── stream.ts      ← SessionStream: snapshot + SSE, rAF batching, dedupe by seq
        │   ├── ws.ts          ← global WebSocket subscription with reconnect
        │   ├── markdown.ts    ← marked + GFM + DOMPurify + highlight.js renderer
        │   └── types.ts       ← shared view types (MessageView, ToolCallView, SessionMeta, SearchResult, ExportPayload, …)
        └── styles/
            ├── index.css      ← single entry point; ordered @imports preserve the original cascade
            ├── foundations/   ← variables.css (default tokens), themes.css (80 palettes), reset.css, layout.css
            ├── components/    ← controls, modals, popovers, panel chrome
            ├── features/      ← one file per screen/feature (sidebar, chat, messages, settings, permissions, …)
            ├── utilities/     ← motion keyframes, responsive rules, reduced-motion switch
            └── vendor/        ← highlight.js theme
```

`webui/dist/`, `node_modules/`, `.mythopus/`, `.run/`, `workspace/`, `*.traineddata` are gitignored.

---

## 5. Request flow (happy path)

1. `POST /api/sessions` → `manager.create()` writes a `sessions` row and publishes `session_created`.
2. UI navigates to `/chat/session=<id>` and `POST /api/sessions/<id>/messages {text, attachments}`.
3. `manager.start()`: if the session is already running the message is **queued**; otherwise it sets
   `running = true`, queues the message and launches `new Agent(session, opts).run()` **without awaiting** —
   the HTTP call returns immediately.
4. `Agent.run()`: `takeQueued()` → `pushUserMessage()` (emits `user_message`) → `react()`.
5. `react()` builds `[system, ...conversation]`, computes `toolSpecs({vision})`, and streams via
   `streamChat()`. Deltas go to `session.delta()` / `session.emit()`, which append to the per-session RAM
   buffer and broadcast to SSE subscribers immediately (no DB on the hot path).
6. Tool calls are accumulated, emitted as `tool_call`, executed (read-only tools concurrently), then
   `tool_result` is emitted and appended to the conversation as a `tool` message.
7. The loop repeats until the model answers with no tool calls; then `setStatus("idle")`.
8. A 2 s timer (plus finish/abort/shutdown) flushes the RAM buffer to SQLite in one transaction via the
   writer thread; `persisted_seq` advances.
9. UI: `SessionStream` gets the snapshot (`lastSeq`) plus live events, applies them once per
   `requestAnimationFrame`, dedupes by `seq`, and reconnects with `?after=<lastSeq>` / `Last-Event-ID`.

---

## 6. Backend in depth

### 6.1 Entry & server (`src/server/index.ts`)

* CORS middleware (allows `last-event-id`), JSON body limit `128mb` (uploads are multipart).
* `GET /api/health` → `{ok, app, sqlite, driver, datadir, profile, uptime}` — the SQLite version is logged
  at boot and `profile` is the id/name of the running profile.
* Routers mounted under `/api/{profiles,sessions,providers,models,settings,fs,uploads,skills,artifacts,slides,designs,workspace,…}`.
* A profile switch writes the active marker and calls `scheduleServerRestart()` (`lifecycle.ts`). The
  shutdown flushes every store and DB, then starts a detached replacement with the same root and no
  `MYTHOPUS_PROFILE` override; under the daemon (`MYTHOPUS_DAEMON=1`) it exits and lets the supervisor
  respawn it, so two servers never fight for the port.
* Serves `webui/dist` when present, with an SPA fallback for non-`/api` GETs.
* A single `upgrade` handler routes `/api/ws` to the global chat socket and `/api/terminal` to the
  PTY terminal socket. `/api/ws` sends the full `sessions` list on connect, then relays `globalBus`
  events (including `assets`). The origin check accepts same-origin, same-site and no-origin clients,
  and compares `Origin` with `X-Forwarded-Host` so the Vite/cloud proxy keeps working.
* Error middleware returns `{error}` with 500 (logs if headers were already sent).
* On boot: seeds `default_workspace` / `reasoning_effort`, marks sessions left `running` by a crash as
  `interrupted`, then flushes.

### 6.2 Datadir (`src/datadir/index.ts`)

```
<cwd>/.mythopus/
├── profiles.json        (profile registry: id, name, description, logo, timestamps)
├── active-profile       (id the next server start uses)
├── profile-assets/<id>/ (generated or uploaded logos, served by /api/profiles/:id/logo)
├── profiles/<id>/       (a non-default profile's complete datadir: db, uploads, memory, skills, …)
├── db/mythopus.sqlite (+ -wal, -shm)
├── uploads/<sessionId>/<files>
├── skills/skills.json   (skill registry: name, description, absolute SKILL.md path)
├── skills/<name>/       (SKILL.md + reference files)
├── artifacts/artifacts.json + artifacts/<artifact-id>/<file>
├── slides/slides.json + slides/<project-id>/<slide-id>.html
├── designs/designs.json + designs/<design-id>/<file>.html
├── memory/memory.json   (registry: filename, description, absolute path, sendWithFirstRequest, builtin)
├── memory/{MEMORY,USER,SOUL,TEMP-MEMORY}.md + any custom .md file
├── knowledge/knowledge.json   (registry: name, use-when, absolute paths, file list)
├── knowledge/<entry>/KNOWLEDGE.md + knowledge/<entry>/files/…
├── sub-agent/sub-agent.json   (registry: name, description, tools, systemPromptPath)
├── sub-agent/<name>/system-prompt.md
├── todos/<sessionId>.json   (the session's current todo list)
├── lsp/lsp.json             (language server overrides; built-in servers are used when absent)
├── sub-agent/output/<name>/<run-id>.md   (finished background runs)
├── custom-agent/custom-agent.json   (registry: name, description, tools, systemPromptPath)
├── custom-agent/<name>/system-prompt.md
├── cache/               (model metadata, tesseract data, composio-toolkits.json)
├── voice/env/ + env.json   (managed Python environment with piper-tts, only when installed)
├── voice/voices/<id>.onnx + .onnx.json   (downloaded Piper voices)
├── voice/audio/speech_*.wav   (generated clips served to the chat player, pruned)
├── voice/piper_server.py + server.json + piper.log   (the managed server, its pid/port, its log)
├── channels/<kind>/<channelId>/<conversation>/…   (outbound files delivered to a channel)
└── logs/
```

Everything below `profiles/<id>/` is the same tree for a non-default profile: `datadir.path`, `db`,
`uploads`, `memory`, `skills`, `artifacts`, `slides`, `designs`, `voice`, `channels`, `cache` and `logs`
all resolve inside that folder. The base-level entries above belong to the default profile. The registry,
the active marker and the logo assets stay at the base level because the picker reads them before a
profile is chosen.

Created on boot with `mkdirSync(recursive)`. `MYTHOPUS_ROOT` overrides `<cwd>` (used by `start.sh` when
launched from elsewhere). The default agent workspace is the same root. On first start, a datadir left by an
earlier release is adopted: the most recently used hidden sibling that holds this app's stores
(`db/*.sqlite` plus `memory/memory.json` and `skills/skills.json`) is renamed to `.mythopus/`, and its
`db/*.sqlite` becomes `db/mythopus.sqlite`. The previous folder name is not hard-coded, so the next rename
works the same way. When `.mythopus/` already exists it wins and nothing is adopted.

### 6.3 Database (`src/db/`)

Driver: `node:sqlite` (`DatabaseSync`) with a runtime fallback to the `sqlite3` package if that API is
unavailable. **Never** `better-sqlite3`.

PRAGMAs applied to every connection (`src/db/sqlite.ts`):

```sql
journal_mode=WAL
synchronous=NORMAL
temp_store=MEMORY
cache_size=-131072      -- 128 MB
mmap_size=536870912     -- 512 MB
busy_timeout=10000
wal_autocheckpoint=4000
foreign_keys=ON
```

Tables (`src/db/schema.ts`, all `WITHOUT ROWID`):

| Table | PK | Notes |
| --- | --- | --- |
| `sessions` | `id` | title, workspace, status, provider_id, model_id, custom_agent, `combo_id`, `task_mode`, `mode_id`, `schedule_id`, `channel_id`, `ceo_id`, timestamps, `last_seq`, `persisted_seq`, token counters, `context_window`, `archived`, `error` |
| `events` | `(session_id, seq)` | append-only log: `type`, `data` (JSON), `ts`. Rows ≈ chunks, not tokens |
| `providers` | `id` | name, base_url, api_key, kind, models_url, headers (JSON), is_custom, enabled, reasoning_enabled, reasoning_effort |
| `models` | `(provider_id, model_id)` | cached metadata + manual overrides (`context_window`, `max_output`, prices, `vision`, `reasoning`, `tools`, `source`) |
| `settings` | `key` | see §9 |
| `connector_settings` | `id` (always `1`) | Composio API key, user id, global sub-agent switch, updated_at |
| `connectors` | `slug` | per-connector `allow_sub_agents`, `enabled`, connected account id, status, connected_at, alias |
| `channels` | `id` | kind, name, config JSON, workspace, agent, provider/model, enabled, status, status_message, timestamps |
| `channel_conversations` | `(channel_id, conversation_id)` | session_id, workspace, `last_delivered_seq` |
| `channel_state` | `(channel_id, key)` | adapter cursors (Telegram offset, Slack/Discord cursors) |
| `channel_outbox` | `(channel_id, seq)` | webchat delivery queue: text + files JSON |
| `uploads` | `id` | session_id, absolute path, name, size, mime |

**Write path — do not change casually:**

* `AgentSession` keeps `pending: StoredEvent[]` plus `pendingText` / `pendingReasoning` / `pendingProgress`
  maps. Consecutive deltas of one stream are **coalesced into a single row per flush**.
* A flush runs every **2 s**, when `pending.length > 512`, on turn end, on abort/failure, and on graceful
  shutdown. One transaction writes all rows, then the flushed part of RAM is cleared.
* Writes happen in a dedicated `worker_threads` writer (`src/worker/writer.ts`) so the event loop never
  blocks; statements are prepared once and reused; the worker only accepts
  `INSERT/UPDATE/DELETE/CREATE/PRAGMA/ALTER`.
* The RAM tail is cleared only after the write commits, and a snapshot merges persisted rows with the
  tail through `withPendingTail()` (rows the read already returned are skipped). Clearing `pending`
  before the write made snapshots miss the in-flight rows while `lastSeq` pointed past them.
* `persisted_seq` = what is on disk, `last_seq` = what exists in RAM.
* Target: 1M+ tokens/s aggregate ingest, p99 event-loop lag < 50 ms, bounded memory.

**Reads:** a snapshot is persisted rows (≤ `persisted_seq`) plus the RAM tail, turned into a message list
by `materialize()` in `src/session/events.ts`.

### 6.4 Sessions (`src/session/`)

* **ID**: exactly 30 chars from `[a-z0-9]`, `crypto.randomBytes` with rejection sampling (no modulo bias) —
  `newId()` in `src/util/ids.ts`.
* **Events**: monotonic per-session `seq` starting at 1 (types in §9).
* **Statuses**: `idle`, `running`, `waiting`, `error`, `interrupted`, `aborted`.
* **Task mode and mode**: `sessions.task_mode` is `default` | `plan` | `ask`; `sessions.mode_id` points at
  a user-created mode. Activating a mode also sets `custom_agent` to the mode's agent, and clearing it
  releases that agent only when it still matches. `resolveOptions()` self-heals a deleted mode id.
* **Ownership**: an `AgentSession` is independent of any HTTP connection. Many can run concurrently;
  creating a chat never pauses another.
* **One instance per id**: `getOrLoad()` memoizes the in-flight load promise, so a snapshot/SSE request
  and `POST /messages` arriving together share one `AgentSession`. Without it each caller built its own
  instance: the run emitted on one, the SSE stream subscribed to the other (no live updates until a
  refresh) and both wrote the same `seq` range, overwriting rows.
* **Abort** (`POST /api/sessions/:id/abort`): cancels that session's `AbortController` (in-flight LLM
  request and running tools), kills session-owned shells, flushes deltas. Only that session is affected.
* **Continue** (`POST /api/sessions/:id/continue`): after `aborted`, `interrupted` or `error`, resumes the
  latest turn without appending a user message. `repairConversationForContinue()` fills any unanswered tool
  calls with explicit aborted results, then the normal ReAct loop continues from the stored conversation.
  A `continued` event clears the UI's `Stopped` marker. The button is gated by `continue_enabled`
  (Settings → Preferences, default on).
* **Queue**: messages sent while `running` are queued and executed as the next turn of the same run, so
  steering does not interrupt generation. The queue is exposed through `queuedMessages` in the snapshot
  and a live `queue` event; the chat composer shows an **Add to queue** action and a removable list of
  pending prompts. `abort`/errors clear the queue so nothing can be left stranded after a run ends.
* **Snapshot + replay**: `GET /api/sessions/:id` → `{session, messages, lastSeq}`;
  `GET /api/sessions/:id/events?after=<seq>` streams `id: <seq>` + JSON rows. If `after` is older than
  `persisted_seq`, the server emits `event: reset` and closes; the client re-snapshots. Subscription is
  registered **before** reading so no event can slip through the gap.
* **Two transports, one route** (`src/server/sse.ts`). Without `?poll=1` the route streams SSE; with
  `?poll=1` it answers one JSON batch `{events, lastSeq, persistedSeq, reset, status}` for everything
  after `after`. The JSON form exists because some proxies (Google Cloud Shell's preview, buffering
  nginx, TLS gateways) accept an event stream, forward no byte and release everything on refresh — the
  exact bug where output only appeared after a reload. A buffering proxy cannot break a small
  `no-store` JSON request, so the client keeps streaming at 700 ms (running) / 2.5 s (idle).
* **The SSE response is shaped so a proxy forwards it immediately**: `X-Accel-Buffering: no`,
  `Content-Encoding: identity`, `Cache-Control: no-cache, no-transform`, an immediate 2 KB comment prime,
  `retry: 1000`, a named `event: ready` frame and a 10 s `event: ping` heartbeat. `GET /api/health`
  reports `streaming: {mode, heartbeatMs, primeBytes, clients, polls}` so the UI can prove which
  transport is in use.
* **Replay is exact, not approximate** (`src/session/replayCache.ts`). A flush coalesces consecutive
  deltas into one database row, so replaying rows from SQLite for a cursor *inside* that group either
  duplicates text or forces a `reset` (a re-snapshot loses the live feel). Every flush therefore calls
  `rememberFlushedRows(streamId, rows)` and the stream serves the tail from that window when the cursor
  falls inside it, falling back to the database (and to `reset`) only when the cursor is older than the
  window. The window keeps the newest 4000 rows per stream, drops streams idle for 30 minutes, caps
  itself at 200 streams, and is cleared when a chat is deleted. Every flush site does this: sessions,
  sub-agent runs, context runs, memory runs, team chats and ACP runs.
* **Global bus** (`src/session/bus.ts`): `sessions`, `session_status`, `title`, `session_created`,
  `session_deleted`, `schedule`, `schedule_run` → `/api/ws`. Automations use the last two to refresh
  the Automations page without polling.

### 6.5 Agent (`src/agents/agent.ts`)

```
while (true) {                 // no iteration cap — by design
  const next = session.takeQueued();
  if (!next) break;
  session.pushUserMessage(next.text, next.attachments, injected, next.meta, modeContext);
  await this.react();          // inner loop: model → tools → model …
}
```

* `react()`: sets `status=running`, builds the system prompt through `composeSystemPrompt()`
  (`src/agents/prompt/compose.ts`: the foundation, then `# Active specialist role` + the persona when one is
  set), appends the active task-mode section, builds tool specs, streams, and loops while the model
  returns `tool_calls`. Ask mode passes `tools: []` and `executeCalls()` refuses calls. A user-created
  mode injects its block once per activation (§6.25).
* **The foundation is shared, never replaced.** `src/agents/prompt/system-prompt.md` is 16 numbered
  sections (98.3k chars of the 100k the test enforces, ~25k tokens; the assembled request with the
  generative-UI reference is ~145k chars, ~36k tokens) covering foundation, workflow, planning, tools,
  skills, sub-agents,
  memory, knowledge, artifacts, slides, design, coding, writing, error handling, instructions and output
  format. `renderSystemPrompt()` substitutes `${workspaceRoot}`, `${memoryDir}`, `${knowledgeDir}`,
  `${platform}` and `${date}`, and swaps the `<!-- memory:start -->…<!-- memory:end -->` block for one line
  when memory is off. A custom agent, a mode's agent, a team seat and a sub-agent each ship a **persona**
  that assumes the foundation owns the tool, path, memory and output rules, so the persona is appended
  after it (`# Active specialist role`) rather than replacing it. `src/agents/systemPrompt.test.ts` guards
  the section list, the size budget (< 100k chars — it is nearly full, so a further addition needs a
  trim elsewhere or an explicit, measured budget raise), every `ALL_TOOLS` name being referenced, the
  placeholders, the memory block and the persona append. Its `## Editing files with apply_patch`
  subsection is the upstream Codex-style patch grammar (envelope, add/delete/update, `*** Move to:`,
  `@@` hunks, `HunkLine`, `*** End of File`) — the tool implements all of it; keep the two in step.
  Change the prompt there, not in a copy.
* **Provider retries**: every call goes through `streamWithRetry()` (§6.23), which wraps the
  compatibility stream. A failed request is retried on the shared schedule; a `retry_notice` chunk
  replaces a partially streamed assistant message before the next attempt.
* **Stream degradation** (why it works with many providers): on HTTP 400 it retries up to 4 times,
  dropping whatever the provider rejected — `tools` when the error mentions tool/function,
  `stream_options`, `reasoning_effort`, `max_tokens`/`max_completion_tokens`, and `temperature`/`top_p`
  (OpenAI reasoning models and Claude 4.7+ only accept the default). Image-related 400s are **not**
  handled yet (§12).
* **Tool execution** (`executeCalls`): read-only tools run concurrently (`Promise.all`), mutating tools
  run in order. `ToolContext` provides `workspace`, `sessionId`, `signal`, `model`, `onProgress`
  (shell stdout/stderr), `onImages` (vision), `registerChild` (kill on abort).
* `tool_result` is emitted **before** the result is appended, so the UI shows output immediately.
* Images from `read_image` are appended as a **separate `user` message** with an `image_url` content part
  after the `tool` message (tool messages stay plain text).
* `usage` events are emitted per model call; `session.addUsage` accumulates prompt/completion tokens.

### 6.6 Tools (`src/tools/`)

69 tools; each folder holds `tool.ts` + `tool.test.ts`. Schemas are written in **Zod 4**, converted with `z.toJSONSchema(schema, {io:"input", target:"draft-7"})`.

| Tool | Read-only | Notes |
| --- | --- | --- |
| `file_write` | no | create/overwrite, creates parent dirs |
| `file_read` | yes | text with line ranges, size guarded |
| `file_list` | yes | flat listing with metadata |
| `read_directory` | yes | tree view, skips heavy dirs |
| `grep` | yes | regex over files |
| `astgrep` | yes | `@ast-grep/napi` structural search/replace |
| `lsp` | yes | language-server code intelligence (`src/lsp/`): definition, references, hover, document/workspace symbols, implementation, call hierarchy |
| `glob` | yes | `fast-glob` patterns |
| `str_replace` | no | exact old→new with uniqueness check |
| `apply_patch` | no | unified-diff style multi-hunk patching |
| `read_image` | yes | vision attachment (file or URL, ≤8 MB); gated on `model.vision !== false` |
| `scan_qr_code` | yes | `jimp` + `jsqr` |
| `fetch_text_from_image` | yes | Tesseract OCR → text (works with text-only models) |
| `generate_speech` | no | reads text aloud with the local Piper voice, writes a WAV to an absolute `output_directory`, emits a `speech` event (hidden unless Piper is installed) |
| `web_search` | yes | web search via DuckDuckGo / Tavily / Exa / SerpAPI (provider from settings) |
| `image_search` | yes | image results via Tavily / SerpAPI / DuckDuckGo (Exa falls back to DuckDuckGo) |
| `github_repository_search` | yes | GitHub repository search; token optional |
| `fatch_web_urls` | yes | fetch/crawl pages as markdown/text/json with links and images (built-in or Firecrawl) |
| `create_skill` | no | copies a completed skill directory into `.mythopus/skills/<name>` and registers it |
| `list_skills` | yes | returns skill name, description and absolute SKILL.md path |
| `shall_tool` | no | shell exec with live stdout/stderr, session-scoped process kill |
| `save_artifacts` | no | copies an absolute file into `.mythopus/artifacts/<id>/`; rejects media |
| `list_artifacts` | yes | artifact ids, titles, types, descriptions and absolute paths |
| `show_artifact_to_user` | no | presents a stored artifact as an `ArtifactPresentationCard` after the turn's final text; Open focuses the Artifacts side panel |
| `organize_slides` | no | groups absolute HTML files into a named slide project |
| `manage_slides` | no | delete/replace/reorder slides, rename or delete a project |
| `present_slides` | no | registers presented projects; chat shows an **Open** card, not an inline slide |
| `present_design` | no | copies and presents an HTML design with responsive previews |
| `embed_url` | no | embeds an http(s) URL (public or localhost) in the chat's Browser panel and shows an Open card |
| `memory_search` | yes | line search across every memory file (`src/util/localSearch.ts`); hidden when memory is off |
| `knowledge_search` | yes | line search across every entry's guide and files |
| `read_todos` | yes | returns the session's current todos (id, content, status, priority) |
| `todo_write` | no | replaces the session's complete todo list; the transcript renders it as a todo card, not a tool row |
| `submit_plan` | no | sends an implementation plan for approve/edit/cancel review; waits 3 minutes |
| `create_sub_agent` | no | validates the name, writes `.mythopus/sub-agent/<name>/system-prompt.md` and registers it |
| `list_sub_agents` | yes | names, descriptions and allowed tools so the main agent can pick a sub-agent |
| `call_sub_agents` | no | runs one or many isolated sub-agents in parallel, foreground (final text as tool result) or background (output file) |
| `list_available_mcp_servers` | yes | MCP servers with kind, status, URL/command and enabled tool names |
| `connect_local_mcp_server` | no | registers a stdio MCP server from a pasted `mcpServers` entry and connects it |
| `connect_remote_mcp` | no | registers a remote MCP server (OAuth or none) and waits for the sign-in card |
| `list_available_acp_agents` | yes | external ACP agents with id, status, command and version |
| `connect_acp_agents` | no | saves an ACP agent launch command (command + args + env + cwd) and connects it |
| `call_connected_acp_agents` | no | runs one or many connected ACP agents, foreground (final text) or background (output file) |
| `start_new_acp_agent_session` | no | drops the stored ACP session for this chat so the next call starts fresh |
| `Interrupt_acp_agent` | no | cancels the running turn of an ACP agent and sends the new instruction |
| `delete_acp_agents` | no | stops an ACP agent process and deletes its stored sessions and runs |
| `schedule_create` | no | creates an active normal schedule for the user (one-time, interval, daily, weekly, monthly or cron) in the session workspace |
| `schedule_list` | yes | schedules filtered by active/paused/all, with cadence and next/last run |
| `schedule_get` | yes | one schedule: full prompt, cadence, next/last run, run count and recent runs |
| `schedule_update` | no | replaces only the task prompt; timing is never re-normalized |
| `schedule_control` | no | pauses (`off`) or resumes (`on`) a schedule without deleting it |
| `schedule_run_now` | no | starts a run immediately and returns; the run continues as a normal chat |
| `schedule_delete` | no | deletes a schedule and stops future runs (started chats are kept) |
| `kanban_list_boards` | yes | every board with card/in-progress/done/blocked counts and the open URL |
| `kanban_get_board` | yes | columns with their cards, WIP usage and stats; `include_done: false` hides done columns |
| `kanban_create_board` | no | creates a board from a template (`software`, `content`, `personal`, `blank`) or explicit columns |
| `kanban_update_board` | no | renames a board, edits columns (add/rename/kind/WIP/reorder) and toggles WIP enforcement |
| `kanban_create_card` | no | creates a card in a named column with priority, labels, checklist, assignee, due date, estimate |
| `kanban_update_card` | no | moves a card (column name + 1-based position) and/or edits any field |
| `kanban_comment_card` | no | appends a comment to a card's activity log |
| `kanban_delete_card` | no | deletes a card permanently (archiving is the reversible path) |

`lsp` is the only tool with its own subsystem (`src/lsp/`): `servers.ts` maps an extension to a built-in
server (TypeScript, Python, Go, Rust, C/C++, Java, C#, Ruby, PHP, Kotlin, Swift, Lua, Zig, Bash, JSON,
YAML) and merges `.mythopus/lsp/lsp.json` over it, `client.ts` speaks the base protocol over stdio,
`format.ts` turns results into `path:line:character  source` lines, and `index.ts` caches one client per
(server, project root), reaps it after 10 idle minutes and kills it on process exit. Positions are
1-based in the tool and 0-based on the wire; the document is opened once and then kept in sync with
full-text `didChange`. A missing binary fails with the install command, and a server without the
required capability fails with `does not support <operation>`.

Contract (`src/tools/types.ts`):

```ts
defineTool({
  name, description, schema,     // Zod schema → JSON Schema at request time
  readOnly?: boolean,            // may run concurrently
  async execute(args, ctx) { return ok("…") | fail("…") | { output, images } }
})
```

**Adding a tool:** create `src/tools/<name>/tool.ts` (Zod + `defineTool`), add `tool.test.ts` (real temp
files, no mocks), export it in `ALL_TOOLS` (`src/tools/index.ts`), and prefer
graceful `fail()` messages over throwing — the model reads them as observations. All paths go through
`requireAbsolute`; never trust relative input.

### 6.7 Providers (`src/providers/`)

* 40 built-in definitions, one file each: `id`, `name`, `baseUrl`, `requiresKey`, optional `headers`,
  `modelsUrl`, `extraBody`, `fallbackModels`, `metaKey`, `maxCompletionTokens`. Plus custom provider rows in SQLite.
* **The three first-party labs talk through their official OpenAI-compatible endpoints**, so no second
  transport exists anywhere: `openai` (`https://api.openai.com/v1`, models.dev `openai`),
  `anthropic` (`https://api.anthropic.com/v1`, Anthropic's OpenAI SDK layer — chat completions plus
  `GET /v1/models`; models.dev `anthropic`) and `gemini`
  (`https://generativelanguage.googleapis.com/v1beta/openai`, models.dev `google`). The key is a bearer
  token for all three, model discovery is the same `/models` call, and streaming, tools, images and usage
  arrive in the normal chunk shapes. Two per-provider differences are handled in code, not in the prompt:
  `buildRequestBody()` sends `max_completion_tokens` for `maxCompletionTokens` providers (and for any row
  whose base URL host is `api.openai.com`, because OpenAI's reasoning models reject `max_tokens`), and the
  compatibility stream drops `temperature` on a 400 that names it, because newer OpenAI and Claude models
  only accept the default. Anthropic ignores `reasoning_effort`; Gemini maps it to its thinking level.
  Add a provider the same way: one file, registered in `registry.ts`, with the models.dev key as `metaKey`
  so context/output limits, prices and vision come from the catalog.
* **Model discovery is `GET <base>/models` for every provider**; `normalizeModelList()` accepts the OpenAI
  list shape, Gemini's `models/` id prefix (stripped) and Anthropic's `max_input_tokens` / `max_tokens` /
  `capabilities.image_input` fields alongside OpenRouter-style limits and pricing.
* `kind`: `openai` (default), `ollama`, `custom`. Local entries: Ollama (`:11434/v1`), LM Studio (`:1234/v1`).
* `client.ts` — `undici` keep-alive agent, `stream: true`, incremental SSE parsing; tolerates `content`
  as string or array, reasoning under `reasoning` / `reasoning_content` / `thinking`, non-SSE JSON
  replies, and maps HTTP failures to `ProviderError` (`status`, `body`).
* `service.ts` — `resolveProvider(id)` merges stored key/headers; `getModels(id)` returns cached metadata,
  refreshing from `/models` when stale and falling back to `fallbackModels`.
* `metadata.ts` — merges the models.dev catalog (context window, prices, modalities), parses manual
  `k` / `m` overrides (`128k` → 128000, `1m` → 1000000), infers `vision`/`tools`.
* Custom providers: name + base URL + optional key, custom headers (arbitrary key-value pairs sent on every
  request), optional reasoning support (`reasoning_enabled` + `reasoning_effort`, where `default` inherits
  the global setting), and manual models added with a required context window, output limit and vision flag.
  Manual models survive "fetch models"; the UI's button calls `POST /api/providers/:id/models/refresh`.
* **Model metadata is required.** A model is usable only when `contextWindow`, `maxOutput` and `vision`
  are all non-null. Models fetched from a provider without them are shown with a `metadata` badge; the
  inline editor fills them in and marks the row `source = "override"`. Manual rows are `source = "manual"`.
  Both survive `replaceModels()` (refresh), which only deletes `auto` / `catalog` / `fallback` rows.
  Selecting or sending with an incomplete model is rejected with an actionable error instead of failing
  mid-request.

**Adding a provider:** copy an existing file, fill the definition, import + register it in `registry.ts`.
Models, metadata, settings UI and streaming all derive from the definition.

### 6.8 Skills (`src/skills/`)

* Store: `.mythopus/skills/` with `skills.json` at its root. Each registry row is
  `{name, description, path, builtin?}` where `path` is the absolute SKILL.md path; the file also records
  `builtinCatalogVersion`, the catalogue version last seeded into that store.
* Boot calls `ensureSkillsStore()`; every list/read call also ensures the folder and registry exist. A missing or
  corrupt `skills.json` is backed up (`skills.json.bak-<ts>`) and recreated with `builtinCatalogVersion: 0`, so a
  wiped store is re-seeded. `reconcileUnlocked()` scans `.mythopus/skills/<name>/SKILL.md`, drops entries whose
  files vanished, and adds directories that are missing from the registry (adopted folders that belong to the
  catalogue are flagged `builtin`).

**Built-in catalogue — 47 skills ship with the app** (`src/skills/builtins.ts`, bodies under
`src/skills/builtin/<name>/`). They cover agent capability (planning, TDD, debugging, code review,
verification, parallel and sub-agent dispatch, worktrees, brainstorming, MCP), design and interface
(frontend, Apple motion, animation craft, canvas art, themes, brand), websites and web testing, 2D and 3D
games (Phaser, three.js, Godot 2D/3D, game feel, game UI), mobile (native feel, Swift, Expo animation),
documents/slides/sheets/data (docx, pdf, pptx, xlsx, docs, CSV and exploratory analysis), media generation
(algorithmic art, GIFs, image direction), writing (articles, marketing copy, comms), skill authoring, and
browser automation (`agent-browser`, `playwright-cli` — the two the product advertises).

* **Every vendored skill is complete**: `SKILL.md` plus the `references/`, `scripts/`, `templates/` and
  `assets/` the upstream authors shipped, and a `SOURCE.md` recording the upstream repository, path, commit,
  licence and anything trimmed for distribution (the OOXML XSD dumps in docx/pptx/xlsx and the 5 MB font
  bundle in canvas-design). Sources are all permissive: Apache-2.0 (anthropics/skills,
  gamedev-skills/awesome-gamedev-agent-skills, microsoft/playwright-cli, vercel-labs/agent-browser) and MIT
  (obra/superpowers, emilkowalski/skills, mattpocock/skills, Leonxlnx/taste-skill, K-Dense-AI). Only
  `csv-operations` is written for this repo.
* **Seeding** (`seedBuiltinsUnlocked()`) runs from `ensureSkillsStore()`, `listSkills()` and the status read,
  and is guarded by `BUILTIN_SKILLS_CATALOG_VERSION` vs the version in `skills.json`. A mismatch copies the
  missing skills, prunes built-ins that left the catalogue (folder included) and rewrites the registry. It
  **never overwrites** a skill directory that already exists, never touches a user-created skill that owns a
  built-in name, and never resurrects a deleted built-in — that needs `restoreBuiltinSkills()`
  (`POST /api/skills/builtin/restore`, the Skills page's *Restore built-ins* action).
* **Bump `BUILTIN_SKILLS_CATALOG_VERSION` whenever the catalogue or a vendored body changes**, or the app
  keeps the copy already in a user's data directory. A description stored by an older parser (the YAML
  block-scalar markers `>`/`|`) is refreshed from the file during seeding.
* The vendored tree is excluded from `tsc` and `oxlint` (`src/skills/builtin` is data, not app code) and from
  the agent's `.agents/` skills — do not wire the two together.
* `create_skill` copies a completed source directory (skipping symlinks) into `.mythopus/skills/<name>`, verifies
  `SKILL.md`, and registers it. `list_skills` returns name, description and the absolute SKILL.md path so the agent
  can `file_read` it. The UI uses the same store for create/edit/rename/delete/import/repair.
* Manual creation and editing write `SKILL.md` exactly as entered. The name and description are application
  metadata stored only in `skills.json`; they are never injected into `SKILL.md`.
* Paths are validated: names must match `^[a-z0-9]+(?:-[a-z0-9]+)*$`, source paths must be absolute, and deletes
  are limited to skill directories inside the store. External registry rows are read-only; importing them copies
  the directory into the store.

### 6.9 Sub-agents (`src/subagents/`)

* Store: `.mythopus/sub-agent/sub-agent.json` plus `sub-agent/<name>/system-prompt.md`. Rows are
  `{name, description, tools, systemPromptPath, builtin?, createdAt, updatedAt}`; the system prompt is always
  read from the file so edits on disk win. Names follow `^[a-z0-9]+(?:[-_][a-z0-9]+)*$` (≤70 chars).
* **13 built-in sub-agents** (`src/subagents/builtins.ts`): `coder`, `writer`, `web-researcher`,
  `file-explorer`, `debugger`, `ui-designer`, `slide-builder`, `task-planner`, `general-purpose`,
  `seo-auditor`, `lead-finder`, `spreadsheet-builder`, `data-analyst`. They are ordinary records
  (`builtin: true`): editable, renamable and deletable. **Every built-in gets every tool a sub-agent may
  use** (`tools: "all"` → `assignableToolNames()`, ~30 tools; the blocked list in `src/subagents/tools.ts`
  still applies, so no built-in can create, list or call sub-agents, present to the UI, or touch the team
  tools). A specialist is defined by its prompt, not by a restricted list. Seeding is **versioned**:
  `BUILTIN_SUB_AGENT_CATALOG_VERSION` is compared with `builtinCatalogVersion` in the registry on every boot —
  a mismatch prunes built-ins that left the catalogue (folder included), refreshes the prompt of every
  built-in the user has not edited (`refreshBuiltinPromptsUnlocked`), restores the full tool set on the
  stored built-ins (`alignBuiltinToolsUnlocked`) and seeds the new ones — while never touching a
  user-created agent, not even its tool list or prompt, and not even when it shares a built-in's name. Once
  the versions match, a deleted built-in stays deleted and a tool set the user trimmed stays trimmed.
  `restoreBuiltinSubAgents()` (`POST /api/subagents/builtin/restore`) prunes stale built-ins, refreshes
  untouched prompts, aligns tools and recreates the missing ones.
  - **Every prompt is a working manual** (2.9k–4.4k chars, five fixed sections): the role line with the
    standard the result is held to, `## The work` (5–8 numbered steps), `## Tools` (the tools that do each
    job), `## Skills to read first` (real built-in skills, read with `list_skills` + `file_read`),
    `## Gates` (what must be true before the sub-agent answers) and `## Deliver` (the exact shape of the
    answer). The shared `DELIVERY` contract is appended to all thirteen: deliver the finished result as the
    final message, no plan narration, never ask the user, decide and state the assumption, absolute paths,
    say what was verified and what was not — because the parent agent only ever reads that text.
  - **A prompt is refreshed only while the record is untouched** (`updatedAt === createdAt`; the store's own
    catalogue writes never move `updatedAt`, every user edit does), and `builtinRevision` records the
    catalogue version a record was written from, so the rewrite happens once per version. A built-in whose
    prompt the user edited is theirs forever, even after a later bump.
  - **Bump the version whenever a prompt or the catalogue changes**, or the app keeps the copy already in a
    user's data directory. `builtins.test.ts` enforces the size floor, the five sections, at least five
    method steps, at least three assignable tools named and at least two skill slugs that exist in
    `src/skills/builtins.ts`, no placeholder text, a description that fits the picker, and the refresh rules
    (untouched prompt replaced, edited prompt kept).
* `tools` is the UI-selected allow-list; `src/subagents/tools.ts` intersects it with the global registry and
  always removes `create_sub_agent`, `call_sub_agents`, `list_sub_agents`, `show_artifact_to_user`,
  `present_design`, `present_slides`, `embed_url`, `read_todos`, `todo_write`, `submit_plan`.
  `read_image` is only exposed when the active model has vision. The research tools (`web_search`,
  `image_search`, `github_repository_search`, `fatch_web_urls`) are assignable, so
  `defaultSubAgentTools()` includes them; a sub-agent created earlier keeps its stored allow-list until
  they are ticked on the Sub-agents page.
* A run gets its own `AgentSession`-style event log (`sub_agent_runs` + `sub_agent_events` tables) so it uses
  the same RAM buffer, 2 s flush, SSE replay and snapshot path as a chat. Runs are independent; many can stream
  at once without blocking the main loop.
* `call_sub_agents` starts every requested run, then awaits all foreground runs in parallel. Only the final
  assistant text of each run becomes the tool result — reasoning, tool calls and intermediate context stay
  inside the sub-agent. `send_my_context` injects a clipped summary of the main conversation.
* Background runs (`wait_for_output: false`) return immediately with `run_id` and the output path. When the run
  finishes, the final text is written to `.mythopus/sub-agent/output/<name>/<run-id>.md`; the main agent is told
  to read that file later.
* `subAgentManager` broadcasts `subagent_run` on `/api/ws` (create/finish) so the chat rail refreshes.
  `call_sub_agents` also emits a `subagent_run` session event (`toolCallId` → `runId`) so the tool row can offer
  **Open** while the sub-agent is still streaming.

### 6.10 Custom agents (`src/customagents/`)

* Store: `.mythopus/custom-agent/custom-agent.json` plus `custom-agent/<name>/system-prompt.md`. Rows are
  `{name, description, tools, systemPromptPath, createdAt, updatedAt}`; the prompt is read from disk on every
  turn. Names follow `^[a-z0-9]+(?:[-_][a-z0-9]+)*$` (≤70 chars).
* **Built-in agents** (`src/customagents/builtins.ts`) ship with the app: `coding-agent`, `game-dev`,
  `mobile-dev`, `designer`, `slides`, `writer`, `sheets`, `docs`, `research-agent`, `lead-generator`,
  `marketing-agent`, `seo-agent`, `social-media-agent`, `mail-agent`, `data-analysis-agent`, `media-agent`.
  They are ordinary
  records (`builtin: true`), so the user can edit, rename or delete them like any other agent; the flag only
  drives the badge and the restore action. **Every built-in gets the full tool set** (`tools: "all"` in the
  definition, resolved to `defaultCustomAgentTools()` — 66 tools — at seed time): a specialist is defined by
  its prompt, not by a restricted list, so it can never be blocked from a tool it turns out to need. The
  prompt stays a persona on top of the base system prompt — the tool, path and output rules are not repeated
  there.
  Seeding is **versioned**: `BUILTIN_CUSTOM_AGENT_CATALOG_VERSION` is compared with `builtinCatalogVersion`
  in the registry on every boot. A mismatch prunes built-ins that left the catalogue, restores the full tool
  set on the stored built-ins (`alignBuiltinToolsUnlocked`) and seeds the new ones — while never touching a
  user-created agent, not even its tool list. Once the versions match, a deleted built-in stays deleted and
  a tool set the user trimmed stays trimmed. Bump the version whenever the catalogue changes.
  `restoreBuiltinCustomAgents()` (`POST /api/custom-agents/builtin/restore`) recreates only what is missing
  and never touches an agent the user already owns under that name.
* A custom agent is a **main agent**, not a sub-agent. Starting a chat with one stores its name in
  `sessions.custom_agent`; `manager.resolveOptions()` loads the prompt and tool allow-list, and `Agent.react()`
  uses them for that session. Everything else (SSE, 2 s flush, queue, abort, refresh replay) is the normal
  session path. Multiple custom-agent sessions run independently.
* Custom agents may use any tool, including `create_sub_agent` / `call_sub_agents` / `list_sub_agents`,
  `show_artifact_to_user`, `present_design` and `present_slides`. `read_image` is still gated on model vision.
* Home shows an agent picker when at least one custom agent exists. The Custom agents page also has a chat
  button per card. The chat header shows the active custom agent as a badge.
* Fork, export and import preserve `customAgent`; import drops the reference when the agent no longer exists.

### 6.11 Context management (`src/context/`)

* Shared policy for the main agent and sub-agents. Settings: `context_method` (`off` | `sliding` |
  `compaction`, default `compaction`), `context_compact_threshold` (default 90), `context_sliding_threshold`
  (default 99), `context_sliding_remove_percent` (default 30), `context_subagents` (default true).
* `manageContext()` runs before **every** model call in `Agent.react()` and `runSubAgent()`. It estimates
  the prompt + tools + conversation tokens; below the threshold it is a no-op.
* **Compaction** (threshold 90%): sends the removable old transcript to a separate summary agent using the
  same provider, model, reasoning effort and temperature as the main agent. The summary agent streams its
  reasoning separately and returns only the final summary. The conversation becomes
  `[summary, latest user prompt, protected tail]`; the latest prompt is re-inserted from
  `keptLatestUserIndex` and is never part of the transcript sent to the summary agent. The summary
  agent has **no output-token budget**. If the summary does not reduce the estimated tokens, the
  context is left unchanged and compaction falls back to sliding.
* **Sliding** (threshold 99%): drops the oldest whole turns until roughly `slidingRemovePercent` of the
  estimated context is gone. It never drops the system prompt or the latest user input.
* **Protected tail**: the system prompt, the latest user prompt, and the newest assistant/tool block are
  never sent to the summary agent or removed by sliding. In a single long agent turn (one user prompt plus
  many tool iterations) the older tool iterations are removable; the newest assistant/tool block stays.
* When compaction has nothing removable it falls back to sliding, then continues the paused agent loop.
  Both strategies emit `context`, `context_compacted` / `context_sliding` events; replay in
  `eventsToConversation()` applies the same splice (`removeStart` + `removedCount`) and re-inserts
  the kept latest prompt when `keptLatestUserIndex` is set.
* Summary runs are persisted as `context_runs` + `context_run_events` and exposed through
  `/api/context/runs*`. The chat header's context button opens `ContextRunsDialog`, which streams the
  summary agent's reasoning and final output live and can abort a run.
* Each model call emits `context_usage` (estimated tokens for the request, window, active method,
  threshold, before/after sizes, action and last pass) after management and before the provider stream
  starts. `AgentSession.contextTokens` is persisted in `sessions.context_tokens`; `contextBeforeTokens`,
  `contextBusy`, `contextAction` and `contextLast` are reconstructed from the event log on load, so a
  reload keeps the trigger size and the last compaction/slide. `ContextLast` also stores the window in
  effect, so the dashboard's last-pass percentages stay correct after a model switch. `usage.promptTokens`
  is the latest request, not a high-water mark; completion and total stay cumulative for the session.
* The dashboard must never substitute the provider's last prompt for the current estimate: that number
  can be stale and is what made an 80% popup disagree with a 90% compaction. The ring uses the request
  estimate (the same value `manageContext()` checks); the provider prompt is shown separately. `context`
  (compacting), `context_compacted` and `context_sliding` events update the dashboard live, including a
  threshold marker and the last `before → after` pass.
* Settings → **Context** selects the method and thresholds; the default is compaction.

### 6.12 Composio connectors (`src/composio/`)

* Store: SQLite tables `connector_settings` (one row, `id = 1`) and `connectors` (`slug` PK). There is no
  `.mythopus/connectors/` directory. The API key is stored locally and only sent to Composio. A legacy
  `connectors/connectors.json` from an older install is migrated into SQLite on boot and the directory is
  removed; if the tables already contain data the JSON is ignored. `saveConnectorsStore()` resets every
  connection when the key or user id changes, because connected accounts belong to one Composio identity.
* `client.ts` is the only network layer: `GET /toolkits` (all pages), `GET /tools`, `GET /connected_accounts`
  (filtered by `user_ids`), `GET/POST /auth_configs`, `POST /connected_accounts/link`, `DELETE /connected_accounts/:id`,
  and `POST /tools/execute/:slug`. `COMPOSIO_API_URL` overrides the default `https://backend.composio.dev/api/v3.1`
  (used by tests). `isOAuthToolkit()` keeps every toolkit whose `auth_schemes` or
  `composio_managed_auth_schemes` contains `oauth` — `OAUTH1`, `OAUTH2`, `DCR_OAUTH`, `CIMD_OAUTH` and
  `S2S_OAUTH2`. Do not use a prefix match: `DCR_OAUTH` and `S2S_OAUTH2` do not start with `oauth` and a prefix
  filter drops hundreds of valid connectors.
* `catalog.ts` caches the full OAuth catalog in `.mythopus/cache/composio-toolkits.json` for 6 hours and follows
  every cursor — there is no connector limit. It merges live connected accounts and stored state into
  `ConnectorView[]`, sorted connected-first. `findConnector()` resolves a slug or display name.
* `connect.ts` creates/reuses the toolkit's OAuth auth config, creates the Connect Link, and polls the account
  until `ACTIVE` (3-minute tool timeout). Managed apps use `use_composio_managed_auth`; custom apps use
  `use_custom_auth` with the scheme from `pickOAuthScheme()` and the credentials supplied by the user. DCR
  (`DCR_OAUTH`/`CIMD_OAUTH`) needs no credentials; `S2S_OAUTH2` collects its connection fields on Composio's
  hosted page. `fetchToolkitAuthInfo()` reads `auth_config_details.fields.auth_config_creation` to build the
  form, and `AuthCredentialsRequiredError` carries those fields to the route (409) and the chat card
  (`needs_auth`). `checkConnectorStatus()` registers the toolkit's native tools as soon as the account is active;
  `disconnectConnector()` deletes the account and unregisters its tools.
* `tools.ts` keeps a process-wide registry of Composio tool specs (`ToolSpec` with `inputParametersToSchema`).
  Tool names must match `^[A-Za-z0-9_-]{1,64}$` or they are skipped. `refreshConnectedToolkits()` runs at boot and
  after connect/disconnect; `composioToolSpecs()` and `composioToolNames()` can be limited to a set of toolkit slugs.
* Two native tools are registered in `ALL_TOOLS`:
  `list_available_application_connectors` (no args) and `connect_applications_connectors({connector_name})`.
  The connect tool emits `connector_connect` events (`pending`, `connected`, `failed`, `timeout`, `needs_auth`) and
  waits for the user's OAuth flow. Both tools are in `SUB_AGENT_BLOCKED_TOOLS` — sub-agents can use shared
  connector tools but can never list or connect apps themselves.
* Sub-agent sharing is two gates: `connector_settings.sub_agent_access` (global) and each connector's
  `connectors.allow_sub_agents`. `subAgentToolkitSlugs()` returns only connected, enabled connectors that pass both.
  `runSubAgent()` adds those tool names to its allowed set and passes the toolkit set to `toolSpecs()`.
* The main agent recomputes `toolSpecs()` on every ReAct iteration, so a connector connected mid-turn is available
  on the next model call without restarting the session.

### 6.13 MCP servers (`src/mcp/`)

* Model Context Protocol servers add tools to the agent, next to Composio connectors. Storage is SQLite
  (`mcp_servers`, `mcp_tools`, `mcp_oauth`, `mcp_settings`), not JSON files.
* **Local** servers (`kind = local`) store `command`, `args`, `env`, `cwd` and the original `config_json`.
  `parseLocalConfig()` accepts a full `{"mcpServers": {"name": {...}}}` document (first entry wins), a bare
  `{command, args}` object, or a JSON string, and validates absolute `cwd` paths.
* **Remote** servers (`kind = remote`) store `url` and `auth_type` (`oauth` | `no_auth`). The HTTP transport
  speaks Streamable HTTP and falls back to the legacy HTTP+SSE handshake (`endpoint` event → POST endpoint)
  when the server answers with `text/event-stream`. Both send `Accept: application/json, text/event-stream`.
* **OAuth** (`oauth.ts`): RFC 8414/9728 discovery (`/.well-known/oauth-protected-resource`,
  `/.well-known/oauth-authorization-server`, `/.well-known/openid-configuration`), RFC 7591 dynamic client
  registration, PKCE S256, and refresh tokens. The redirect URI is `<publicBaseUrl>/api/mcp/oauth/callback`.
  `public-url.ts` derives it from `X-Forwarded-Proto/Host`, then `Host` (`requestBaseUrl`), but agent tools run
  outside any request — so a server middleware calls `rememberPublicBaseUrl()` on every request and
  `publicBaseUrl()` uses that learned origin (a non-loopback origin wins over a later loopback health check).
  `MYTHOPUS_PUBLIC_URL` overrides everything. Tokens are stored per server and refreshed before expiry.
* **Exposed names** are `<slug>__<tool>` where the slug is the lowercased server name with non-alphanumerics
  collapsed to `_`; the whole name is clipped to 64 chars because providers reject longer function names.
  `manager.ts` keeps the mapping so a model call resolves back to `(serverId, toolName)`.
* **Tool specs** are built from the MCP `inputSchema` (JSON Schema → `ToolSpec.parameters`, passed through
  untouched). Descriptions are prefixed with the server name so the model knows the origin.
* **Results** (`formatToolResult`) concatenate `content[]` text, keep images as image parts for vision models,
  append `structuredContent` as JSON, and report `isError` so the tool row shows a failure.
* **Connection lifecycle**: `connect()` → initialize → `tools/list` → persist tools and server info, then emit
  `mcp_connect` events through the session. `refreshTools()` re-lists without reconnecting.
  `manager.shutdown()` closes every transport on graceful exit; `refreshMcpConnections()` reconnects enabled
  servers at boot (failures are recorded in `status`/`status_message`, never fatal).
* **Three native tools** are registered in `ALL_TOOLS`: `list_available_mcp_servers` (no args),
  `connect_local_mcp_server({mcp_server_name, mcp_config})`, `connect_remote_mcp({mcp_server_name, mcp_url,
  auth_type, description?})`. All three are in `SUB_AGENT_BLOCKED_TOOLS`; sub-agents can use connected server
  tools but never list or connect servers themselves.
* **Sub-agent sharing** is two gates: `mcp_settings.sub_agent_access` (global) and each server's
  `allow_sub_agents`. `subAgentMcpServerIds()` returns only connected, enabled servers that pass both;
  `runSubAgent()` adds their tool names to its allowed set and passes `mcpServers` to `toolSpecs()`.
* **Per-tool enablement**: `mcp_tools.enabled` hides individual tools from the model. `enabled=false`
  on a server hides all of them. The agent recomputes `toolSpecs()` every ReAct iteration, so a server
  connected mid-turn is usable on the next model call.
* **Events**: `mcp_connect` (`toolCallId`, `server{id,name,kind,logo,url}`, `url`, `status`, `message?`) is
  emitted by `connect_remote_mcp` while it waits for the browser sign-in and rendered as an `McpConnectCard`
  at assistant-turn level (never inside the collapsed tool timeline). `materialize()` rebuilds the same card
  from the event log, so a refresh keeps it. Asset stores and connections broadcast `"mcp"` on `/api/ws`.

---

### 6.13 ACP agent (`src/acp/`)

Mythopus is also an ACP (Agent Client Protocol) agent, so Zed, JetBrains IDEs and any other ACP client can
drive the same ReAct loop, tools and context management. One command, no extra config:

```json
{ "agent_servers": { "mythopus": { "command": "npx", "args": ["--yes", "mythopus"] } } }
```

* `bin/mythopus.js` is the published `bin`: it redirects `console.log/info/warn` to stderr (stdout is the
  protocol channel), registers the tsx ESM loader in-process, then imports `src/acp/main.ts`. `tsx` is a
  runtime dependency, not a dev one, and `package.json` publishes `bin`, `src` and `webui/dist`.
* `main.ts` resolves the data root (`MYTHOPUS_ROOT` → `~/.mythopus/acp.json` → an app database above the
  cwd → `~/.mythopus`), sets the env **before** importing `datadir`, ensures every store, opens the DB,
  loads the runtime, then connects `ndJsonStream(stdout, stdin)`. `--help` and `--version` exit early and
  print to stderr. Nothing but JSON-RPC may reach stdout.
* `runtime.ts` reuses `default_provider`, `default_model`, `reasoning_effort`, `temperature`,
  `default_workspace` and the `acp_agent` setting. It refuses to start with an actionable message when the
  model is missing or lacks context/output/vision metadata, mirroring the app's validation.
* `app.ts` handlers: `initialize` (protocol v1, `loadSession: false`, image + embedded context),
  `session/new` (cwd from the editor, else the app workspace), `session/prompt` (serialized per session via
  `session.turn`; `stopReason` `end_turn` or `cancelled`), `session/cancel` (notification → `session.abort()`).
  The request `signal` is wired to the same abort so `$/cancel_request` works too.
* `session.ts` implements the `AgentRunSession` surface `Agent` needs and maps events to `SessionUpdate`:
  `agent_message_chunk`, `agent_thought_chunk`, `tool_call` (title from the target basename, `kind` from the
  tool family, `locations` for absolute paths, `rawInput`), `tool_call_update` (`in_progress` for streamed
  output, `completed`/`failed` with `content` + `rawOutput`), `session_info_update` for titles,
  `usage_update` for the context meter. Text/reasoning/progress are coalesced over 16 ms; every non-delta
  event flushes first so ordering is never inverted. ACP sessions are in-memory: no `sessions` row, no SSE.
* `tools.ts` (`ACP_BLOCKED_TOOLS`) hides tools that need the app's own UI: `ask_for_something`,
  `ask_question_to_user`, `submit_plan`, `attach_files`, the artifact/slide/design presenters, and the
  connector/MCP connect helpers. Everything else runs with real absolute paths on the editor's folder.
* App side: `/api/acp` (`GET`, `PUT {agent}`, `POST /sync`), the `acp_agent` setting, and
  `syncAcpConfig()` on boot plus after `default_provider` / `default_model` / `default_workspace` change.
  `~/.mythopus/acp.json` is how `npx --yes mythopus` finds this app's database from any project folder.
  Settings → **ACP** shows the snippet, the agent picker and the config path.

### 6.14 Web search, image search, GitHub search and scraping (`src/search/`, `src/scrape/`)

Four read-only tools, all available to sub-agents (`SUB_AGENT_BLOCKED_TOOLS` must never list them):
`web_search`, `image_search`, `github_repository_search` and `fatch_web_urls` — the spelling of the last
one is intentional and part of the tool contract.

* **Configuration lives in settings, not in tool arguments.** `search_provider`
  (`duckduckgo` | `tavily` | `exa` | `serpapi`, default `duckduckgo`) and `scrape_provider`
  (`builtin` | `firecrawl`, default `builtin`). `loadSearchSettings()` reads the settings table and falls
  back to `TAVILY_API_KEY` / `EXA_API_KEY` / `SERPAPI_API_KEY` / `FIRECRAWL_API_KEY` / `GITHUB_TOKEN`, so a
  headless or ACP run works without touching the UI.
* `search/settings.ts` owns the provider lists, the key setting names (`SEARCH_KEY_SETTINGS`), the env
  fallback and the masked view. `GET /api/settings` deletes every secret row and returns
  `search: {provider, scrapeProvider, keys: {<name>: {set, preview, source}}}`; `source` is `stored`,
  `env` or `null`, and only a stored key is previewed (`tvly…3456`). A key that comes from the environment
  is never echoed and has no Remove button. `PUT /api/settings` accepts `search_provider`,
  `scrape_provider` and the five key names — an empty string clears a stored key — and rejects unknown
  provider values.
* `search/util.ts` is the single network layer for search and the built-in scraper: `fetchText()` adds a
  browser user agent and `accept-language`, follows redirects, caps the body at 6 MB, combines the
  caller's signal with a hard timeout and turns transport failures into
  `Could not reach <host>: … Check the network connection or firewall.` or
  `Timed out after Ns while contacting <host>.` so the model reads an actionable observation instead of
  `fetch failed`.
* **DuckDuckGo** is keyless and default: `html.duckduckgo.com/html/` first, `lite.duckduckgo.com` as a
  fallback when the HTML page yields no results. Images come from the `i.js` endpoint with the `vqd` token
  scraped from the search page. Exa has no image API, so `image_search` on Exa runs the keyless engines.
* **DuckDuckGo flags datacenter and shared addresses.** It then answers `202` with an `anomaly-modal`
  captcha on both html and lite (and `403` on the POST form). `duckduckgo.ts` warms up cookies from
  `duckduckgo.com/` (15 min cache, `Set-Cookie` comes from `fetchText()`), posts the form with browser
  headers, and treats `202`/`403`/`429` or captcha markup as a block. A captcha is **not** retried — it
  ends the attempt immediately — so the blocked path costs one request.
* **Bing is the keyless fallback** (`src/search/bing.ts`): `bing.com/search` and `bing.com/images/search`
  parsed from `li.b_algo` blocks and `a.iusc` JSON. Bing wraps outbound links as
  `bing.com/ck/a?…&u=a1<base64url>`; `unwrapHref()` decodes the `a1` payload. `bing.com` links are dropped.
  The note attached to the result says DuckDuckGo was blocked, and the tool header prints the engine that
  answered (`10 results, Bing`). Only when both engines fail does the tool return an error, naming both
  reasons plus the Settings → Search advice. Do not turn the fallback into a silent switch: the model and
  the user must see which engine answered.
* **Tavily / Exa / SerpAPI** post or GET their own APIs and normalise into the same result shape
  (title, URL, snippet, optional date). Missing key → `fail()` that names the setting to fill in.
* `search/github.ts` calls `<api>/search/repositories` (override with `MYTHOPUS_GITHUB_API_URL`), sends
  `accept: application/vnd.github+json` and the token when one is configured, and stops as soon as
  `limit` repositories are collected (hard cap 30). Each result prints name, URL, description, stars,
  forks, language, license and last update.
* `scrape/extract.ts` is a dependency-free HTML → Markdown/text converter: drops script/style/nav
  boilerplate, renders headings, lists, tables, code fences, blockquotes and emphasis, keeps link and
  image URLs, and returns title/site/language metadata. `format: "json"` returns the structured page.
  Keep the emphasis pass before headings and keep the placeholder restore order — reordering them
  corrupts `**bold**` inside headings.
* `scrape/firecrawl.ts` posts to `https://api.firecrawl.dev/v2/scrape` and `/v2/crawl` (override with
  `MYTHOPUS_FIRECRAWL_URL`), polls the crawl job until it finishes, and maps the markdown/metadata back
  into the same `ScrapePage` shape.
* `fatch_web_urls` normalises the URL (http/https only), refuses binary content types and asset
  extensions with an actionable message, and with `crawl: true` walks same-site links breadth-first up to
  `maxPages` (≤10) and `maxDepth` (≤3). Pages are concatenated with `---` separators and each block
  starts with its URL and title.
* Settings → **Search** is the only configuration surface: provider cards for search and scraping, a key
  field for the selected search provider and the GitHub token card. It reuses the `settings.css`
  primitives (`.settings-card`, `.settings-card-head`, `.hint`, `.field`, `.btn`) plus
  `features/search-tools.css` for the provider grid; do not introduce a second settings layout.

### 6.15 Memory and knowledge (`src/memory/`, `src/knowledge/`)

Two JSON-registry stores that live in the datadir, not the workspace, so the agent keeps state across
sessions. Both are plain files the agent edits with `file_write` / `str_replace`; the stores reconcile
with disk on every read, so a file or folder the agent creates by hand is adopted automatically.

* **Memory** (`.mythopus/memory/`, `memory.json`). Built-in files are created on first boot and can be
  edited but never deleted or renamed: `MEMORY.md` (durable project facts, decisions, environment notes,
  lessons, open loops), `USER.md` (user profile, preferences, communication style, working agreements),
  `SOUL.md` (stable identity and operating principles) and `TEMP-MEMORY.md` (work-in-progress scratchpad
  the agent prunes). Custom `<name>.md` files are allowed; a description comes from a `description:`
  frontmatter key, else the first heading.
* **Injection.** `Agent.run()` appends `buildMemoryContext()` to the **first** user input of a session
  only, as a `memory_context` event plus the model input. The transcript keeps the user's own text —
  `materialize()` ignores the event, `eventsToConversation()` re-appends it so replay, retry and the
  summary agent see exactly what the model saw. Each file is clipped at 20k chars and the block at 60k,
  with an explicit "omitted" note instead of silent truncation.
* **Settings.** `memory_enabled` (default true) is the single master switch, one click in
  Settings → Memory (**Let the agent use memory**): off means no injection, no `memory_search` in
  `toolSpecs()`, no memory in sub-agent runs, the memory agent paused (§6.16), and the system prompt's
  memory block replaced by a one-line note (`<!-- memory:start -->…<!-- memory:end -->` markers).
  `memory_subagents` (default false) shares the same files with sub-agent runs and grants them
  `memory_search` even when their stored allow-list predates the tool; it is only honoured while the
  master switch is on.
* **Knowledge** (`.mythopus/knowledge/`, `knowledge.json`). An entry is a folder `<slug>/` holding
  `KNOWLEDGE.md` (frontmatter `name`, `use_when`) and `files/`. `createKnowledge()` accepts `upload`
  (absolute file or folder, copied; staged uploads under `.mythopus/uploads` are removed afterwards),
  `docs` (fetched with the **built-in** scraper to Markdown), `curl` (a `curl` command run through the
  platform shell with a 60 s timeout and 2 MB cap) and `text` notes. Every entry needs at least one file.
* **Tools.** `memory_search` and `knowledge_search` are read-only line searches over every file
  (`src/util/localSearch.ts`: term scoring, phrase bonus, `path:line: text` output, 100-hit cap). They
  never ask the user to repeat context; the model then `file_read`s a path.
* **API/UI.** `/api/memory*` and `/api/knowledge*` back the Memory and Knowledge pages (rail buttons next
  to Skills) and Settings → Memory. `features/memory.css` / `features/knowledge.css` own their styles.

### 6.15 Generative UI (OpenUI Lang) (`src/generativeui/`, `webui/src/lib/generative-ui/`)

The agent can answer with a **working interface** instead of only prose. It emits one fenced program in
OpenUI Lang; the chat renders it as a live page inside the assistant message. Everything outside the fence
stays ordinary Markdown.

````
Here is the comparison:

```openui-lang
root = Col([Title("Plans"), Chart("bar", plans, "name", ["seats"], null, false, 220)])
plans = [{name: "Free", seats: 1}, {name: "Team", seats: 10}]
```

The Team plan wins once you pass three seats.
````

* **Prompt** — `src/agents/prompt/generative-ui.md` is **generated, never hand-edited**:
  `npm run gen:ui-prompt` runs `scripts/generate-ui-prompt.ts`, which calls `generatePrompt(library, options)`
  from `webui/src/lib/generative-ui/` (~9.5k tokens, full component/function/syntax reference plus the rules in
  `prompt-options.ts`). Change the library or the rules, then regenerate; the diff in the `.md` is the review.
* **Injection** — `generativeUiSection()` (`src/generativeui/index.ts`) returns the block only when the
  `generative_ui` setting is on (default on) and the file exists, and `Agent.run()` appends it to the base
  system prompt next to the memory section. A missing file logs a warning and leaves the request unchanged.
  The prompt is cached per process.
* **Off switch** — Settings → Preferences → Generative UI (`GET/PUT /api/settings` → `generative_ui`). It is
  stored in the `settings` table and returned as `{generativeUi: {enabled}}` as well as `settings.generative_ui`.
* **Library** (`webui/src/lib/generative-ui/library.ts`) — `@openuidev/intelligent-ui-library` (layout, text,
  inputs, charts, tables, media, drawing, `@Payment`/`@Stats`/`@Format`/… 59 functions) extended with two
  Mythopus additions: `MapView` (OpenStreetMap embed, no key) and the `CopyToClipboard` action. It is the single
  source of truth for both the renderer and the prompt, and must stay free of CSS imports and browser globals so
  the generator can import it in Node.
* **Theme** (`theme.ts`) — `generativeUiTheme(mode)` builds the OpenUI `Theme` from the live CSS tokens
  (`--fg`, `--surface*`, `--line*`, `--accent*`, status and shadow tokens), with the static dark/light objects
  as fallbacks, so a generated page follows every palette, not only light/dark. `GenerativeUiProgram` rebuilds
  it per theme/palette and passes it to both `ThemeProvider` slots; charts keep the library palette, which is
  the only place a generated answer may use colour freely.
* **Splitting** (`segments.ts`) — `splitGenerativeSegments(text)` → `{kind:"text"}|{kind:"ui",code,closed}`.
  Handles ``` and ~~~ fences, CRLF, indented fences, a fence that starts after prose on the same line, and holds
  back a half-written opening tag while streaming so a partial fence never flashes as text. `Messages.tsx` runs
  it once per assistant message and renders a `GenerativeUi` per program.
* **Rendering** (`GenerativeUiProgram.tsx`) — `createParser(library.toJSONSchema())` + `Renderer`, wrapped in
  `ThemeProvider`, a `UiBoundary` error boundary (a generated component that throws must not kill the
  transcript) and a details panel that shows parse errors only once the message is finished. `@ToAssistant` and
  button labels call `onSendMessage`, which `Chat.tsx` maps to a sender that posts the message **without**
  touching the composer draft. Errors marked `severity: "warning"` still render, so they never raise the
  fallback panel.
* **State** (`state.ts`) — `Renderer.onStateUpdate` hands back every form field and `$var`; it is saved per
  `session:message:program` in sessionStorage and passed back as `initialState`, so a refresh keeps sliders,
  tabs and typed text instead of resetting the page. 32 KB cap, empty state clears the key, and a private-mode
  quota error is swallowed (a page that forgets its state still renders).
* **Streaming** — a program is rendered while it streams (components appear as their statements complete), with
  one exception: a program containing `HtmlView` waits for the fence to close, because its sandboxed iframe
  would reload on every chunk.
* **Code splitting** — `GenerativeUi.tsx` is a `lazy()` boundary. The renderer chunk is ~2 MB (670 kB gzip) and
  loads only when a message actually contains a program; the main bundle stays ~1.3 MB. Do not import
  `@openuidev/*` from anything in the main bundle.
* **Devtools** — `@openuidev/react-lang` auto-mounts its own inspect widget when `NODE_ENV === "development"`.
  `main.tsx` sets `Symbol.for("openui.devtools.autoMount")` before anything imports the renderer so the widget
  never appears in the app (it is dead code in production builds anyway).
* **Query() and Mutation() are deliberately unsupported.** They need a `toolProvider`, and a page rendered from
  model output (itself influenced by untrusted web content) must not call the agent's tools — least of all
  `shall_tool` — without the model in the loop. The prompt says so explicitly, and the library's `toolCalls`
  option is off. Revisit only with a narrow, read-only provider.
* **Unchanged paths** — the fence is stored as normal assistant text in the event log, so replay, export,
  search, fork and retry all work with no new event type. Nothing about the session/persistence contract changes.

### 6.16 Memory agent (`src/memory/agent/`)

A second background agent that watches a chat and turns what the main agent did into memory files, so the
next session starts with the durable facts instead of rediscovering them. It is not a sub-agent: it has its
own run log, its own timer and its own dashboard, and it never touches the main run.

* **Trigger.** `manager.start()` calls `memoryAgentManager.noteUserInput(sessionId)` for every accepted user
  message (new turn or queued). That arms a per-chat timer for `memory_agent_interval_minutes` (default 15,
  1–1440). A new user message resets the timer; when it fires, the timer is disarmed and **not** re-armed, so
  a pass only happens after a user message, never in a loop. A failed `start()` (no model configured) never
  arms it.
* **Pass.** `runForSession()` loads the chat, copies `session.conversation` (the full main-agent context,
  **system prompt excluded**, nothing truncated) and starts `runMemoryAgent()`. The main agent is untouched:
  the run has its own `AbortController`, so a pass may start while the main agent is streaming. Only a
  trailing assistant tool round with unanswered calls is dropped (it would make the request invalid).
* **Settings.** `memory_agent_enabled` (default true) and `memory_agent_interval_minutes` (default 15), read
  through `loadMemoryAgentSettings()`; `refreshSettings()` re-arms or drops every timer when they change.
  `loadMemoryAgentSettings()` returns the **effective** switch (`enabled = memory_enabled && memory_agent_enabled`)
  plus `agentEnabled` (the stored choice) and `masterEnabled`, so turning memory off in Settings → Memory
  disables this agent without editing a second switch: timers are dropped, an in-flight pass is aborted,
  `runForSession()` returns null and `POST /api/memory/agent/run` answers `409`. The status carries
  `pausedByMaster` so the dashboard can say *why* it is paused instead of "off". Turning memory back on
  restores the user's own agent setting.
  The pass reuses the main agent's provider, model, reasoning effort and temperature via
  `sessionManager.resolveOptions()` — there is no separate model picker.
* **Tools.** `MEMORY_AGENT_TOOLS` = `file_read`, `file_write`, `file_list`, `read_directory`, `grep`, `glob`,
  `str_replace`, `apply_patch`, `memory_search`. `guardWrite()` rejects any mutating call whose target is
  outside `.mythopus/memory`, so the agent can never edit the user's project.
* **Runs.** `memory_runs` + `memory_events` (`session_id`, `trigger` `timer`|`manual`, status, provider/model,
  `input_messages`, `report`, `error`, token counters). `MemoryRun` copies the `AgentSession` buffer contract:
  deltas coalesced over 16 ms, a 2 s flush writes the batch, the RAM tail is cleared only after the commit and
  snapshots merge it with `withPendingTail()`. A refresh re-reads the snapshot, and a crash marks runs
  `interrupted` on boot like a chat.
* **Manual pass.** `POST /api/memory/agent/run` starts one immediately (`trigger: "manual"`); it does not
  reset or consume the idle timer.
* **UI.** The chat header's brain button (`MemoryAgentDialog.tsx`) shows the schedule (armed countdown or
  "Waiting for input"), the interval, the last pass, the model, the memory files with sizes, the run list and
  a live SSE stream of the selected run (reasoning, tool rows, final report, Abort, Run now). `memory_run`
  events on `/api/ws` refresh it. The timer itself is only visible here.
* **Settings → Memory** holds the on/off switch and the interval (Save interval). Nothing else configures it.

### 6.17 Multi-agent teams and CEO agents (`src/teams/`)

A team is one leader plus unlimited members; each agent has a name, a description and its own system
prompt. A team chat runs every agent as an independent conversation, so each keeps its own context,
tools, usage and transcript, and the leader coordinates by delegating with native tool calls.

A **CEO agent** sits above whole teams: its delegation targets are the leaders of the teams it was given,
and each leader keeps running its own members exactly as in a team chat. The hierarchy is
`user → CEO → team leaders → members`; every report travels back up the same chain.

* **Built-in catalogue** (`src/teams/builtins.ts`). Two teams — **coding-team** (tech-lead,
  backend-engineer, frontend-engineer, test-engineer, code-reviewer) and **research-team** (research-lead,
  web-researcher, data-analyst, editor) — and one CEO, **product-build**, which controls both. They are
  seeded into SQLite by `seedBuiltinTeams()` (`teamChatManager.init()` calls it on boot) and are ordinary
  records afterwards: editable, renamable, deletable. Seeding is **versioned**
  (`BUILTIN_TEAMS_CATALOG_VERSION` stored in the `builtin_teams_version` setting): a mismatch prunes the
  `builtin` teams/CEOs that left the catalogue and creates the missing ones, while a team or CEO that
  already exists under the same name is never touched — so a user's own team always survives, and a
  built-in the user deleted stays deleted until `POST /api/teams/builtin/restore` (or
  `POST /api/ceos/builtin/restore`). `agent_teams.builtin` / `ceo_agents.builtin` drive the badge, the
  restore list (`missingBuiltins`) and the migration.
  - **Every seat prompt is a seat manual** (3.3k–4.1k chars, six fixed sections): the role line with the
    standard that seat is held to, `## What this seat owns`, `## How you work` (numbered craft steps),
    `## Tools`, `## Skills to read first` (real built-in skills, read with `list_skills` + `file_read`),
    `## Gates` and `## What you report` (the shape of the report its delegator will act on). The CEO
    prompt adds the classification (build vs find out), the ordering (research before a decision that
    depends on facts), the brief contract and the call when a team's build contradicts the research.
  - **A seat prompt is still only a persona plus its craft.** The roster, the delegation protocol, the
    report contract and the anti-polling rules come from `teamSection()` (§6.17), so a seat manual must
    never restate them — `builtins.test.ts` fails on `## Your teammates`,
    `Never wait inside a turn` or `delegate_task_or_send_message` inside a seat prompt.
  - **A version bump refreshes the prompts it can prove are untouched**
    (`alignBuiltinPrompts()`): a team, agent or CEO row whose `updated_at === created_at` gets the
    catalogue prompt and description; an edited prompt is never overwritten. The avatar and pin
    alignments write the logo and the pin without moving `updated_at`, which is what keeps that signal
    honest; the rewrite only happens on a bump (seeding is version-gated), and
    `SeedBuiltinTeamsResult.prompts` reports how many were rewritten.
  - **Bump the version whenever a prompt or the catalogue changes.** `builtins.test.ts` enforces the size
    window, the six sections, ≥4 method steps, ≥2 skill slugs that exist in `src/skills/builtins.ts`, ≥3
    real tool names, no duplicated protocol, the CEO naming both teams, and the refresh rules (untouched
    replaced, edited kept, a restored team seeded with its current manuals).
* **Storage.** SQLite tables `teams`, `team_agents`, `team_chats`, `team_agent_chats`, `team_agent_events`
  (`src/db/schema.ts`). A team chat is also a normal `sessions` row (`sessions.team_id`), so the sidebar,
  archive, pin, rename, delete, export and the `/api/ws` list work unchanged.
* **Store** (`store.ts`). `createTeam` / `updateTeam` / `deleteTeam` (returns the deleted chat ids),
  `listTeams`, `getTeam`, `listTeamChats`, `createTeamChat`, `createTeamAgentChat`, `listTeamAgentChats`,
  `updateTeamAgentChats`, `findTeamAgentChat(chatId, agentId)` — it matches the conversation row id **or**
  the team agent id, because the UI addresses a conversation by `team_agent_chats.id` while tools and the
  roster use the team agent id. `normalizeTeamAgents()` requires a name, description and system prompt for
  every agent and keeps exactly one leader; display names are free text.
* **Runtime** (`manager.ts` → `teamChatManager`). One `TeamAgentChat` (`chat.ts`) per (chat, agent) with the
  same contract as `AgentSession`: seq, RAM buffer, 2 s flush into `team_agent_events`, snapshot + SSE
  replay, abort, clear, usage and context fields. `start(chatId, agentId, text)` launches `Agent` without
  awaiting. A message for an agent that is already running is delivered as a **notification**
  (`team_message`) appended after the current tool results, never queued as a user turn.
  `deliver(fromChat, items)` is what the delegate tool calls: it writes the task into the target's
  conversation, records `pending_report_to` / `pending_task`, and starts the target when it is idle.
  `getChat` returns `{chat, team, session, agents}` with live status; `applySettings` propagates a model or
  workspace change to every conversation of the chat and to the session row.
* **Tools** (offered only to team agents, `toolSpecs(..., {team: true})`): `list_agent_team_members`
  (roster with exact agent ids and roles), `get_team_members_status` (idle / running / error /
  unavailable, queued work, pending task) and `delegate_task_or_send_message` (one or many
  `{agent_id, message}` items). All three are in `SUB_AGENT_BLOCKED_TOOLS` and `ACP_BLOCKED_TOOLS`: only a
  team agent coordinates a team.
* **Report contract.** An agent that finishes a delegated task must report with the delegate tool. If it
  ends its turn without reporting, the manager nudges it exactly once per delegation
  (`shouldRemindReport` / `reportReminder`) and never loops. The nudge is skipped while a subordinate is
  still running, and `scheduleReportSweep()` re-checks the whole chat 1.2 s after any run ends so a
  delegator that owed a report is never stranded when its last subordinate finishes afterwards.
* **Prompt.** `teamSection()` (`src/teams/prompt.ts`, async) is appended **after** the agent's own system
  prompt, so the persona stays user-authored and the team contract is always present. Sections, in order:
  the role heading and the three tools; the roster with the **exact agent IDs** this agent may message (so
  the model delegates without calling `list_agent_team_members`); **how the team runs**; **the stop rule**;
  the delegation/report protocol; the role block. The roster comes from `runtime.roster()`, so it is already
  scoped: a CEO sees its team leaders (with each team's size), a leader sees its own team plus the CEO, a
  member sees its own team. Descriptions are clipped at 120 chars. The block costs ~1.8k tokens.
* **The anti-polling section is the point of the prompt.** Models still try to wait, so the prompt teaches
  the architecture rather than only ordering a behaviour:
  - *How the team runs*: `user → CEO → leader → member → report → leader → report → CEO → user`, where every
    arrow is a separate run of that agent, so nothing is blocked inside a turn and the report is delivered
    whether or not the agent watches for it.
  - *The stop rule*: after delegating, after reporting, or after answering, end the turn; a status check can
    never reveal anything new because a working teammate reports `running` until its report arrives.
  - *The banned list, with the real commands*: `sleep 30`, `sleep 20; echo done`, `sleep 15; ls -l <file>`,
    `watch`, `tail -f`, `while true; do …; done`, `until …; do sleep 5; done`, repeated
    `get_team_members_status`, re-reading files, "are you done?" messages, re-delegating the same task.
  - *The one allowed sleep*: waiting for a process the agent started itself (a build, a test run), because
    that is its own child process, not another agent.
  - *A three-question check before every tool call*, and a role-specific "**Your turn ends when**" line.
  The `get_team_members_status` description and the `delegate_task_or_send_message` result repeat the same
  rule, because the model reads both.
* **Failure path.** A run that fails before the model call (no model, missing key) drains the queue into
  `pushUserMessage` so the asked task stays visible next to the error instead of vanishing.
* **Routes** (`/api/teams`, §7). `PATCH /api/teams/chats/:chatId` updates the model/workspace of every
  conversation. `POST /api/sessions/:id/messages` rejects team chats with a 400 pointing at the team
  routes, and `DELETE /api/sessions/:id` disposes the live runs before deleting rows.
* **Avatars.** A team, each of its agents and a CEO carry a `logo` URL, and every picker offers a
  **DiceBear avatar** instead of only an upload: `src/teams/avatars.ts` owns the style allow-list
  (`@dicebear/core` + `@dicebear/collection`, rendered locally, no network and no build step),
  `renderAvatarSvg(style, seed, background?)` (deterministic, `radius: 50`, a pale background picked from
  the seed hash unless a six-digit hex is given) and `avatarUrl(style, seed, background?)` →
  `/api/teams/avatars/<style>/<seed>.svg[?bg=rrggbb]`. The seed is validated (`[A-Za-z0-9]` start, ≤48
  chars, no path characters) and the background is normalised from `#RRGGBB`/`RRGGBB` (anything else falls
  back to the seed tint) before rendering; a malformed `bg` answers 404. The colour is part of the URL
  identity, so a coloured team tile and a plain agent tile are different immutable cache entries. The route
  answers with a one-year immutable cache plus a `default-src 'none'` CSP. The stored value is a plain URL, so a generated
  avatar and an uploaded asset are interchangeable on every surface (`<img src>`, the chat rail, the
  roster). `GET /api/teams/avatars` returns the catalogue. `avatarUrlForName()` derives a seed from a
  free-text name for a renamed built-in, so it clips the name to the allowed characters instead of
  throwing during seeding. Built-ins ship an `avatar` spec in `builtins.ts`, and the whole catalogue uses
  the **Notionists** style with a per-name seed so a roster reads as one family.
  `alignBuiltinAvatars()` runs on a catalogue version bump and (1) fills a built-in team/agent/CEO logo that
  is still empty, (2) rewrites a logo that is still the generated avatar of the same seed in an older style,
  and (3) leaves an upload or a generated avatar with a different seed alone — that is a choice the user
  made; a style *or background* change counts as a stale default, so the version bump reaches a tile colour
  too. Each statement repeats the value it read, so a concurrent pick is never clobbered.
  Two built-in tiles carry a colour of their own — the `coding-team` team is **grey** (`adb5bd`) and the
  `product-build` CEO is an **extremely light green** (`e8f8ed`); every agent and the research team keep the
  seed tint.
  `AvatarPicker` is one round trigger with a `Choose` / `Change` / `Close` caption; its panel floats over
  the form (absolute, `--shadow-lg`, flipped above when the dialog scroller leaves no room below) so opening
  it never reflows the fields, and a failed catalogue request still leaves **Upload** usable. The panel
  opens on the record's own style, else the catalogue `defaultStyle` (Notionists), so every new team stays
  in the same family. `New set` reshuffles the seeds and keeps the current selection; `Random` changes the
  seed inside the selected style instead of jumping to another one. A fixed tile colour belongs to the
  record, so picking another seed or pressing `Random` keeps the `?bg=` value it already had.
* **Pinned shortcuts (`agent_teams.pinned` / `ceo_agents.pinned`).** A team or CEO agent can be pinned from
  its card (the pin toggle next to the `…` menu); pinned records render as avatars in the row **under the
  Home prompt box, ahead of the modes**, and clicking one opens that chat. `pinned_at` orders the row and
  `updated_at` marks the record as user-owned, so a catalogue version bump never re-pins a built-in the
  user unpinned. The built-ins are **pre-pinned** by `alignBuiltinPins()` during seeding — only records still
  untouched (`updated_at === created_at`) — so a fresh install opens with both teams and the CEO as
  shortcuts. `listPinnedAgents()` returns teams first, then CEOs (`PinnedAgentView`), and the shortcut opens
  the newest existing chat (`createChat/createCeoChat({ reuse: true })`) instead of starting another one.
* **UI.** `/multi-agent` (`MultiAgent.tsx`): stat strip, search, team cards (leader crown, member chips,
  Open chat / Edit, pin toggle, `…` menu with Duplicate / Pause–Activate / Delete) and the team editor
  (`AvatarPicker`, name, description, leader block, **Add team member**, per-member delete, Save). A team chat is the normal
  `Chat` page: `teamMode` hides queue/retry/clear actions that do not apply, the left rail
  (`TeamAgentRail.tsx`) lists leader and members with live status, and clicking one switches both the
  transcript and the SSE stream. Messages between agents render as a right-aligned `From <name>` bubble
  (`Messages.tsx` reads `fromName`). Styles live in `features/teams.css`.

#### CEO agents (`/api/ceos`)

* **Storage.** `ceo_agents` (name, description, system_prompt, logo), `ceo_agent_teams` (ceo → team, ordered)
  and `ceo_chats` (a CEO chat id). A CEO chat is also a normal `sessions` row tagged with
  `sessions.ceo_id`, and it reuses `team_agent_chats` / `team_agent_events` for every conversation, so the
  RAM buffer, 2 s flush, snapshot, SSE replay, abort and refresh behaviour are the team contract unchanged.
  The `role` column of `team_agent_chats` now accepts `ceo | leader | member` (`TeamChatAgentRole`).
* **Roster scoping** (`teamChatManager.roster(chatId, forAgentId?)`). A team chat exposes its whole team.
  In a CEO chat: the CEO sees **only the team leaders**, a leader sees **its own team plus the CEO** (it
  must be able to report back), and a member sees its own team only. Without a caller id the roster is the
  full organisation, which is what the UI renders.
* **Delegation hierarchy** (`delegationDirection(from, to)` in `types.ts`): `ceo → leader` and
  `leader → member` are `down` (the recipient owes a report), `leader → ceo` and `member → leader` are
  `up` (the sender clears its own pending report), anything else is `peer`. `deliver()` refuses ids outside
  the caller's roster, so a leader can never reach another team's members.
* **Prompts.** `teamSection()` branches on `role`: a CEO is told to decide which team owns which part, to
  delegate and to combine the reports; a leader is told to split, delegate and send the combined result
  back to whoever delegated to it; a member does the work and reports.
* **Routes.** `GET/POST /api/ceos`, `GET/PATCH/DELETE /api/ceos/:id`, `POST /api/ceos/:id/chats` (`{reuse:
  true}` reopens the newest chat), `PATCH /api/ceos/:id/pin`. The chat itself uses the existing
  `/api/teams/chats/:chatId…` endpoints, which are kind-agnostic.
  `deleteCeo()` deletes its chats (sessions + events + conversations) and keeps the teams; deleting a team
  only drops its `ceo_agent_teams` links.
* **UI.** `/multi-agent` has a **Create CEO** button, a CEO card list (teams chips, Open chat, `…` menu) and
  a CEO dialog (name, description, system prompt, `AvatarPicker`, team multi-select with a live count). A CEO chat is
  the normal `Chat` page with a `Briefcase` badge: the left rail lists the CEO, then **only the team
  leaders**; opening a leader drops its members down beneath it (`TeamAgentRail.tsx`, `openTeams` state).

### 6.18 Automations: schedules and webhooks (`src/schedules/`)

An automation is a stored prompt plus a trigger. Firing it creates a **normal chat** with that prompt, so
streaming, refresh replay, abort, queue, context management, export and the sidebar work unchanged.

* **Storage.** `schedules` (name, description, prompt, method `normal|webhook`, enabled, agent, workspace,
  `trigger_json`, `webhook_json`, `max_runtime_minutes`, `next_run_at`, `last_run_at`, `last_status`,
  `last_error`, `run_count`) and `schedule_runs` (status, trigger `schedule|manual|webhook|test`,
  `session_id`, prompt, payload, `idempotency_key`, error, timings). `sessions.schedule_id` links a run's
  chat back to its automation, which is what puts the calendar icon on that sidebar row.
* **Triggers** (`types.ts`, `next.ts`): `once`, `interval`, `daily`, `weekly`, `monthly`, `cron`. Every
  trigger carries an IANA `timezone` and optional `startAt` / `endAt`. `cron.ts` is dependency-free: it
  parses the five fields (ranges, steps, lists, names), and converts wall clocks with
  `Intl.DateTimeFormat` (`zonedParts`, `zonedTimeToDate`) instead of local `Date` arithmetic, so DST gaps
  move forward and a repeated hour resolves to the first occurrence. Keep it that way.
* **`nextRunAfter(trigger, after, createdAt)`** returns the first occurrence strictly after `after`, or
  null when the schedule is finished (past `endAt`, or a `once` that already ran). The editor preview
  (`POST /api/automations/preview`) calls the same function as the scheduler, so the preview and the tick
  can never disagree. A `once` schedule disables itself after it fires.
* **Tick.** `scheduleManager.start()` runs `tick()` every 15 s (and once at boot). It takes up to 25 due
  rows (`next_run_at <= now`), advances `next_run_at` **before** starting the run (a crash cannot
  double-fire), and starts one run per schedule. A schedule whose previous run is still active is
  recorded as `skipped` instead of stacking.
* **Run lifecycle.** `execute()` creates the session (`sessionManager.create({ scheduleId })`), writes the
  run row, starts the agent (`sessionManager.start`, never awaited), subscribes to the session's event
  stream and finalizes on the first `status` that leaves `running` (`idle` → success, `aborted`,
  `interrupted`, anything else → error with the last `error` event). A 10 s poll plus a per-run timeout
  (`max_runtime_minutes`) guarantees a run can never stay `running` forever. `stop()` aborts the session
  and finalizes as `aborted`. Finalizing closes the run row **and** the schedule's `last_status` in one
  transaction (`scheduleStore.finishRunAndSchedule`), so a reader can never see a finished run next to a
  schedule that still says `running`.
* **Boot recovery.** `scheduleStore.markRunningInterrupted()` marks runs a crash left `running`, then
  `recover()` re-arms enabled schedules whose `next_run_at` is missing. `shutdown()` clears the timer,
  unsubscribes and clears run timeouts.
* **Webhooks.** `webhook.ts` renders the prompt: `{{payload}}` / `{{body}}` (compact JSON),
  `{{field:a.b.0}}`, `{{header:X-Event}}`, `{{query:source}}`, `{{event}}`, `{{method}}`. When the prompt
  has no payload placeholder and `appendPayload` is on, the payload is appended in a fenced block.
  Authentication is the secret in the URL, an HMAC-SHA256 signature header (default `X-Signature-256`)
  over the **raw** body, or a fixed header token. Optional filters (`exists`, `equals`, `not_equals`,
  `contains`, `starts_with`, `matches`), cooldown, hourly cap and idempotency header/window are enforced
  before any session is created. Responses: `202 {runId, sessionId}` (or `{skipped: reason}`), `401` for
  a bad secret/signature, `404` for an unknown or paused endpoint.
* **Mounting order matters.** `automationHooksRouter` is registered **before** `express.json` because the
  HMAC is computed over the exact bytes; it applies its own `express.raw({ limit: "1mb" })`. Every other
  router stays on the JSON parser.
* **Agent tools.** Seven native tools let the agent manage schedules for the user:
  `schedule_create`, `schedule_list`, `schedule_get`, `schedule_update`, `schedule_control`,
  `schedule_run_now`, `schedule_delete` (`src/tools/schedule_*/`, shared helpers in
  `src/tools/schedule_shared.ts`). `schedule_create` maps the tool cadences onto the stored trigger
  kinds (`one_time` → `once`, `every_x` → `interval`, `daily`, `weekly`, `monthly`, `custom_cron` →
  `cron`), always creates a `normal` schedule in the session workspace with the default agent, and
  activates it. `schedule_update` writes the prompt straight to the store: re-normalizing the trigger
  would shift an interval's phase and reject a finished one-time schedule. `schedule_run_now` returns
  immediately. The seven tools are in `SUB_AGENT_BLOCKED_TOOLS`; `schedule_list` and `schedule_get`
  are read-only.
* **UI.** `/automations` (`pages/Automations.tsx`) is a `lazy()` route with a `PageSkeleton` fallback, so
  the page never grows the main bundle. Cards show method, active/paused/running state, next and last
  run, agent, error, and Run now/Stop, Edit, History plus a `…` menu (Pause, History, Duplicate, Copy
  webhook URL, Send test event, Rotate secret, Delete). The editor covers the trigger kind, timezone
  (datalist of every IANA zone), start/end bounds, the live next-run preview, agent, workspace picker and
  every webhook field. `HistoryDialog` lists runs with status, trigger, duration, error, payload and an
  **Open chat** link.
* The scheduler is in-process: nothing fires while the backend is down, and `next_run_at` in the past is
  caught up by the first tick after boot (one run, then the next future occurrence).

### 6.19 Daemon: supervisor and boot service (`src/daemon/`)

`start.sh` is the development path. The daemon is the production path: a supervisor process that owns
the server and never gives up on it, plus a native boot service so the OS starts the supervisor again.

* **Two layers, on purpose.** The OS service runs `daemon run` (the supervisor); the supervisor runs
  the server. systemd/launchd/Task Scheduler only has to keep one small process alive, and the
  supervisor decides how to restart the server. Neither layer can be the single point of failure.
* **Entry points are single processes.** Both the daemon and the server are started as
  `node --import <node_modules/tsx/dist/loader.mjs> <entry.ts>`. Do not go back to spawning
  `node_modules/tsx/dist/cli.mjs`: the CLI spawns the real process as a grandchild, so `SIGKILL` on
  the supervisor's child leaves an orphan holding the port, and Node never emits `close` while the
  grandchild holds the stdio pipes.
* **Restart on `exit`, not `close`.** `exit` fires when the process ends; `close` waits for the stdio
  pipes. A supervisor that only listens to `close` looks alive while its child is dead.
* **Health watchdog.** `GET /api/health` every 5s with a 4s timeout; 3 consecutive failures kill the
  child (SIGTERM, 10s grace, SIGKILL) and the normal restart path takes over. This is what catches a
  hung event loop, which a process-exit watcher can never see.
* **Backoff with a breaker that never stops.** 1s doubling to a 30s cap. More than 10 restarts inside
  5 minutes sets `state = "degraded"` but keeps retrying at the cap — the daemon must never give up.
  A health check after 60s of uptime clears the counter.
* **Resume detection.** A tick gap larger than 30s means the machine slept; the supervisor logs it,
  resets the health counter and probes immediately. The scheduler and the memory agent catch up on
  their own (see §6.18, §6.16).
* **Port reclaim.** Before spawning, any listener on the port is asked to stop. Lookup order is
  `lsof` → `ss` → `netstat` → `fuser` → `/proc/net/tcp` inode match (Linux). Minimal containers ship
  none of the tools, so the `/proc` fallback is required, not optional.
* **Single instance.** `.mythopus/daemon/supervisor.lock` is created with `wx` and stores
  `{pid, startedAt, root, owner}`. A lock whose pid is dead is replaced. `owner` is a random UUID per
  supervisor instance so two supervisors inside one process still exclude each other.
* **Status and heartbeat.** `status.json` is written atomically every second; `heartbeat` every
  second. Both are observability only: a failed write never stops the supervisor.
* **Logs.** `logs/server.log` (child stdout+stderr), `logs/supervisor.log`, `logs/boot.log`
  (detached start output), rotated at 5 MB with 4 files kept.
* **Boot service** (`service.ts`): systemd **user** unit with `Restart=always`,
  `StartLimitIntervalSec=0`, `KillMode=mixed` plus `loginctl enable-linger`; launchd agent with
  `RunAtLoad` + `KeepAlive`; on Windows a `schtasks` logon task running a `.cmd` wrapper that loops the
  supervisor. `install` stops a manually started supervisor first (otherwise the service would lose
  the lock), and refuses with an explanation when no service manager exists instead of half-installing.
* **Sleep.** `install` enables inhibition by default (`systemd-inhibit` on Linux, `caffeinate` on
  macOS); `start` does not unless `--inhibit-sleep` is passed. Windows has no per-process equivalent
  and is reported as unsupported. A closed laptop lid still sleeps the machine — say so, never
  pretend otherwise.
* **CLI** (`cli.ts`): `start` (detached, waits for *its own* supervisor to own the lock **and** the
  port — a foreign server answering `/api/health` must not look like success), `stop` (supervisor,
  then child, `--force` also frees the port), `restart`, `status` (`--json`), `logs`
  (`--supervisor`, `--boot`, `--lines`, `--follow`), `run` (foreground, used by the service),
  `install` (`--print` to preview the unit), `uninstall`, `doctor`.
* **Root/port resolution.** `--root`/`--port` → `MYTHOPUS_ROOT`/`PORT` → the port recorded in
  `status.json` → `1000`, so `status`/`logs`/`stop` need no flags after a start.
* **Never widen this.** The daemon only supervises; it does not add network listeners, does not run
  privileged operations, and never edits the app's data.

### 6.20 ACP client: external agents (`src/acpclient/`)

Mythopus is an ACP **agent** in §6.13. This is the other direction: Mythopus is an ACP **client**, so the
main agent can hand work to Claude Code, Codex, Gemini CLI, OpenCode and any other ACP-compatible agent
that runs on the user's machine. Each external agent stays its own program with its own login, model and
billing; Mythopus only speaks the protocol over its stdio.

* **Storage** (SQLite, `src/db/schema.ts`): `acp_agents` (id, name, command, args JSON, env JSON, cwd,
  website, logo_url, description, preset_id, status, status_message, agent_version, protocol_version),
  `acp_sessions` (`session_id` + `agent_id` → `acp_session_id`, `cwd`; the chat's conversation with that
  agent) and `acp_runs` / `acp_events` (the same append-only event log contract as a sub-agent run).
  A run's final text is written to `.mythopus/acp-agents/output/<agent>/<run-id>.md`.
* **Catalogue** (`presets.ts`): 15 ready agents — Claude Code, Codex, Gemini CLI, OpenCode, GitHub Copilot
  CLI, Kiro CLI, Kimi CLI, Augment Code, Junie, Mistral Vibe, Poolside, OpenHands, Pi, Grok Build, Qoder —
  each with `command`, `args`, `website`, a favicon `logoUrl`, a one-line description and the sign-in
  requirement. One click saves the row and starts the process; the same catalogue feeds the tool output.
  Do not invent commands: a preset must be a real, published ACP entry point.
* **Connection** (`connection.ts`): `spawn(command, args, {cwd, env: {...process.env, ...spec.env}})`, then
  `ndJsonStream(child.stdout, child.stdin)` and `initialize` with
  `clientCapabilities.fs.{readTextFile,writeTextFile}`. It answers the agent's own client requests:
  `fs/read_text_file`, `fs/write_text_file` and `session/request_permission`. Permission requests are
  auto-approved (`allow_always` → `allow_once` → any allow option) because there is no dialog to show and
  the user connected this agent to let it work; a request with no allow option is cancelled. stderr is
  kept in an 8 kB tail and is appended to connect/prompt failures so the user sees the real reason.
* **Sessions per chat**: `(chat session id, agent id)` → one ACP session, created with the chat's
  workspace as `cwd` and reused for every later call in that chat, so the external agent keeps its
  context. A workspace change or `start_new_acp_agent_session` discards it.
* **Runs** (`run.ts` + `manager.ts`): a run copies the sub-agent buffer contract exactly — monotonic seq,
  RAM buffer, 16 ms delta coalescing, 2 s flush, snapshot merges persisted rows with the tail through
  `withPendingTail()`. `session/update` notifications map to the normal events: `agent_message_chunk` →
  `message_start`/`text_delta`, `agent_thought_chunk` → `reasoning_delta`, `tool_call` →
  `tool_call` (+ `tool_call_update` → progress and `tool_result`), `plan` → ignored, so the chat panel
  renders an external agent with the normal `MessageList`.
* **One turn per (chat, agent)**: a `Mutex` serialises turns; a message that arrives while the agent is
  busy is cancelled and re-sent by `interrupt()`, which is what "stop that and do this instead" means for
  a CLI agent.
* **Foreground vs background**: `wait_for_output: true` resolves with the final assistant text (the tool
  result), `false` returns immediately with `run_id` + the output path and publishes `acp_run` on
  `/api/ws` when it finishes.
* **Events**: `acp_run` (`toolCallId`, `runId`, `agent`, `logoUrl`, `website`) links a tool call to its
  live run, exactly like `subagent_run`; `stream.ts` sets `acpRunId`/`acpAgentName`/`acpAgentLogo` on the
  call, `Messages.tsx` renders an **Open** row plus a turn-level card — both show the agent's own mark
  through `AcpLogo` (favicon, initials as the fallback), never the generic ACP glyph — and the side
  panel's **ACP agents** tab streams the run through the same `SessionStream`
  (`eventsBase: "/api/acp-agents/runs"`). The logo travels in the event, so a refresh keeps it.
* **Sub-agents cannot use these connections**: all six tools are in `SUB_AGENT_BLOCKED_TOOLS`. Only the
  main agent may start another agent (same rule as the MCP/Composio management tools).
* **Settings → ACP agents** (`AcpAgentsSettings.tsx`): summary strip, search, connected-agent rows
  (status, version, command, connect/disconnect/edit/delete) and the logo catalogue with a Connect
  button per agent, plus a full custom form (name, command, args, env, cwd, website, logo, description).
  `?tab=acp-agents` deep-links to it. Styles: `styles/features/acp-agents.css`.

### 6.21 Voice: local speech with Piper (`src/voice/`)

Mythopus reads answers aloud with [Piper](https://github.com/OHF-Voice/piper1-gpl) (`piper-tts` on PyPI),
entirely on the user's machine. There is no cloud TTS, no key and no audio leaving the host.

* **Two ways to speak.** Every finished reply is narrated automatically (a `speech` event with
  `mode: "reply"`), and the agent can speak on demand through `generate_speech` (`mode: "tool"`, which also
  writes a `.wav` the user asked for). Both render as the same player at the end of the turn.
* **Never speak twice.** `Agent.react()` sets `spokeWithTool` when the model called `generate_speech`, and
  `narrate()` returns immediately in that case. `narrate()` is also skipped when the answer is empty, when
  the turn was aborted, and when the cleaned text is shorter than 40 characters.
* **Best effort.** `narrate()` wraps everything in try/catch and logs at debug: a missing voice, a stopped
  server, a busy port or an aborted turn must never turn a successful reply into a failed one. The tool
  path, by contrast, returns a real `fail()` so the model knows why nothing was spoken.
* **Feature gates.** `VoiceSettings.enabled` (default true) is the master switch: off means no narration,
  no `generate_speech` in `toolSpecs()` (`ToolSpecFeatures.speech`) and a one-line note in the settings UI.
  `autoPlay` only decides whether a clip starts by itself.
* **Where it is not available.** `AgentOptions.speech === false` for ACP editor sessions
  (`src/acp/app.ts`) and team agents (`src/teams/manager.ts`) — an editor has no player and a member's
  report is an internal message. `generate_speech` is in `SUB_AGENT_BLOCKED_TOOLS` and `ACP_BLOCKED_TOOLS`;
  `toolSpecs()` also hides it whenever Piper is not installed (`Agent.voiceReady()` → `isInstalled()`).
* **Install** (`installer.ts`): find `python3`/`python` (or `MYTHOPUS_PYTHON`), `ensurepip` if pip is
  missing, create a venv in `<datadir>/voice/env`, `pip install "piper-tts>=1.9,<2"`, then verify the
  import and record `env.json`. Debian images without `ensurepip` fall back to a `pip --target` folder on
  `PYTHONPATH`. Nothing is installed system-wide; uninstall is `rm -rf voice/env voice/site-packages`.
  A missing Python produces an actionable message, never a stack trace.
* **Server** (`server.ts` + `piper_server.py`): one managed process on `settings.port` (default 5180),
  speaking `POST /synthesize` and `GET /health` over stdlib `http.server`. It keeps one `PiperVoice`
  loaded per voice, and the script is copied out of the package on every start so an upgrade rewrites it.
  `ensure(port, voice)` reuses a live server, restarts it when the port changed, and otherwise spawns it;
  the child is killed on shutdown. The log tail is kept in memory and in `voice/piper.log`.
* **Voices** (`catalog.ts`): the catalogue is `voices.json` from the `rhasspy/piper-voices` repository,
  cached in `voice/voices.json` (24 h, `.mythopus/cache` fallback). Downloads stream to a `.part` file with
  progress (`voiceManager.downloadProgress`), then rename to `<id>.onnx` + `<id>.onnx.json`. `voiceExists()`
  validates the id and both files, so a half-downloaded voice is never selectable.
* **Selection.** `resolveVoice(explicit, settings)` picks the first candidate that exists: explicit →
  `MYTHOPUS_PIPER_VOICE` → `settings.voice` → first downloaded voice. The first download is persisted as
  the selection only when none is set (`init()` does the same), so downloading a voice never silently
  takes over an existing choice. `GET /api/voice` returns `settings.voice` already resolved, which is what
  the UI shows.
* **Text.** `speakableText()` (`speech.ts`) strips fences, tables, HTML, images, link targets and Markdown
  noise before speaking, collapses whitespace, and clips at `maxChars` on a word boundary. The tool speaks
  its `speech` argument verbatim.
* **Clips.** `storeAudio()` writes `speech_<id>.wav` under `voice/audio` and `pruneAudio()` keeps the
  newest 240 files and deletes anything older than a week (throttled to once a minute). `GET
  /api/voice/audio/:file` validates the name and uses `sendFile` so Range requests (seeking) work.
* **Events.** `speech` (§9) carries `id`, `mode`, `url`, `path`, `text`, `voice`, `durationMs`,
  `sizeBytes`, `autoPlay`, `toolCallId`. `materialize()` attaches clips to the turn's assistant message;
  `stream.ts` does the same live, deduped by `id`. **`materialize()` deliberately drops `autoPlay`**, so a
  refresh replays the card without starting playback; only a clip that arrives live may auto-play.
* **UI.** `SpeechCard.tsx` is the player (play/pause, seek, download, voice, filename) shown by
  `Messages.tsx` as `SpeechCards` after the final text, like the slide/design/artifact cards. Only the
  newest clip of a turn auto-plays. `VoiceSettings.tsx` is Settings → Voice (`?tab=voice`): status and
  install, the two switches, voice list with download/select/delete, a searchable catalogue with
  language/quality filters and a progress bar, *Test voice*, delivery sliders and the install log. Styles:
  `styles/features/voice.css`.
* **Settings keys** (settings table): `voice_enabled`, `voice_auto_speak`, `voice_name`, `voice_length_scale`,
  `voice_noise_scale`, `voice_noise_w_scale`, `voice_volume`, `voice_sentence_silence`, `voice_speaker_id`,
  `voice_port`, `voice_max_chars`.
* **`/api/ws`** publishes `voice` (throttled to 400 ms) on every install/download/settings change so the
  settings page and the chat rail stay in sync.

### 6.22 Channels: Telegram, WhatsApp, WeChat, Discord, Slack, webchat (`src/channels/`)

A channel is a transport in front of the normal session path: an inbound message maps a
`(channel, conversation)` pair to a session, runs the same `Agent`, and sends the final answer back.
SSE, the event log, the queue and context management are unchanged.

* **Storage** (SQLite): `channels` (id, kind, name, config JSON, workspace, agent, provider/model,
  enabled, status, status_message, timestamps), `channel_conversations` (`(channel_id, conversation_id)`
  → session_id, workspace, `last_delivered_seq`), `channel_state` (`(channel_id, key)` → value, used for
  Telegram offsets and Slack/Discord cursors) and `channel_outbox` (webchat delivery queue with a files
  JSON column). `sessions.channel_id` tags a chat and is exposed on `SessionSummary`.
* **Adapter contract** (`types.ts`): `start(ctx)`, `stop()`, `send(OutboundMessage)` and an optional
  `handleWebhook(WebhookRequest)`. `ChannelAdapterContext` gives `channel`, `signal`, `onMessage` and
  `setStatus`; `isWebhookAdapter` detects the optional method.
* **Manager** (`manager.ts`): `channelManager.init()` starts every enabled adapter; `connect` and
  `disconnect` own the lifecycle (deleting a channel disconnects it, then removes its rows and files).
  Adapter status is captured through a mutable holder so the status after `start()`/`stop()` is what
  gets persisted. `handleInbound` is the single entry point (text, files, commands). A `session_status` listener on `globalBus` calls `buildChannelDelivery()` on the snapshot
  and delivers only the final assistant text plus `speech` clips and `attach_files` records. `last_delivered_seq` makes delivery idempotent,
  so a reconnect or a duplicated status event cannot send an answer twice. A message that arrives while
  the session is running is queued and the adapter is told
  `A task is running right now. Your message is queued (N pending)…`; `/stop` aborts the run.
* **Commands** never reach the model: `/new`, `/stop`, `/status`, `/files`, `/rename`, `/workspace`,
  `/archive`, `/help`. They are answered through the same adapter. The configured welcome text is sent
  only on a conversation's **first** inbound message, before any session is created.
* **Attachments**: inbound files are written to `.mythopus/uploads/<sessionId>/` and passed as
  `Attachment[]` to `manager.start`. Outbound files are copied under
  `<datadir>/channels/<kind>/<channelId>/<conversation>/<fileId>-<name>`; webchat serves them from
  `/api/channels/webchat/:id/files/:fileId`. Each adapter enforces its platform limit and uploads with
  its native API.
* **Channel sessions**: `AgentOptions.channel` is true when `session.channelId` is set.
  `toolSpecs(..., { channel: true })` removes the UI-only tools listed in `src/channels/blocked.ts`
  (`ask_question_to_user`, `ask_for_something`, `submit_plan`, artifact/slide/design presenters,
  `embed_url`, Composio/MCP/team connect helpers), `Agent.run()` appends `CHANNEL_PROMPT_SECTION`
  (`src/channels/prompt.ts`) and skips the generative-UI prompt. `attach_files`, `generate_speech`,
  files, shell, search, memory and schedule tools stay.
* **Catalog** (`catalog.ts`) is the single source for the UI form, required fields, secrets, transport
  and setup guide. `missingChannelFields()` validates a draft before connect.
* **Adapters**:
  - `telegram.ts` — Bot API long polling (`getUpdates` with an offset in `channel_state`), `getMe`
    validation, `allowedChats`, `getFile` download, `sendMessage` (4096 split) and
    `sendDocument`/`sendAudio`/`sendPhoto`. `MYTHOPUS_TELEGRAM_API` overrides the API base for tests.
  - `discord.ts` — REST polling of one channel with an `after` cursor, bot self/other-bot filtering,
    attachment download, `POST /channels/:id/messages` with `allowed_mentions: {parse: []}` and
    multipart upload. `MYTHOPUS_DISCORD_API`.
  - `slack.ts` — `auth.test`, `conversations.history` polling with a `ts` cursor, `chat.postMessage`
    (4000 split) and the files v2 upload flow. `MYTHOPUS_SLACK_API`.
  - `whatsapp.ts` — Cloud API webhook (GET verification, POST messages with `X-Hub-Signature-256` when
    `appSecret` is set), Graph media download, text/media send. `MYTHOPUS_WHATSAPP_API`.
  - `wechat.ts` — Official Account webhook (signature `sha1(sort(token, timestamp, nonce))`, XML parse),
    access-token cache, media download and customer-service send (1500 split), plaintext mode only.
    `MYTHOPUS_WECHAT_API`.
  - `webchat.ts` — no external API: `send` appends to `channel_outbox` and copies files under
    `channels/webchat/<channel>/<conversation>/`. The widget (`widget.ts`) is one dependency-free HTML
    page with its own conversation id in `localStorage`.
* **Routes** (`src/server/routes/channels.ts`): `channelsRouter` for the app and
  `channelWebhooksRouter` for public endpoints. The webhook router is mounted **before**
  `express.json` because WhatsApp HMAC and WeChat XML need the raw body; it applies its own
  `express.raw({limit:"1mb"})` and `express.urlencoded`.
* **Security**: secrets are write-only (`publicChannel` masks every catalog `secret` field), the
  webchat widget URL is a capability, WhatsApp verifies the HMAC, WeChat verifies every request, and
  adapters only act on messages that arrive after they connect. Nothing is exposed publicly unless the
  user creates a WhatsApp/WeChat webhook or shares a webchat link.
* **UI**: `/channels` (`pages/Channels.tsx`) lists cards with status, conversations, widget/webhook
  links and actions (Open widget, Copy link, Disconnect, Test for non-webchat kinds, Configure, Guide,
  Delete), plus the catalogue dialog and the per-kind setup guide. Each card and catalogue tile shows the
  channel's real mark through `ChannelLogo.tsx` → `GET /api/channels/logos/:kind`: the backend
  (`src/channels/logo.ts`) fetches the brand's own favicon (Google's favicon resolver as the second
  attempt), caches the bytes in `.mythopus/cache/channel-logos/` for 7 days, and the UI falls back to the
  per-kind glyph; the built-in webchat shows the Mythopus mark. The rail button is in `Sidebar.tsx`;
  styles live in `features/channels.css`. `docs/channels.md` is the platform-by-platform setup guide.

### 6.23 Provider retries (`src/retry/`)

Every model request goes through `streamWithRetry()` instead of calling `streamWithDegradation()`
directly. One policy therefore covers the main agent, custom agents, sub-agents, the memory agent,
context compaction and every team member, leader and CEO.

* **Schedule.** `DEFAULT_RETRY_DELAYS_SECONDS = [5,10,15,25,30,60,120]`; `retryDelayMs(attempt, delays)`
  is 1-based and repeats the final delay forever. `maxAttempts = 0` (the default) means retry until the
  request succeeds or the run is aborted; a positive value caps the attempts (UI maximum 100).
* **Settings.** `retry_enabled` (true), `retry_classify_errors` (true), `retry_delays_seconds`
  (JSON array, 1–20 entries, each 1–86400 seconds) and `retry_max_attempts` (0–100) live in the
  `settings` table. `loadRetrySettings()` reads them per model call; invalid stored values fall back to
  the defaults instead of breaking requests. `normalizeRetrySettings()` accepts both camelCase and the
  stored snake_case keys.
* **Classification.** `classifyProviderError()` maps an error to `network | timeout | rate_limit |
  server | auth | invalid_request | context_length | quota | aborted | unknown`. `aborted` is never
  retried; `auth`, `invalid_request` and `context_length` are permanent and are not retried while
  classification is on. Network errors, timeouts, 408/409/425/429/5xx, 402 quota and unknown errors are
  transient. With classification off, every error except an abort is retried.
* **Abort.** `sleepAbortable()` rejects with `AbortError` the moment `session.controller.signal` aborts,
  so Stop cancels both the in-flight request and the wait. `streamWithRetry` rethrows an abort instead of
  classifying it.
* **Partial output.** When an attempt already yielded text/reasoning/tool calls, the wrapper yields
  `{type:"retry_notice", discardPartial:true}` before sleeping. `Agent.react()`, the sub-agent runner,
  the memory agent and the compaction agent then close the partial assistant message with
  `message_end {finishReason:"retry"}`, allocate a new `messageId`, and clear their accumulated text and
  tool calls. `materialize()` / `eventsToConversation()` mark the old message `superseded` / drop it, so
  a partial answer never reaches the next request or the transcript.
* **Streaming contract.** `StreamChunk` gains `retry_notice` (not a provider chunk). Consumers must
  handle it before `text`/`reasoning`/`tool_call`; every other chunk passes through unchanged.
* **Events.** `provider_retry` (`retryId`, `messageId`, `attempt`, `delayMs`, `errorClass`, `message`,
  `discardPartial`) is stored in the event log. `retryId` groups every attempt of one model request.
  `materialize()` attaches each attempt to its assistant message (`MessageView.retries`), so the history
  survives a refresh even when the failed message was superseded by partial-output discard.
  `RetryTracker` (`src/session/retryState.ts`) replays the same events for the live wait:
  `RetryStateView = { active: RetryNotice | null, attempts: RetryAttempt[] }`. A session, sub-agent run,
  context run, memory run and team chat all carry a tracker; their snapshots include `retry`.
  `SessionStream.retryNotice` holds the live notice, clears it on the next text/reasoning/tool call,
  `message_end` (except `finishReason:"retry"`), `error` or a non-running status, and keeps
  `retryHistory`. The live UI is one compact strip above the composer (`RetryComposerStatus`): attempt,
  error class and live countdown; clicking the strip opens a popover with the provider message and every
  earlier attempt, and Stop stays on the strip. There is deliberately no retry card in the transcript —
  the turn only keeps a quiet `Recovered after N retries` / `N retries failed` / `Stopped after N retries`
  line with Details once the turn is no longer active. The strip is `role="status"`; the countdown is
  decorative and reduced-motion safe.
* **Tests.** `src/retry/retry.test.ts` covers normalization, the classification table, the schedule,
  success after retries, permanent-error stop, classification off, disabled retries, partial discard,
  abort during the wait and unlimited attempts. No mocks: a scripted `streamFactory` exercises the real
  wrapper.

### 6.24 Provider failover (`src/failover/`)

A model request survives a dead provider or model by moving to the next candidate in a chain.
The retry layer owns the hand-off (`streamWithRetry`), the failover layer owns the chain.

* **Two chain sources.** A chat can select a **combo** (`sessions.combo_id`) — a named ordered
  provider/model list — otherwise the active provider/model is tried first and the global
  **fallback chain** follows. A combo replaces the normal chain; it is not appended to it.
* **Storage.** The `settings` table holds `failover_fallbacks`, `failover_combos` (JSON) and
  `failover_resilience` (JSON array of failures); `default_combo` is the combo new chats inherit.
  `src/failover/store.ts` caches the config in memory, invalidates on every write, and serialises
  resilience writes through one promise chain.
* **Build.** `buildFailoverState(provider, model, comboId)` resolves every entry, drops missing or
  incomplete models, dedupes, and skips quarantined candidates while at least one healthy candidate
  remains. If everything is quarantined it uses the whole chain, so the app can never be locked out.
  The selected model is always available even when a stale entry no longer resolves.
* **Cooldown.** A failed candidate is skipped for `PROVIDER_COOLDOWN_MS` (5 minutes); a successful
  request clears it immediately. The count only accumulates inside the window, so a recovered
  provider starts at 1 on its next failure. Settings → Failover lists cooling entries and can reset
  one or all of them.
* **Hand-off.** `streamWithRetry` yields `provider_active` once per model call when a combo or
  fallback chain is active, then on a failure marks the candidate and moves to the next one,
  yielding `provider_failover` (`discardPartial` when output was already produced) and resetting the
  retry counter. A discarded partial answer is marked `superseded` in the transcript and is never
  added to the next request (`eventsToConversation()` clears it). Retries only start after the last
  candidate fails. An abort is never failed over.
* **Candidate adaptation.** Each attempt uses the candidate's own provider, model, output limit and
  reasoning effort. A text-only candidate receives the conversation without `image_url` parts and
  without the `read_image` tool, so a vision request can fall back to a text model instead of
  failing with a 400. The original message list is never mutated.
* **Where it applies.** `sessionManager.resolveOptions()`, the team runtime and ACP runtime build
  the state; the main agent, custom agents, sub-agents, the memory agent, context compaction and
  every team member/leader/CEO pass it to `streamWithRetry`. ACP sessions use the default combo and
  clone the cursor per session; each sub-agent run also gets its own clone, so parallel runs never
  advance each other's chain.
* **Deleting a combo** clears `default_combo` and every `sessions.combo_id` that referenced it;
  `resolveOptions()` also self-heals a stale id on the next run.
* **Events.** `provider_active` / `provider_failover` are stored in the event log and replayed by
  `RetryTracker` into `RetryStateView.failover`. `SessionStream.failover` drives the composer strip
  (combo/fallback name, active provider/model, failover count); the composer model chip and context
  dashboard show the active candidate, and picking a model clears the combo. Settings → Failover
  owns the global chain, combos, default combo and provider health.
* **Tests.** `src/failover/failover.test.ts` uses a real temp SQLite database: normalization,
  combo ordering, fallback ordering, quarantine skip, cooldown expiry and default-combo
  inheritance/model override. `src/retry/retry.test.ts` covers the hand-off, cursor persistence, partial discard
  and text-only candidate adaptation; `src/session/events.test.ts` covers the discarded partial in
  replay; `src/session/retryState.test.ts` covers event replay.

### 6.25 Task modes and user-created modes (`src/agents/taskModes.ts`, `src/modes/`)

Every chat runs in one of four task modes, chosen in the prompt box. A **mode** is an instruction set
plus the custom agent that should run with it. Eleven modes ship built in; users can create their own,
edit or delete any mode, and pin one.

* **Task modes.** `TaskMode = "default" | "plan" | "ask" | "swarm"` (`src/agents/taskModes.ts`).
  `normalizeTaskMode()` maps anything unknown to `default`. The expanded per-mode contracts live in
  `src/agents/prompt/task-modes.md`, split by `<!-- mode:default|plan|ask|swarm -->` markers. `taskModeSection()`
  reads and caches that file, extracts the active section, and appends it to the system prompt after the
  base/custom-agent prompt and before the team/channel/UI sections. The foundation has a short
  `## Task modes` overview (§3), but the appended section is the controlling contract. A missing file logs a
  warning and falls back to a minimal built-in section (`SWARM_FALLBACK` is exported so the test can
  check the swarm one).
  - `default` — normal execution.
  - `plan` — explore with read-only tools, write a comprehensive plan (goal, assumptions, files,
    ordered steps, risks, verification), record it with `todo_write`, use `submit_plan` when the change
    is large or risky, then execute.
  - `ask` — `Agent.react()` passes `tools: []` to every model call and `executeCalls()` refuses any
    tool call, so the model cannot inspect or mutate the machine even if it tries. The prompt tells it
    not to claim otherwise.
  - `swarm` — a hard delegation contract: the agent is the orchestrator and must split the task into
    independent units, `list_sub_agents`, `create_sub_agent` for every missing role, then dispatch one
    `call_sub_agents` entry per unit in parallel, each with its own absolute output path. It verifies
    the outputs, re-delegates failures once, and reports a ledger. The prompt names the 100-websites
    fan-out as the reference case, sizes batches to the provider (8–12 concurrent first), and forbids
    doing the units itself or calling an agent that is not in the roster. Because a custom agent's
    allow-list could remove the three tools, `Agent.allowedToolsFor()` unions `SWARM_TOOLS`
    (`list_sub_agents`, `create_sub_agent`, `call_sub_agents`) back in whenever the mode is swarm.
  - **Each section is a working manual, not a paragraph** (6.5k / 8.3k / 5.1k / 10.3k chars for
    default / plan / ask / swarm). `default` runs a seven-step loop (restate the outcome, find the owner
    of the behaviour, read before writing, plan just enough, act in verifiable steps, run the project's
    gates, report), then maps each job to the tool that does it (`glob`/`grep`/`astgrep`/`lsp` to locate,
    `file_read`/`read_image` to read, `file_write`/`str_replace`/`apply_patch` to write, `shall_tool` to
    run, the search and scrape tools to research, `memory_search`/`knowledge_search` for what the user
    already decided, the artifact/design/slide tools to deliver). `plan` is five phases (Discover, Write
    the plan, Record, Execute, Verify and report) with acceptance criteria as observable statements, a
    rejected alternative, a rollback per risky step and a "plan that passes review" checklist. `ask`
    answers conclusion-first and separates stable knowledge from version-dependent guesses from
    inferences, labels every snippet as unverified, and offers the mode switch once. `swarm` adds a
    Phase 5 ledger, per-batch verification with `glob`/`grep`/`shall_tool` and `agent-browser` /
    `playwright-cli`, and a token-budget rule.
  - **Every section names real built-in skills** under `## Skills to read first` (default, plan, swarm —
    Ask has no tools, so it names skills as advice instead) with the instruction to `list_skills` then
    `file_read` their `SKILL.md`: TDD, systematic-debugging, verification-before-completion, the
    code-review pair, writing/executing-plans, brainstorming, worktrees, webapp-testing, the browser
    skills, frontend/apple/animation design, perfect-docs, skill authoring, and for swarm
    dispatching-parallel-agents and subagent-driven-development. `taskModes.test.ts` parses that section
    and fails on any slug that is not in `src/skills/builtins.ts`.
* **Storage.** `.mythopus/modes/modes.json` is a versioned registry (`{version, updatedAt, modes,
  builtinSeededAt, builtinCatalogVersion}`) with `{id, name, description, instructions, agent, icon,
  iconColor, temperature, reasoningEffort, providerId, modelId, taskMode, permissionModeId, pinned,
  builtin?, createdAt, updatedAt}`.
  `src/modes/store.ts` validates names/instructions/icons, requires an existing custom agent, rejects
  duplicate names case-insensitively, and keeps at most one pinned mode. `listModes()` sorts pinned first,
  then by creation.
* **Built-in modes** (`src/modes/builtins.ts`). Eleven ordinary records ship with the app, each pairing a
  working contract with the built-in custom agent that carries the persona:

  | Mode | Agent | Icon | Icon colour | Contract |
  | --- | --- | --- | --- | --- |
  | Code | `coding-agent` | `code` | `#4E63E8` | end-to-end coding with tests and the real checks |
  | Mobile app | `mobile-dev` | `smartphone` | `#0F7AB8` | iOS + Android delivery and a runbook |
  | Game dev | `game-dev` | `gamepad-2` | `#7A57E8` | 2D/3D games: loop first, then feel |
  | Design | `designer` | `palette` | `#C63C8C` | human, hand-crafted interfaces, no template defaults |
  | Slides | `slides` | `presentation` | `#C2410C` | decks with a spine and speaker notes |
  | Research | `research-agent` | `telescope` | `#128A80` | long sourced research with a ledger and a dataset |
  | Write | `writer` | `pen-line` | `#2F7D4A` | prose that sounds human |
  | Sheets | `sheets` | `table` | `#6C7A10` | spreadsheets with live formulas and tie-out checks |
  | Data analysis | `data-analysis-agent` | `chart-column` | `#0D83A6` | end-to-end analysis with reproducible scripts |
  | Lead generator | `lead-generator` | `target` | `#A16207` | sourced, scored, deduped lead lists |
  | Marketing | `marketing-agent` | `megaphone` | `#C23B2E` | positioning → assets → experiment → measurement |

  Seeding is **versioned** (`BUILTIN_MODES_CATALOG_VERSION` compared with `builtinCatalogVersion` in
  `ensureModeStore()`): a mismatch prunes built-in modes that left the catalogue and seeds the missing
  ones, while a name that already exists — built-in or user-created — is never replaced, and an edited
  built-in keeps its instructions. A bump also **refreshes the text** of built-ins the user never touched
  (`alignBuiltinInstructionsUnlocked`): the seeder stamps `builtinInstructionsRevision` and
  `builtinSyncedAt` on every record it writes and leaves `updatedAt` alone, so a record whose `updatedAt`
  is still at that marker is "ours" and gets the new contract, while one the user edited (any `updateMode`
  bumps `updatedAt`) keeps its text for good — the same non-destructive rule the colour, pin and avatar
  alignments follow. It runs **before** the colour pass, because colouring a record bumps `updatedAt`.
  Once the versions match, a deleted built-in stays deleted. Seeding never validates the agent: a built-in
  must survive its agent being deleted so the UI can explain it. The mode's agent name must exist in
  `src/customagents/builtins.ts`, and the icon must be a real `lucide-react/dynamic` name; bump the
  version whenever the catalogue changes.
* **The contract shape.** Every built-in instruction set is a working manual, not a blurb, and all eleven
  share one shape so the model recognises it and a user can compare modes: the standard the discipline is
  judged by, `### Before you start`, `### The work` (ordered), `### Skills to read first`,
  `### Gates`, `### Deliver`, `### Disqualifying shortcuts`. Each runs 3.6k–6.7k characters.
  `### Skills to read first` names **real built-in skills by exact slug** with the instruction to call
  `list_skills` and `file_read` their `SKILL.md` — that is how a mode reaches the 47-skill catalogue, and
  why the contract names skills instead of restating them. `modes.test.ts` enforces the shape, the section
  order, a minimum length, at least three skill references per mode, and that every referenced slug exists
  in `src/skills/builtins.ts` (a stale name is worse than no name: the agent cannot find it). Contracts
  never restate the base system prompt (paths, tool mechanics, memory, artifacts, slides) and never
  override a task mode — a contract adds professional judgement, it cannot re-enable tools in Ask mode or
  waive Plan-first.
* **Icon colours.** Every built-in mode ships an `iconColor`, applied as `currentColor` by `ModeIcon`
  (so it tints the Lucide glyph, a single-colour SVG or the placeholder mark). The eleven colours are
  distinct mid tones chosen to say what the mode is about (code indigo, mobile sky, games violet, design
  rose, slides orange, research teal, writing green, sheets olive, data cyan, leads amber, marketing
  red). Each one clears **3.5:1** against `#000`, `#121212` and `#ffffff`, so a single hex works on all
  80 palettes without a per-theme variant — `modes.test.ts` enforces the floor and the uniqueness, and
  the colour must never be a neon, a gradient or white. An empty `iconColor` stays the adaptive default
  (`--mode-icon-ink`), which is what a user gets by clearing the picker, and the Home chip keeps its
  active bar and label in theme ink so colour is the only variable. A catalogue version bump also runs
  `alignBuiltinColorsUnlocked()`: it fills the colour into built-in modes whose record is still untouched
  (`updatedAt === createdAt`), and never overwrites a colour a user picked or cleared.
* **Materials rule (global).** A mode is only usable while its materials exist: the **custom agent
  record** and that agent's **system-prompt file** (non-empty). `toViews()` checks both for every mode —
  built-in or user-created — and returns `agentAvailable`, `promptAvailable`, `available` and
  `missingMaterials` (human-readable reasons). An unavailable mode is **hidden from the Home prompt box**
  (and never activated by `sessionManager.create/update`, which treat `available: false` as "no mode"),
  but the record stays listed in Settings → Modes with a red warning card, a `hidden` badge and the exact
  reason, so the user can restore the agent or repoint the mode. Restoring the agent or its prompt file
  makes the mode usable again with no migration. `resolveOptions()` keeps the existing behaviour for a
  chat that was already running the mode (self-heals a deleted mode, keeps the instructions, drops the
  missing agent); `modelAvailable` stays a non-fatal warning because a missing pinned model is skipped.
  `permissionModeAvailable` is also a non-fatal warning: a mode whose pinned permission mode was deleted
  stays usable and falls back to the built-in `ask` on activation.
* **Per-mode model settings.** A mode can pin the sampling `temperature` (0–2, rounded to two decimals),
  the `reasoningEffort` (any single provider token ≤64 chars) and a `providerId` + `modelId` pair used by a
  chat running that mode. `null` means "follow Settings → Preferences" (and, for the pair, the chat's own
  model), and an effort of `default` is stored as `null` because it is the global value, not an override.
  `applyModeModelSettings()` in `src/modes/types.ts` merges temperature/effort over the globals, and
  `sessionManager.resolveOptions()` calls it — the provider gate still wins, so a provider without
  reasoning support gets `null` even when the mode asks for an effort. Sub-agent runs keep resolving
  their own settings from the globals.
  The provider+model pair is validated on write (`validateModelSettings()` in `src/modes/store.ts`): both
  or neither, the provider must exist and be connected (a built-in that `requiresKey` needs its API key),
  the model must be listed for it and carry `contextWindow`/`maxOutput`/`vision`, otherwise the mode is
  rejected with an actionable message. `ModeView.modelAvailable` is false once the model disappears.
* **Per-mode permission mode.** A mode can pin a **permission mode** (`permissionModeId`, a row from
  `src/permissions/`), so activating it also decides which tool calls need a human "yes". `null` keeps
  the chat's own permission mode. The id is validated on write (`validatePermissionModeId()` in
  `src/modes/store.ts`: it must exist, built-in or custom, otherwise the mode is rejected) and stored
  as-is, because the permission mode may be deleted afterwards: `toViews()` then reports
  `permissionModeAvailable: false` and Settings → Modes shows a `permission mode missing` badge, while
  the mode itself stays usable. Activation never reaches for a quieter mode in that case —
  `resolvePermissionMode()` falls back to the built-in `ask`, so a deleted guard cannot silently become
  "full". This is a mode preference, not a material: unlike a missing agent it never hides the mode.
* **Activation applies the preset.** `sessionManager.create()` / `update()` write the mode's `taskMode`
  into `sessions.task_mode`, its provider/model into `sessions.provider_id` / `model_id` (clearing
  `combo_id` and recomputing `context_window`) and, when it pins one, its permission mode into
  `sessions.permission_mode` (invalidating the session's permission gate so the next call re-reads it),
  so the composer chip, the permission picker, the context dashboard and failover all see what the chat
  actually runs. An explicit `permissionMode` in the same create/patch request wins over the mode, and a
  later manual pick in the chat also wins, because the mode's value is written once, at activation. A
  pair that no longer resolves is skipped.
* **Model picker.** `ModeModelPicker.tsx` is a searchable provider → model list in a portal: only
  connected providers (`enabled` and either keyless/local or holding a key) are fetched, grouped by
  provider, filtered by one search field that matches provider names and model ids/names, with arrow keys,
  Enter and Escape. The trigger reuses `.select-trigger`; the panel is `.mode-model-panel` in
  `features/modes.css`.
* **Icon.** `icon` is a tagged string validated by `src/modes/icon.ts`: `""` (no icon),
  `lucide:<kebab-name>`, `svg:<markup>` (pasted or uploaded SVG) or `img:<data url>` (uploaded raster,
  under 100 KB). SVG is rejected when it contains script, style, embedded objects, external references or
  `on*` handlers — the backend validates on write and the browser sanitizes again in `ModeIcon.tsx`
  (the registry is a plain file the agent can edit). `iconColor` is a hex/rgb()/named CSS colour, or
  empty for the **adaptive default**: `--mode-icon-ink`, white on dark and black on light. White
  (`white`, `#fff`, `#ffffff`, `rgb(255,255,255)`) and the aliases `auto`/`default`/`theme` are
  normalized to that empty value, because white ink was the old hardcoded default and disappears on the
  light background. The colour is applied as `currentColor`, so Lucide glyphs, `currentColor` SVGs and
  single-colour pasted SVGs all follow it.
* **Activation.** `POST /api/sessions` accepts `taskMode` and `modeId`; `PATCH /api/sessions/:id`
  accepts both. `sessionManager.create/update` stores them, sets `custom_agent` to the mode's agent,
  and clears it when the mode is removed and still owns that agent. `resolveOptions()` re-reads the mode
  each run, self-heals a stale `mode_id`, and passes `taskMode` + `mode` to `Agent`.
* **Instructions.** On the first user turn after a mode becomes active, `Agent.run()` emits a
  `mode_context` event and appends the mode block to that user message. `AgentSession.modeContextId`
  prevents repeating it until the mode changes; it is reset on clear/abort recovery. `eventsToConversation()`
  re-appends the block on replay/retry, so the summary agent and a retry see the same input.
* **UI.** `PromptBox.tsx` has the task-mode chip (Default / Plan first / Ask / Swarm) and, on Home only,
  an inline mode row under the prompt box (`modesRow` is false in a chat): each mode is a borderless
  button with its icon above the name (white, `--mode-name`), and the row scrolls horizontally when the
  modes outgrow the box. Mode icons are always drawn at full ink (`--mode-icon-ink`, white on dark, black
  on light — never dimmed with `opacity`), so the active mode is marked by a 2px bar under its name
  instead. Selecting a mode shows a `.mode-badge` pill in the composer's action row, immediately left of
  the voice button, and activates its agent; the badge reuses the version pill from
  `styles/components/badge.css` (same frosted accent tint and `--info-text` ink, which is `#9bd9fe` dark /
  `#14539a` light), draws the mode glyph in that same ink and clears the mode when clicked. A chat
  therefore shows only that badge, never the row. Settings → **Modes**
  (`ModesSettings.tsx`) creates, edits, deletes and pins modes. Its editor carries a **Permission mode**
  select next to the task-mode one (options from `GET /api/permissions`; an empty value keeps the chat's
  own) and `ModeIconPicker.tsx` offers the
  searchable full Lucide catalogue (`lucide-react/dynamic`, one lazy chunk per icon), SVG paste, an
  upload and the colour row — a selected **Default** (theme ink) pill plus eight preset dots;
  `features/modes.css` owns every surface. Home passes only `available` modes to the prompt box, so a
  mode whose materials are gone never appears there. Settings → Modes lists **every** mode (so a broken
  one is fixable): each row shows a `built-in` badge when applicable and, for an unavailable mode, a red
  `unavailable` badge plus the missing-material reason, and the section opens with a red `role="alert"`
  card (`mode-missing-card`) titled "N mode(s) unavailable" that names each one and links to Custom agents. The `.badge.danger`
  variant lives in `features/providers.css` next to `.badge.warn`.
* **API.** `GET /api/modes`, `POST /api/modes`, `PATCH /api/modes/:id`, `DELETE /api/modes/:id`;
  `POST /api/sessions` and `PATCH /api/sessions/:id` accept `taskMode` / `modeId`. `GET /api/modes`
  returns every mode with `builtin`, `agentAvailable`, `promptAvailable`, `modelAvailable`,
  `permissionModeAvailable`, `available` and `missingMaterials`; the UI decides what to hide from the
  prompt box.
* **Tests.** `src/modes/modes.test.ts` (CRUD, pinning, validation, built-in seeding, version re-seed,
  material availability for a deleted agent / empty / missing prompt, the pinned permission mode
  including a deleted one, session activation, replay) and
  `src/agents/taskModes.test.ts` (normalization, the three sections, and that the expanded markdown is
  actually loaded).

### 6.26 Profiles (`src/profiles/`)

A profile is a separate application state inside one installation. It is not a user account and not a
sandbox: it gives every profile its own database, providers, keys, memory, skills, artifacts and drafts,
so starting a new profile behaves like a fresh Mythopus start.

* **Storage.** The registry is `<datadir.basePath>/profiles.json`; the selected id is
  `<datadir.basePath>/active-profile`; logos are `<datadir.basePath>/profile-assets/<id>/logo.<ext>`.
  The default profile maps to the base datadir itself, so an existing install keeps its data with no
  migration. Any other profile gets `<datadir.basePath>/profiles/<id>/` and an empty database.
* **Resolution.** `src/datadir/index.ts` reads `MYTHOPUS_PROFILE` (internal override), then the active
  marker, and falls back to `default` when the marker is missing, malformed or points at a deleted
  profile. Every path in `datadir` is derived from that decision before any store opens, which is why a
  switch needs a process restart.
* **Records.** `{id, name, description, logo, createdAt, updatedAt}`. `name` is required, trimmed,
  ≤60 chars and unique case-insensitively. `description` is optional, ≤300 chars. `logo` is a file name
  inside the profile's asset folder. Ids are 16-character `[a-z0-9]` values from `newSessionId(16)`, and
  the built-in `default` cannot be deleted.
* **Logos are generated, not bundled.** `src/profiles/identicon.ts` renders a GitHub-style identicon from
  a seed: SHA-256 decides a 5×5 block grid (three generated columns, mirrored onto the other two, topped
  up to ≥5 blocks so a logo is never nearly empty) and the hue/saturation/lightness. The PNG is encoded by
  hand (IHDR/IDAT/IEND + the CRC32 from `src/storage/zip.ts`) with `node:zlib`, so there is no image
  dependency and boot does not pay for one. `generateIdenticon(seed, size)` is deterministic — the same
  seed always produces the same bytes — and `randomLogoSeed()` returns 16 hex characters.
  `POST /api/profiles` / `PATCH /api/profiles/:id` accept `logoSeed` (a generated logo) **or** `logo` (an
  uploaded PNG/JPEG/WebP/GIF data URL up to 2 MB); `resolveLogoInput()` writes whichever arrives, and an
  upload wins when both are sent. Every profile therefore has a logo the system produced or the user chose.
* **Boot.** `ensureStoreUnlocked()` creates the default profile and, when its logo file is missing,
  generates one from a random seed and logs it. A logo the user picked is never replaced; a deleted logo
  file is regenerated instead of leaving a broken image.
* **API.** `GET /api/profiles`, `GET /api/profiles/logos?count=`, `GET /api/profiles/logos/:seed.png`,
  `POST /api/profiles`, `PATCH /api/profiles/:id`, `POST /api/profiles/:id/activate`,
  `DELETE /api/profiles/:id`, `GET /api/profiles/:id/logo`. The `logos` endpoints are what the picker
  scrolls: the list returns fresh random seeds (24 by default, 60 max) and each seed is rendered on
  demand with a one-year immutable cache header, so the browser keeps a thumbnail without a request.
  `ProfileDialog.tsx` shows that grid: scrolling to the bottom appends the next batch, Shuffle replaces
  it, and a fill guard appends more whenever a batch would fit entirely (a grid with no overflow could
  never fire its scroll handler).
  Create activates by default (`activate !== false`); activation writes the marker and schedules a
  restart. Delete refuses the default, the running profile and a profile that just became active but has
  not restarted yet, then removes its folder and logo assets.
* **Restart.** `src/server/lifecycle.ts` exposes `setServerShutdown()` and `scheduleServerRestart()`.
  The server shutdown closes WebSockets, every manager, voice and the DB, then either spawns a detached
  `node --import <tsx loader> src/server/index.ts` replacement with `MYTHOPUS_ROOT` and no
  `MYTHOPUS_PROFILE`, or exits under the daemon and lets the supervisor restart its child. The HTTP
  response is sent before the restart timer starts. The browser waits for `/api/health` to report the
  new profile id, clears `sessionStorage` (generated-UI form state, terminal ids, browser history) and
  reloads Home.
* **Health.** `/api/health` includes `profile: {id, name}` and `datadir`, so the UI can prove which
  profile is live. `/api/settings` returns `profileId` for draft scoping.
* **UI.** `ProfileMenu.tsx` is the active-profile button at the bottom of the rail and of the expanded
  sidebar; it opens Go to profile, Edit profile, the profile list with Switch, Create profile, Settings,
  Report a bug and About
  Mythopus. `/profile` (`Profile.tsx`) shows the active profile, every profile with data paths, and the
  create/edit/delete dialogs (`ProfileDialog.tsx`). The dialog's logo field has two modes: **Generated**
  (the default) shows a scrollable grid of identicons — reaching the bottom asks the server for another
  batch, and **Shuffle** starts over — and **Upload** takes a local image. The preview beside it follows
  the selection, and a generated logo is sent as `logoSeed` instead of a data URL. `ProfileAvatar.tsx`
  renders the stored logo, the app mark when a profile has none and initials as a fallback.
  `useProfileRestart.tsx` owns activation, the health poll and the restart overlay.
* **Drafts.** `homeDraftKey(profileId)` / `chatDraftKey(id, profileId)` include the profile id, so a new
  profile never opens with another profile's prompt. Before the profile id is known the key uses the
  neutral `unscoped` scope and is never persisted, so a draft typed during startup cannot follow the user
  into another profile. The same browser localStorage is shared, which is why the key must stay scoped.
* **Not a security boundary.** Tools still run on the user's machine with absolute paths; a profile can
  read any file the user can read, including another profile's folder. Do not describe profiles as
  sandboxing or as hiding files from the agent.

### 6.27 Prompt context and custom instructions (`src/promptcontext/`, `src/instructions/`)

Typing `/` in a prompt box opens a palette that attaches context to **one** message instead of a whole
chat. Nothing is global: the selection travels with that prompt, is rendered into the model input, and is
stored in the event log so a refresh, a retry and an export keep it.

* **Kinds** (`PromptContextKind`): `instruction`, `skill`, `memory`, `subagent`, `knowledge`, `mcp`,
  `connector`, `file`. A selection is only `{kind, id}`; names, descriptions and logos are resolved from the live
  stores on every request, so a renamed skill or a deleted memory file can never inject a stale label.
* **File references (`@`).** Typing `@` in the same prompt boxes opens the palette in file mode and lists
  every file of the selected workspace (`GET /api/prompt-context/files?workspace=&q=` →
  `src/promptcontext/files.ts`). The list walks the whole workspace (VCS/dependency/hidden folders and
  symlinks skipped), ranks basename matches first and returns **every** match — there is no result cap, so
  the picker can never hide a file; navigation is by arrows, Enter picks,
  Escape closes. A picked file is a normal `{kind: "file", id: <absolute path>}` selection: its chip shows
  the basename and relative path and `resolvePromptContext(..., { workspace })` inlines a text file in a
  fenced block (the fence is lengthened past any backtick run in the content, indentation preserved); a
  binary file contributes its path plus a note to open it with `read_image` / OCR. The resolver **refuses
  any path whose real path falls outside the session workspace** (symlinks are resolved first) and drops
  unreadable files, so the reference can never read outside the workspace the user selected.
* **Catalogue** — `GET /api/prompt-context` (`src/server/routes/promptContext.ts`) returns
  `{groups: [{kind, label, items: [{kind, id, name, description, hint?, logoUrl?}]}], count}`. Sources:
  custom instructions (all), `listSkills()`, memory files **excluding the four built-ins**, sub-agents,
  knowledge entries, MCP servers (name + kind + description) and **connected** connectors only. An empty
  group is still returned so the palette can say "nothing here yet".
* **Rendering** (`src/promptcontext/index.ts`, `resolvePromptContext(selections)`): the model receives one
  `[Attached context for this request]` block appended to the user's text, with a heading per kind and an
  explicit note that the user attached it. Instructions, memory files and knowledge guides are inlined (memory and knowledge are
  clipped, with an "omitted" note instead of silent truncation); skills are named with their absolute
  `SKILL.md` path so the agent reads them on demand; sub-agents, MCP servers and connectors are named with
  the instruction to use them (`call_sub_agents`, the `<server>__<tool>` tools, the connector's tools).
  Unknown ids are dropped with a short note — a deleted item never fails a send.
* **Transport.** `POST /api/sessions/:id/messages` and `POST /api/sessions/:id/continue` accept
  `context: PromptContextSelection[]`. The manager resolves it **before** starting the run, stores the
  rendered text on the queue item, and `Agent.run()` writes a `context_attachment` event
  (`messageId`, `items`, `text`) immediately before the `user_message` of the same turn. The model input
  is `user text + rendered block`; the transcript keeps the user's own text plus the chips.
* **Replay.** `materialize()` attaches the chips to the following `user_message` (`MessageView.context`),
  and `eventsToConversation()` re-appends the block so a retry, the summary agent and a forked chat see
  exactly what the model saw. `SessionStream` keeps the chips from a live `context_attachment` in
  `pendingContext` and moves them onto the next user message.
* **Automations.** `schedules.context_json` stores the same selections; the editor's prompt box is a
  `PromptContextTextarea`, and `scheduleManager` passes `schedule.context` to `sessionManager.start(...)`,
  so a scheduled run carries its context exactly like a typed prompt.
* **Not offered where it does not apply.** Team chats hide the palette (`contextPalette={!isTeamChat}`) —
  agent-to-agent messages are not user prompts.
* **Custom instructions** (`src/instructions/index.ts`): `.mythopus/instructions/instructions.json` with
  `{id, name, description, instructions, createdAt, updatedAt}`. Name (≤80) and instructions are required,
  names are unique case-insensitively, ids are `ins_<16 hex>`. CRUD is exposed at `/api/instructions`;
  Settings → **Custom instructions** (`InstructionsSettings.tsx`) lists, searches, creates, edits and
  deletes them. They are **not** injected automatically — they are attached with `/` (that is the
  difference from memory files, which are sent with the first request).
* **Chips.** A selection is a `.pc-chip` pill inside the composer field (`PromptBox` wraps the chips and
  the textarea in `.prompt-field`, a wrapping flex row). The tokens and the text share the first line —
  chips first, then the caret — so an attachment reads as part of the prompt instead of a strip above it;
  the textarea keeps its own column and wraps under. The pills share the accent-pill rule in
  `components/badge.css` with the version and mode badges (accent tint, `--info-text` ink) but carry no
  border and no shadow, so they read as typed tokens rather than controls. `.pc-chip-name` clips at
  180px, `.pc-chip-kind` is the small kind suffix, and the `×` is the only control.
* **UI.** `PromptContext.tsx` exports `usePromptContextPalette()` (trigger detection for `/` and `@`,
  searchable two-step menu, workspace file list, keyboard navigation, `selections` for the send),
  `PromptContextChips`, `PromptContextIcon` and
  `PromptContextTextarea`. `PromptContextMenu.tsx` renders the palette through `createPortal` into
  `document.body`, so a scrolling composer can never clip it: a `useLayoutEffect` measures the composer,
  picks the roomier side (above in a chat, below on Home or the automation editor), clamps it to the
  viewport and keeps it aligned on scroll, resize and composer growth (ResizeObserver). The file list
  uses the real `file-icons-js` glyph for every file (its own colour class, never a forced colour),
  relative paths, sizes, match highlighting, a live count and a keyboard footer;
  errors and empty searches render an actionable state. `promptContextUtils.tsx` owns the shared kind
  icons/hints and file glyph helpers. `PromptBox.tsx` renders the chips above the textarea, clears them
  after a successful send, passes its `workspace` to the palette and forwards `palette.selections` to
  `onSubmit`. `Messages.tsx` renders the chips inside the user bubble; `QueuedPrompts.tsx` shows their
  icons. Styles: `styles/features/prompt-context.css`.

### 6.28 Storage management and backup (`src/storage/`)

Settings → **Storage** and Settings → **Backup** (also the profile menu) manage the installation on disk.
Both work on the **whole installation**, not one profile.

* **Overview** — `storageOverview()` walks `<datadir.basePath>` (the datadir, `profiles/`,
  `profile-assets/`, `profiles.json`) and returns `{basePath, profileId, totalBytes, totalFiles,
  diskFreeBytes, diskTotalBytes, sharedBytes, categories[], profiles[]}`. Categories are
  `database`, `uploads`, `attached-files`, `cache`, `logs`, `artifacts`, `slides`, `designs`,
  `knowledge`, `memory`, `skills`, `sub-agents`, `custom-agents`, `acp-agents`, `channels`, `voice`,
  `todos`, `modes`, `instructions`, `lsp`, `other`. Each category measures the same folder in **every**
  profile and sums it, so the numbers match what a cleanup touches.
* **Cleanup** — only categories with a `clearKey` can be cleared: `cache`, `logs`, `uploads`,
  `attached-files`, `todos`, `channels`, `lsp`, `sub-agent-output`, `acp-agent-output` and
  `voice-audio` (generated clips). `POST /api/storage/clear {category}` deletes that
  category in the base datadir **and** in every `profiles/<id>/` tree and returns the freed bytes plus a
  fresh overview. A file another process still holds (Windows) is logged and skipped instead of failing
  the whole cleanup. Chats, memory, knowledge, artifacts, skills, instructions, modes and settings are never
  clearable; `clearable: false` is what the UI uses to render **Keep**.
* **Backup** — `GET /api/storage/backup` streams
  `mythopus-backup-<timestamp>.zip` built by `src/storage/zip.ts`, a dependency-free ZIP writer (store
  method, CRC32, zip64-free) so nothing new has to be installed and Windows/macOS stay supported. The
  archive holds the datadir relative to its root (`db/`, `profiles/`, `profile-assets/`,
  `profiles.json`, `active-profile`, every store) and **skips** `logs/`, `cache/`, `voice/env/`,
  `voice/audio/`, `daemon/` and `.part` files, which are rebuilt on demand — including inside
  `profiles/<id>/` trees, because the skip test matches any path suffix. `PRAGMA wal_checkpoint(TRUNCATE)`
  folds the WAL into the main database before the archive is built, so `-wal`/`-shm` never need to be
  archived.
* **Restore** — `POST /api/storage/restore` takes the raw ZIP body (`express.raw`, 512 MB cap), validates
  every entry path (no absolute paths, no `..`), extracts to `<datadir.basePath>.restore-<ts>`, then
  swaps: the current directory moves to `<datadir.basePath>.replaced-<ts>` and the staged tree takes its
  place; if the second rename fails the original is moved back, so a failed swap never leaves the app
  without data. `scheduleServerRestart()` then restarts the server (detached child outside the daemon, exit
  inside it). The moved-aside folder is deliberately kept so a bad restore is recoverable by hand. The
  UI polls `/api/health` and reloads Home when the server answers again.
* **Delete all data** — `POST /api/storage/delete-all {confirm: "DELETE ALL DATA"}` empties the base
  datadir (keeping `daemon/`), restarts the server and leaves a fresh installation. The exact phrase is
  required in both the request and the UI field, and the UI warns to download a backup first.
* **Rules.** Never delete a directory the user did not ask for, never follow a symlink out of the datadir,
  keep the restore swap atomic (rename, not copy), and keep the moved-aside folder until the user removes
  it. The routes live in `src/server/routes/storage.ts`; `wipeData()` and `stageRestore()` are only ever
  called from there.

### 6.29 Kanban boards (`src/kanban/`)

A board is shared work state between the user and the agent: columns hold cards, and the agent reads and
writes the board with eight native tools. It is a normal page in the rail (**Board**), not a chat feature.

* **Storage** (SQLite, `src/db/schema.ts`): `kanban_boards` (name, description, template, `wip_enforced`),
  `kanban_columns` (board, name, kind, position, `wip_limit`) and `kanban_cards` (column, position, title,
  description, priority, labels JSON, checklist JSON, assignee, `due_at`, blocked + reason, estimate,
  `session_id`, archived, `started_at`, `completed_at`). `kanban_card_events` is the append-only activity
  log (kind, actor `user`/`agent`, text). Every read goes through `src/kanban/store.ts`; there is no JSON
  store and no cache, so the page and the tools can never disagree.
* **Column kinds** are `backlog | todo | doing | review | done` and drive the rules: moving into `doing`
  stamps `started_at`, moving into `done` stamps `completed_at` (and clears it when the card leaves), and
  `done7d`/`avg_cycle_hours` in the stats are computed from those two stamps.
* **Templates** (`KANBAN_TEMPLATES`): `software` (Backlog → Ready → In progress 3 → Review 4 → Done),
  `content`, `personal`, `blank`. A template only seeds the column set; the columns stay editable.
* **WIP limits** are per column. With `wip_enforced` off an over-limit column is flagged (amber at the
  limit, red over it); with it on, a move **or a new card** that would exceed the limit is rejected with an
  actionable message. Keep both paths enforced — the quick-add button sits in the same column.
* **Cards** carry priority (`low | medium | high | urgent`), free-text labels (≤8), a checklist, an
  assignee (a free-text name: the agent, a sub-agent, the user), a due date (calendar day, anchored at
  local midnight), an estimate, a blocked flag with a reason, and the `session_id` of the chat that created
  it. Blocked and completed transitions are logged as events.
* **Activity log**: `created`, `moved` (only across columns), `updated` (field list), `blocked`/`unblocked`,
  `completed`/`reopened`, `commented`. The card inspector shows it as a timeline; the tools append to it.
* **Archive**: `POST /api/kanban/:id/archive-done` sets `archived = 1` on every card in a `done` column.
  Archived cards stay in the database (and in exports) but leave the board.
* **Tools** (`src/tools/kanban_*/`, shared helpers in `src/tools/kanban_shared.ts`): the eight tools resolve
  a board or card by id **or** by name (case-insensitive, with a "did you mean" list on a miss), accept a
  column by id or name, and take a 1-based `position`. Every tool answer ends with the next step (the card
  id, the open URL `/kanban?board=<id>`, or the tool to call next) so the model never has to guess. The
  create/update tools link `session_id` to the calling chat automatically.
* **Events**: every mutation publishes `{type: "kanban", id: <boardId>}` on `/api/ws`, so an open board
  refreshes while the agent works on it. The page ignores the event while a card is being dragged.
* **UI** (`webui/src/pages/Kanban.tsx`): a full-bleed board under the standard page topbar — toolbar
  (board switcher, search, priority/label/assignee filters, All/Blocked/Overdue/Unassigned segmented
  control, archive, settings, refresh), a one-line stats strip (cards, in progress, done this week,
  blocked, overdue, average cycle), then the columns. Cards are draggable and also movable with
  `Alt + arrow keys` (left/right across columns, up/down inside one) so reordering never requires a
  pointer; the move is optimistic and reloads on failure. Dropping while a filter is active translates the
  visible index back to the real column index. The column footer has a quick-add textarea (Enter adds,
  Escape cancels). `KanbanCardDialog.tsx` is the inspector (description, checklist, comment + activity,
  column, priority, assignee, due date, estimate, labels, blocked reason, the creating chat, delete);
  `KanbanBoardDialog.tsx` creates and edits a board (template, WIP enforcement, column editor with
  add/move/remove). Styles live in `styles/features/kanban.css`: monochrome, colour only for priority
  rails, blocked cards, late/soon due dates and WIP state. Cards use one hairline border and a 10px
  radius; the board is the only page that scrolls horizontally.
* **Not a task queue.** The board never starts a chat: it records work. `read_todos`/`todo_write` remain the
  agent's per-turn scratch list.

### 6.30 Permission modes: user-approved tool calls (`src/permissions/`)

The user decides which agent actions need a human "yes". A **permission mode** is a name, an optional
description and a set of tools; any call to a tool in that set pauses the run and asks on screen.

* **Storage** — `.mythopus/permissions/permissions.json` (`{version, modes, grants, builtinVersion}`).
  Two built-ins ship and **cannot be edited or deleted**: `ask` (default; gates `shall_tool`, `file_read`,
  `file_write`, `str_replace`, `apply_patch`) and `full` (gates nothing). Custom modes are ordinary
  records with `builtin: false`; names are free text (letters, numbers, spaces, dashes, underscores, ≤60
  chars, unique case-insensitively) and unknown tool names are dropped on write.
* **Default mode** — `default_permission_mode` in the `settings` table. `resolvePermissionMode(id)` falls
  back to `ask` for an unknown or deleted id; deleting the mode that is the stored default clears the key.
* **Grants** — `grants` in the same file are the tools a user approved **for all sessions**; they are
  checked before anything is asked and survive a restart. A **session** grant lives on the
  `PermissionGate` instance in RAM, so it lasts for the chat but not for the process. Both are resettable
  from the picker (this chat) and from `POST /api/permissions/grants/reset`.
* **Gate** (`gate.ts`) — `permissionGateFor(sessionId)` returns the per-chat instance. `guard(session,
  call, modeId)` runs before every tool execution: `full` or a tool outside the mode's set returns
  `{ allowed: true }` immediately; otherwise it emits `tool_permission`, waits for
  `respondToPermission()` / abort / the 3-minute timeout (`MYTHOPUS_PERMISSION_TIMEOUT_MS` overrides it
  for tests), then emits `tool_permission_resolved` and returns `{ allowed: false, output }` with an
  actionable message when the answer was no, a cancellation, a timeout or an abort. A denial is a normal
  tool result, so the model reads it and the turn continues.
* **Choices** — `once` (runs, the next call asks again), `session` (adds a per-chat grant), `always`
  (writes a global grant), `cancel` (refuses this call). A timeout behaves like `cancel` and is flagged
  `timedOut` in the event.
* **Wiring** — `sessions.permission_mode` (column + `ALTER TABLE` migration), `session.permissionMode`,
  `sessionManager.create/update` accept it, and `resolveOptions()` passes the gate to `Agent` only for
  interactive chats: **channel, team and scheduled sessions get no gate** (`channelId` / `teamId` /
  `scheduleId`), because nobody is there to answer. `Agent.executeCalls()` calls `gate.guard()` first and
  records the denial as the tool result. Abort cancels a pending request; deleting the chat drops the gate.
  A **mode** can pin a permission mode too (§6.25): creating or switching to that mode writes the pinned
  id, an explicit pick in the same request or in the chat afterwards wins, and a pinned id that no longer
  exists resolves to the built-in `ask` instead of the chat's stored default.
* **Snapshot** — the session snapshot carries `permissionMode`, `permission` (the pending request, so a
  refresh restores the card) and `permissionGrants` (the chat's `session` grants).
* **UI** — `PermissionPicker` sits next to the workspace picker on Home and in a chat, lists the modes
  (built-ins badged), creates/edits/deletes custom modes through `PermissionModeDialog` and resets grants.
  Home persists the choice as the default; a chat PATCHes `permissionMode` on the session. The pending
  request renders as `PermissionRequestCard` above the composer (never inside the collapsed tool
  timeline) with a countdown and the four answers. Styles: `styles/features/permissions.css`.
* **API** — `GET /api/permissions` (modes, default, grants, the tool catalogue),
  `POST /api/permissions`, `PATCH|DELETE /api/permissions/:id`, `POST /api/permissions/default`,
  `POST /api/permissions/grants/reset`, `POST /api/sessions/:id/permission/:requestId`
  (`{decision}`), `POST /api/sessions/:id/permissions/reset` (`{scope, tool?}`).

### 6.31 Self-heal: environment scan and automatic repair (`src/selfheal/`)

The app must run on any machine and any network. `selfHealManager` proves the environment is
usable, repairs what it safely can, and keeps the result where a bug report can pick it up.

* **When it runs.** `start({port, host})` at boot (one scan before the first client connects), then
  every `selfheal_interval_minutes` (default 10, `0` disables the periodic scan but boot and manual
  runs still work), and on demand from `POST /api/selfheal/run`. Concurrent callers share one scan
  (`inFlight`), so a burst of clicks cannot run ten scans. `MYTHOPUS_SELFHEAL_INTERVAL_MINUTES`
  overrides the setting. An unset **or empty** setting must fall back to the default — `Number("")`
  and `Number(null)` are `0`, which silently disabled the whole feature.
* **Ten checks**, in order (`CHECKS` in `src/selfheal/index.ts`), each reporting
  `ok | repaired | warn | error`, a one-line detail, an optional `action` and a duration:
  `runtime` (platform, Node ≥ 22.5, the SQLite driver actually in use), `directories` (every data
  folder exists and is writable), `database` (integrity + datadir path), `zombie-runs` (sessions,
  sub-agent runs, context runs, memory runs, team chats and ACP runs left `running` by a crash are
  marked `interrupted`, never one that is live in this process), `uploads` (drops rows whose file
  vanished), `registries` (every JSON store parses; a corrupt file is kept as
  `<name>.corrupt-<ts>` and the registry is rebuilt), `stale-files` (swaps and staging folders older
  than a week), `disk` (warns below 400 MB free and clears disposable categories), `streaming`
  (transport, heartbeat, prime size, open clients, replay-cache size) and `server` (the API probe
  and whether a UI build exists).
* **Never destructive.** Cleanup only touches disposable categories — the same list
  `clearStorage()` exposes (`cache`, `logs`, `uploads`, `attached-files`, `todos`, `channels`, `lsp`,
  sub-agent/ACP output, generated voice clips). Chats, memory, knowledge, artifacts, skills,
  instructions, modes, providers, keys and tool permissions are never deleted, and a missing folder
  is recreated, not emptied.
* **Automatic scans never run during a run.** `automatic()` checks every run table
  (`sessions`, `team_agent_chats`, `sub_agent_runs`, `context_runs`, `memory_runs`, `acp_runs`,
  `schedule_runs`) and, when anything is `running`, re-arms itself 60 s later instead of scanning —
  a scan reads the whole database, every JSON registry and every upload, and the SQLite reader
  (`DatabaseSync`) is synchronous, so it would make the agent's own token stream stutter. A nearly
  full disk (< 150 MB) is the only case that pre-empts a live run, because running out of space would
  fail it anyway. Boot scans happen before a client connects, and a manual **Run check now** is the
  user's explicit request, so both always run. The Health panel's "next scan in …" shows the
  deferral, which is why it can read `1m` while a chat is working.
* **Report.** The last report lives in memory (`selfHealManager.status()`) and on disk at
  `<datadir>/logs/selfheal.json`, so the Health panel, the bug-report link and a support conversation
  read the same facts. It is published on `/api/ws` as `{type: "selfheal", status, repaired, errors}`.
* **API.** `GET /api/selfheal` → `{report, running, intervalMinutes, nextRunAt, startedAt}`;
  `POST /api/selfheal/run` → one scan. `GET /api/health` also carries `streaming` and a `selfheal`
  summary, so the restart/profile code and a cloud health probe can see both.
* **UI.** Settings → System → **Health** (`components/SelfHealSettings.tsx`,
  `styles/features/selfheal.css`): stat strip, last-scan line, scan cadence (`AppSelect`), the
  environment table (platform, Node/SQLite, listening address, streaming transport, datadir,
  CPU/memory/disk, container + UI-build state) and every check with its detail, action and duration.
  `health` is part of `SETTINGS_TABS`; forgetting it there silently dropped `?tab=health`.

## 7. API reference

### Permission modes

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/permissions` | modes, stored default, all-session grants and the tool catalogue |
| `POST` | `/api/permissions` | create `{name, description?, tools[]}` |
| `PATCH` | `/api/permissions/:id` | update a custom mode's name/description/tools (built-ins are rejected) |
| `DELETE` | `/api/permissions/:id` | delete a custom mode (and clear it as the default when it was) |
| `POST` | `/api/permissions/default` | `{modeId}` — the mode a new chat starts with |
| `POST` | `/api/permissions/grants/reset` | clear every "approve for all sessions" grant, or one with `{tool}` |
| `POST` | `/api/sessions/:id/permission/:requestId` | `{decision: once\|session\|always\|cancel}` — answer a pending tool approval |
| `POST` | `/api/sessions/:id/permissions/reset` | `{scope: "session"\|"always", tool?}` — clear this chat's grants |

### Kanban boards

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/kanban` | boards with card/done/blocked counts, the count and the templates |
| `POST` | `/api/kanban` | create `{name, description?, template?, wipEnforced?, columns?}` → full board view |
| `GET` | `/api/kanban/:id` | `{board, columns, cards, stats, labels}` |
| `PATCH` | `/api/kanban/:id` | update name/description/`wipEnforced` and the column set (id keeps a column) |
| `DELETE` | `/api/kanban/:id` | delete the board with its columns, cards and activity |
| `POST` | `/api/kanban/:id/cards` | create a card (`columnId`, `title`, `priority`, `labels`, `checklist`, `assignee`, `dueAt`, `blocked`, `estimate`, `sessionId`) |
| `POST` | `/api/kanban/:id/archive-done` | archive every card in a `done` column → `{archived, view}` |
| `GET` | `/api/kanban/cards/:cardId` | one card with its activity `{card, board, events}` |
| `PATCH` | `/api/kanban/cards/:cardId` | update any field, move (`columnId`, `position`) and tick checklist items |
| `DELETE` | `/api/kanban/cards/:cardId` | delete the card and its activity → `{view}` |
| `POST` | `/api/kanban/cards/:cardId/comments` | append a comment `{text}` → `{view, events}` |

`WS` `/api/ws` also carries `{type: "kanban", id}` after any board mutation.

### Prompt context, custom instructions, storage

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/prompt-context` | `/` palette catalogue: instructions, skills, memory, sub-agents, knowledge, MCP servers, connected connectors |
| `GET` | `/api/prompt-context/files` | `@` palette: every file in `?workspace=` matching `?q=` (no result cap) |
| `GET` | `/api/instructions` | custom instructions + store paths |
| `POST` | `/api/instructions` | create `{name, description?, instructions}` |
| `PATCH` | `/api/instructions/:id` | update name/description/instructions |
| `DELETE` | `/api/instructions/:id` | delete one instruction set |
| `GET` | `/api/storage` | storage overview: categories, profiles, totals, disk free |
| `POST` | `/api/storage/clear` | `{category}` → delete one disposable category in every profile |
| `GET` | `/api/storage/backup` | download the whole installation as a ZIP |
| `POST` | `/api/storage/restore` | upload a backup ZIP (raw body) → swap + restart |
| `POST` | `/api/storage/delete-all` | `{confirm: "DELETE ALL DATA"}` → wipe every profile and restart |

### Channels

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/channels` | channels + catalogue + counts + store path |
| `POST` | `/api/channels` | create `{kind, name, config, workspace?, agent?, enabled?}` |
| `GET` | `/api/channels/:id` | one channel with secrets masked |
| `PATCH` | `/api/channels/:id` | update name/config/workspace/agent/enabled |
| `DELETE` | `/api/channels/:id` | stop the adapter and delete the channel, conversations and outbox |
| `POST` | `/api/channels/:id/connect` · `/disconnect` | start (validating credentials) / stop the adapter |
| `POST` | `/api/channels/:id/test` | send a test message to the last conversation |
| `GET` | `/api/channels/:id/conversations` | conversation links with session and delivery state |
| `GET` | `/api/channels/logos/:kind` | the channel's brand icon, fetched server-side and cached for 7 days |
| `GET`/`POST` | `/api/channels/webhooks/whatsapp/:id` | Meta verification + inbound messages |
| `GET`/`POST` | `/api/channels/webhooks/wechat/:id` | WeChat verification + inbound XML |
| `GET` | `/api/channels/webchat/:id/widget` | standalone webchat page |
| `POST` | `/api/channels/webchat/:id/messages` | text and/or multipart `files` from the widget |
| `GET` | `/api/channels/webchat/:id/messages?conversationId=&after=` | outbox for the widget |
| `GET` | `/api/channels/webchat/:id/files/:fileId?conversationId=` | download a delivered file |

### Multi-agent teams

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/teams/avatars` | DiceBear style catalogue (`{styles: [{id, label, group}], defaultStyle, count}`; the default is `notionists`) |
| `GET` | `/api/teams/avatars/:style/:seed.svg?bg=rrggbb` | render one avatar (deterministic, immutable cache; `bg` is optional) |
| `GET` | `/api/teams` | teams + storage paths + counts |
| `POST` | `/api/teams` | create `{name, description?, logo?, enabled?, agents[]}` |
| `GET` | `/api/teams/:id` | one team with its agents |
| `PUT` | `/api/teams/:id` | update name/description/logo/enabled/agents (replaces the roster) |
| `DELETE` | `/api/teams/:id` | delete the team, its chats and their events |
| `GET` | `/api/teams/:id/chats` | chats of one team |
| `POST` | `/api/teams/:id/chats` | start a chat: one conversation per agent (`{reuse: true}` reopens the newest) |
| `GET` | `/api/teams/pinned` | Home shortcuts: pinned teams then pinned CEO agents (`{kind, id, name, logo, enabled}`), in pin order |
| `PATCH` | `/api/teams/:id/pin` | `{pinned}` → pin/unpin its Home shortcut |
| `GET` | `/api/teams/chats/:chatId` | `{chat, team, session, agents}` with live status |
| `PATCH` | `/api/teams/chats/:chatId` | `{workspace?, providerId?, modelId?, contextWindow?}` for every agent |
| `GET` | `/api/teams/chats/:chatId/agents/:agentId` | snapshot `{session, messages, lastSeq}` (row id or team agent id) |
| `GET` | `/api/teams/chats/:chatId/agents/:agentId/events?after=` | **SSE** replay + live for one agent |
| `POST` | `/api/teams/chats/:chatId/agents/:agentId/messages` | `{text, attachments?}` → start or notify that agent |
| `POST` | `/api/teams/chats/:chatId/agents/:agentId/continue` | resume one stopped team agent without adding a user message |
| `POST` | `/api/teams/chats/:chatId/agents/:agentId/abort` | abort only that agent |
| `POST` | `/api/teams/chats/:chatId/agents/:agentId/clear` | reset one agent's transcript |

### CEO agents

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/ceos` | `{ceos, count}` — every CEO with the teams it controls |
| `POST` | `/api/ceos` | create `{name, description, systemPrompt, logo?, teamIds[]}` |
| `GET` | `/api/ceos/:id` | one CEO with its teams |
| `PATCH` | `/api/ceos/:id` | update name/description/systemPrompt/logo/teamIds |
| `DELETE` | `/api/ceos/:id` | delete the CEO and every chat it started (teams are kept) |
| `POST` | `/api/ceos/:id/chats` | start a CEO chat: one conversation per CEO, leader and member (`{reuse: true}` reopens the newest) |
| `PATCH` | `/api/ceos/:id/pin` | `{pinned}` → pin/unpin its Home shortcut |
| `GET/POST/…` | `/api/teams/chats/:chatId…` | the CEO chat itself uses the team chat endpoints |

### Automations

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/automations` | schedules, counts, next run, server timezone, IANA zone list |
| `POST` | `/api/automations` | create `{name, description?, prompt, method, enabled?, agent?, workspace, trigger?, webhook?, maxRuntimeMinutes?}` |
| `GET` | `/api/automations/:id` | one schedule with its recent runs |
| `PATCH` | `/api/automations/:id` | update; existing secrets and workspace survive an edit |
| `DELETE` | `/api/automations/:id` | delete the schedule and its runs (started chats are kept) |
| `POST` | `/api/automations/:id/run` | run now → `202 {run}` |
| `POST` | `/api/automations/:id/stop` | abort the active run |
| `POST` | `/api/automations/:id/enable` · `/disable` | activate (recomputes `next_run_at`) / pause |
| `POST` | `/api/automations/:id/duplicate` | paused copy |
| `POST` | `/api/automations/:id/rotate-secret` | new webhook secret |
| `POST` | `/api/automations/:id/test` | synthetic event through the real webhook path |
| `GET` | `/api/automations/:id/runs?limit=` | run history (newest first) |
| `POST` | `/api/automations/preview` | `{trigger, count}` → `{nextRuns}` |
| `POST` · `GET` | `/api/automations/hooks/:id/:secret` | public webhook trigger |

### Provider failover

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/failover` | fallback chain, combos, resilience entries and the default combo |
| `PUT` | `/api/failover/fallbacks` | replace the global chain (`{fallbacks: []}` clears it) |
| `POST` | `/api/failover/combos` | create `{name, logo?, entries[]}` |
| `PATCH` | `/api/failover/combos/:id` | update name/logo/entries |
| `DELETE` | `/api/failover/combos/:id` | delete a combo and clear it from the default and every chat |
| `PUT` | `/api/failover/default-combo` | `{comboId}` or `null` |
| `POST` | `/api/failover/reset` | clear `{providerId?, modelId?}` cooldowns, or all when empty |

### Modes

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/modes` | modes + store dir/registry path + count |
| `POST` | `/api/modes` | create `{name, description?, instructions, agent, icon?, iconColor?, temperature?, reasoningEffort?, providerId?, modelId?, taskMode?, permissionModeId?, pinned?}` |
| `PATCH` | `/api/modes/:id` | update any of name/description/instructions/agent/icon/iconColor/temperature/reasoningEffort/providerId/modelId/taskMode/permissionModeId/pinned |
| `DELETE` | `/api/modes/:id` | delete the mode (chats keep their current agent) |

### Profiles

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/profiles` | profiles, `activeProfileId`, `activeProfile` |
| `GET` | `/api/profiles/logos?count=` | a fresh batch of generated logo seeds + image URLs (24 default, 60 max) |
| `GET` | `/api/profiles/logos/:seed.png` | render one generated logo (deterministic, immutable cache) |
| `POST` | `/api/profiles` | create `{name, description?, logo?, logoSeed?, activate?}`; a logo data URL or a generated seed is required |
| `PATCH` | `/api/profiles/:id` | update `{name?, description?, logo?, logoSeed?}` |
| `POST` | `/api/profiles/:id/activate` | write the active marker and restart into that profile |
| `DELETE` | `/api/profiles/:id` | delete an inactive, non-default profile and its data |
| `GET` | `/api/profiles/:id/logo` | serve the profile logo, generated or uploaded (404 when the profile has none) |

### Task activity

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/activity` | `{start, end, days[], total, max, activeDays}` — one local calendar day per session-created task over the last 53 weeks |

### Health

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/selfheal` | last report, whether a scan is running, cadence and the next run |
| `POST` | `/api/selfheal/run` | run one scan now → `{report}` |

### Sessions

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/sessions` | `{sessions: SessionSummary[]}` |
| `POST` | `/api/sessions` | create `{workspace?, providerId?, modelId?, comboId?, taskMode?, modeId?, customAgent?, title?}` |
| `GET` | `/api/sessions/:id` | snapshot `{session, messages, lastSeq}` |
| `GET` | `/api/sessions/:id/events?after=` | `?poll=1` → one JSON batch; otherwise **SSE** replay + live + `event: ready`/`ping`; `Last-Event-ID` honoured; `event: reset` on gap |
| `POST` | `/api/sessions/:id/messages` | `{text, attachments?}` → starts or queues a turn |
| `POST` | `/api/sessions/:id/abort` | abort only this session; clears its queued prompts |
| `POST` | `/api/sessions/:id/continue` | resume the latest turn after `aborted` / `interrupted` / `error` without adding a user message |
| `DELETE` | `/api/sessions/:id/queue/:queueId` | remove one pending queued prompt |
| `POST` | `/api/sessions/:id/retry` | re-run the latest user turn; hides the superseded assistant rows |
| `POST` | `/api/sessions/:id/fork` | clone the persisted event log into a new independent session (`Fork of …`) |
| `POST` | `/api/sessions/:id/clear` | `{all?}` or `{turnIds?}`; deletes turns, resets usage, emits `cleared` |
| `POST` | `/api/sessions/:id/archive` · `/unarchive` | toggle the `archived` flag and broadcast the list |
| `GET` | `/api/sessions/:id/export` | JSON backup: `{version, exportedAt, session, events}` |
| `POST` | `/api/sessions/import` | import a downloaded JSON backup as a new chat (`… (imported)`) |
| `GET` | `/api/custom-agents` | custom agents + store paths (`dir`, `registryFile`, `count`) plus `builtinCount`, `builtinNames` and `missingBuiltins` |
| `GET` | `/api/custom-agents/tools` | tool names/descriptions for the selection UI |
| `POST` | `/api/custom-agents` | create `{name, description, systemPrompt, tools?}` (tools default to all) |
| `POST` | `/api/custom-agents/builtin/restore` | recreate the built-in agents the user deleted → `{restored, customAgents, missingBuiltins}` |
| `GET` | `/api/custom-agents/:name` | metadata + system prompt |
| `PATCH` | `/api/custom-agents/:name` | `{description?, systemPrompt?, tools?, newName?}` |
| `DELETE` | `/api/custom-agents/:name` | delete the registry row and its folder |
| `GET` | `/api/search?q=&session=` | search message/reasoning/tool text; omit `session` to search all chats |
| `PATCH` | `/api/sessions/:id` | `{title?, workspace?, providerId?, modelId?, comboId?, taskMode?, modeId?, customAgent?}` |
| `DELETE` | `/api/sessions/:id` | delete session + events |

### Composio connectors

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/connectors` | store status + every OAuth connector with connection state |
| `PUT` | `/api/connectors/settings` | `{apiKey?, userId?, subAgentAccess?}`; changing key/user resets connections |
| `POST` | `/api/connectors/refresh` | force-refresh the catalog from Composio |
| `PATCH` | `/api/connectors/:slug` | `{allowSubAgents?, enabled?}` |
| `GET` | `/api/connectors/:slug/auth` | OAuth auth info: `{managed, authScheme, fields, hintUrl}` |
| `POST` | `/api/connectors/:slug/connect` | create the OAuth Connect Link; `409` with `fields` when custom app credentials are required |
| `GET` | `/api/connectors/:slug/status` | reconcile one connector with Composio |
| `POST` | `/api/connectors/:slug/disconnect` | delete the connected account and unregister its tools |

`GET /api/connectors` returns `storeFile` as the SQLite database path (`db/mythopus.sqlite`); connector data
lives in `connector_settings` and `connectors`.

### MCP servers

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/mcp` | servers + tools + settings + counts + store file |
| `POST` | `/api/mcp` | create and connect `{kind: "local", mcpConfig}` or `{kind: "remote", url, authType}` |
| `GET` | `/api/mcp/:id` | one server with its tools |
| `PATCH` | `/api/mcp/:id` | `{name?, description?, enabled?, allowSubAgents?, url?, authType?, mcpConfig?}` |
| `DELETE` | `/api/mcp/:id` | delete the server, its tools, tokens and transport |
| `POST` | `/api/mcp/:id/connect` | connect (runs the OAuth flow for remote servers) |
| `POST` | `/api/mcp/:id/disconnect` | close the transport and clear the connected state |
| `POST` | `/api/mcp/:id/refresh` | re-list tools without reconnecting |
| `GET` | `/api/mcp/:id/status` | reconcile one server with its live transport |
| `PATCH` | `/api/mcp/:id/tools/:tool` | `{enabled}` per tool |
| `PUT` | `/api/mcp/settings` | `{subAgentAccess}` |
| `GET` | `/api/mcp/oauth/callback` | OAuth redirect target (exchanges the code, then returns an HTML page) |

### Context management

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/context/runs?session=` | context runs for a chat (newest first, main + sub-agent) |
| `GET` | `/api/context/runs/:runId` | run snapshot `{session, messages, lastSeq}` |
| `GET` | `/api/context/runs/:runId/events?after=` | **SSE** replay + live for the summary agent |
| `POST` | `/api/context/runs/:runId/continue` | resume a stopped summary run with its original transcript |
| `POST` | `/api/context/runs/:runId/abort` | abort only that summary run |

### Memory agent

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/memory/agent/status?session=` | schedule (armed, `nextRunAt`, `lastUserInputAt`, `lastRunAt`), running run, memory files, recent runs |
| `POST` | `/api/memory/agent/run` | `{session}` — start a manual pass now (`trigger: "manual"`); `409` when memory or the memory agent is off |
| `GET` | `/api/memory/agent/runs/:runId` | run snapshot `{session, messages, lastSeq}` |
| `GET` | `/api/memory/agent/runs/:runId/events?after=` | **SSE** replay + live for one memory run |
| `POST` | `/api/memory/agent/runs/:runId/continue` | start a fresh memory pass for the same chat after a stopped one |
| `POST` | `/api/memory/agent/runs/:runId/abort` | abort only that memory run |

### ACP

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/acp` | command, editor JSON, config path, agents, active provider/model, readiness |
| `PUT` | `/api/acp` | `{agent}` — `default` or a custom agent name; rewrites the shared config |
| `POST` | `/api/acp/sync` | rewrite `~/.mythopus/acp.json` from the current settings |

### ACP client (external agents)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/acp-agents` | agents + catalogue presets + counts + store file |
| `GET` | `/api/acp-agents/presets` | the 15-agent catalogue only |
| `POST` | `/api/acp-agents` | save and connect `{name, command, args, env?, cwd?, website?, logoUrl?, description?, presetId?}`; `400 {error, agent}` when it is saved but will not start |
| `POST` | `/api/acp-agents/presets/:presetId/connect` | one-click connect from the catalogue |
| `GET` | `/api/acp-agents/:id` | one agent with live connection state |
| `PATCH` | `/api/acp-agents/:id` | update the launch spec, restart the process, report `error` when it fails |
| `DELETE` | `/api/acp-agents/:id` | abort its runs, stop the process, delete the row |
| `POST` | `/api/acp-agents/:id/connect` · `/disconnect` | start / stop the process |
| `GET` | `/api/acp-agents/runs?session=` | runs of one chat (newest first) |
| `GET` | `/api/acp-agents/runs/:runId` | run snapshot `{session, messages, lastSeq}` |
| `GET` | `/api/acp-agents/runs/:runId/events?after=` | **SSE** replay + live for one external agent turn |
| `POST` | `/api/acp-agents/runs/:runId/abort` | abort only that run |

### Voice (Piper TTS)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/voice` | `{status, settings, voices, catalog}`; `?catalog=refresh` refetches the catalogue |
| `PUT` | `/api/voice/settings` | `{enabled?, autoSpeak?, voice?, lengthScale?, noiseScale?, noiseWScale?, volume?, sentenceSilence?, speakerId?, port?, maxChars?}`; restarts the server when `port` changes |
| `POST` | `/api/voice/install` · `/uninstall` | install `piper-tts` into the managed env (`202`, progress via `GET /api/voice`) / remove the env (voices are kept) |
| `POST` | `/api/voice/start` · `/stop` · `/restart` | control the managed Piper server |
| `POST` | `/api/voice/voices/download` | `{voice}` → download with progress; returns `{voice, voices, view}` |
| `DELETE` | `/api/voice/voices/:id` | delete a downloaded voice; reassigns the selection |
| `POST` | `/api/voice/preview` | `{text?, voice?}` → a clip for *Test voice* |
| `GET` | `/api/voice/audio/:file` | generated WAV (`sendFile`, Range requests supported, `404` for an unknown id) |

### Providers / models / settings / files

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/providers` | built-ins (key presence) + custom |
| `POST` | `/api/providers` | add custom provider |
| `PATCH` | `/api/providers/:id` | update name / baseUrl / apiKey / headers / enabled / reasoning |
| `DELETE` | `/api/providers/:id` | delete custom provider (+ models) |
| `GET` | `/api/providers/:id/models` | cached models (refresh when stale) |
| `POST` | `/api/providers/:id/models` | add one manual model, or `{models:[…]}`; requires `modelId`, `contextWindow`, `maxOutput`, `vision` |
| `DELETE` | `/api/providers/:id/models?modelId=` | remove a manually added model |
| `POST` | `/api/providers/:id/models/refresh` | force re-fetch from provider |
| `POST` | `/api/providers/:id/models/override` | manual `{contextWindow?, vision?, maxOutput?}` |
| `GET` | `/api/providers/:id/config` | resolved config (no secrets) |
| `GET` | `/api/models` · `/api/models/search?q=` | flat list / search |
| `POST` | `/api/models/refresh-all` | refresh every enabled provider |
| `GET` · `PUT` | `/api/settings` | settings + resolved defaults + masked `search` view (providers and key state) |
| `GET` | `/api/browser/view?url=` | server-side preview proxy: strips framing headers, injects `<base>` + link bridge, passes images/PDF through |
| `GET` | `/api/fs/list?path=` | folder browser (absolute paths) |
| `POST` | `/api/fs/mkdir` | create folder in the current workspace |
| `POST` | `/api/fs/default` | set default workspace |
| `POST` | `/api/uploads` | multipart with `session_id` → `.mythopus/uploads/<sessionId>/`, returns absolute paths |
| `GET` | `/api/skills` | skills + storage status |
| `POST` | `/api/skills` | create from `{name, description, content?}` or `{name, description, sourcePath}` |
| `GET` | `/api/skills/:name` | skill metadata + SKILL.md content |
| `PATCH` | `/api/skills/:name` | `{description?, content?, newName?}` |
| `DELETE` | `/api/skills/:name` | delete the skill folder and unregister it |
| `POST` | `/api/skills/import` | import a skills.json registry (`{registry}` or raw JSON) |
| `POST` | `/api/skills/repair` | recreate a missing skills folder/registry and rescan |
| `POST` | `/api/skills/builtin/restore` | recreate the built-in skills the user deleted → status (`builtinCount`, `missingBuiltins`) |
| `GET` | `/api/skills/registry` | raw registry JSON + paths |
| `GET` · `POST` | `/api/memory` | memory files + settings + paths / create `{filename, description, content?, sendWithFirstRequest?}` |
| `GET` · `PATCH` · `DELETE` | `/api/memory/:id` | file + content / update `{filename?, description?, content?, sendWithFirstRequest?}` / delete (built-ins are protected) |
| `GET` · `POST` | `/api/knowledge` | entries + paths / create `{name, useWhen, items[]}` |
| `GET` · `PATCH` · `DELETE` | `/api/knowledge/:id` | entry / update `{name?, useWhen?, items?}` / delete the folder |
| `GET` | `/api/knowledge/:id/file?file=` | preview one stored file (absolute path must belong to the entry) |
| `GET` · `POST` | `/api/subagents` | list + storage status (`builtinCount`, `builtinNames`, `missingBuiltins`) / create `{name, description, systemPrompt, tools?}` |
| `POST` | `/api/subagents/builtin/restore` | recreate the built-in sub-agents the user deleted → `{restored, subAgents, missingBuiltins}` |
| `GET` · `PATCH` · `DELETE` | `/api/subagents/:name` | detail + prompt / update `{description?, systemPrompt?, tools?}` / delete |
| `GET` | `/api/subagents/tools` | assignable tool list (forbidden tools already removed) |
| `GET` | `/api/subagents/runs?session=` | runs for a chat (newest first) |
| `GET` | `/api/subagents/runs/:runId` | run snapshot `{session, messages, lastSeq}` |
| `GET` | `/api/subagents/runs/:runId/events?after=` | **SSE** replay + live for one sub-agent run |
| `POST` | `/api/subagents/runs/:runId/continue` | resume a stopped sub-agent run from its partial conversation |
| `POST` | `/api/subagents/runs/:runId/abort` | abort only that sub-agent run |
| `GET` · `POST` | `/api/artifacts` | list status / save from `{filePath,title,description,type}` |
| `GET` · `PATCH` · `DELETE` | `/api/artifacts/:id` | metadata (`?raw=1` adds content) / update / delete |
| `GET` | `/api/artifacts/:id/raw` · `/download` | inline stored file / attachment download |
| `GET` | `/api/slides` | slide projects + storage status |
| `GET` · `PATCH` · `DELETE` | `/api/slides/:id` | project detail / rename / delete |
| `GET` | `/api/slides/:id/:slideId/raw` | slide HTML for iframe preview and capture |
| `GET` | `/api/designs` | designs + storage status |
| `GET` · `PATCH` · `DELETE` | `/api/designs/:id` | detail / rename / delete |
| `GET` | `/api/designs/:id/raw` · `/download` | design HTML / download; `?embed=1` injects scrollbar-hiding CSS for previews |
| `GET` | `/api/workspace/list?root=&path=` | workspace tree listing |
| `GET` | `/api/workspace/file?root=&path=` | text file preview (2 MB guard) |
| `GET` | `/api/workspace/download?root=&path=` | file download |
| `WS` | `/api/ws` | global events (`sessions`, `session_status`, `title`, `session_created`, `session_deleted`, `assets`, `kanban`, …) |
| `WS` | `/api/terminal?id=&cwd=&cols=&rows=` | persistent shell: client `{type:"input"\|"resize"\|"restart"\|"ping"}`, server `{type:"ready"\|"output"\|"exit"\|"error"}`; replays scrollback on reattach |
| `GET` | `/api/health` | version / driver / datadir / profile / uptime, the live `streaming` counters (transport, heartbeat, clients, polls) and the last `selfheal` summary |

---

## 8. Frontend in depth (`webui/`)

### Routing

* `/` → `Home`
* `/profile` → `ProfilePage` (active profile, every profile with its data path, create/edit/delete and Switch)
* `/settings` → `SettingsPage` (full page, not an overlay; Back/Done return to the previous view)
* `/archive` → `ArchivePage` (archived chats + Unarchive)
* `/memory` → `MemoryPage` (memory files: search, create/edit/delete, first-request toggle, "memory is off" banner)
* `/knowledge` → `KnowledgePage` (entries with file lists, add via upload/docs/curl/text, inline file preview)
* `/skills` → `SkillsPage` (create/edit/rename/delete skills, import skills.json, repair the store)
* `/sub-agents` → `SubAgentsPage` (create/edit/delete sub-agents, tool allow-list, prompt upload)
* `/custom-agents` → `CustomAgentsPage` (create/edit/delete custom agents, tool selection, prompt upload, start chat)
* `/artifacts` → `ArtifactsPage` (search, type filter, create/edit/delete, thumbnail cards that open a full preview popup, download)
* `/slides` → `SlidesPage` (preview projects, rename/delete, download PNG/JPG/PPTX as a zip)
* `/designs` → `DesignsPage` (gallery, responsive preview widths, rename/delete, download). Cards and the
  modal render each HTML design at a real 1440×900 / 834×1112 / 390×844 viewport and scale the whole
  iframe to fit, so desktop layouts never collapse into a narrow container.
* `/connectors` → `ConnectorsPage` (Composio API key, searchable OAuth connector grid, connect/disconnect,
  per-connector sub-agent toggle). The sidebar rail has a Plug button; Settings → Connectors holds the key,
  user id and global sub-agent switch.
* `/mcp` → `McpPage` (MCP servers: resource strip, search plus All/Connected/Remote/Local filters, cards with
  status and tool counts, an add dialog for remote OAuth / no-auth servers and local `mcpServers` JSON, and a
  detail dialog with per-tool enablement, sub-agent sharing, edit and delete). The rail has a Blocks button;
  Settings → MCP holds the global sub-agent switch and a server summary.
* `/kanban` → `KanbanPage` (lazy, `PageSkeleton` fallback; `?board=<id>` deep-links a board)
* `/side-by-side?left=<id>&right=<id>` → `SideBySide` (two embedded `Chat` panes)
* `/chat/session=<id>` → `Chat`. **Not a React Router param.** `App.tsx` matches `/chat/*` and parses
  `location.pathname`. Do not "fix" it into `:id`. `ChatRoute` keys `Chat` by id so switching chats
  resets local state.
* Home shows a top-left `Mythopus` wordmark with the app version badge only while the sidebar is closed,
  and a top-right action group: the GitHub mark (opens `REPO_URL` from `lib/links.ts` in a new tab),
  Archive and the theme toggle. GitHub is an ordinary `<a>`, never the app logo.
  The badge text comes from the root `package.json` version, injected at build/dev time as `__MYTHOPUS_VERSION__`
  by `webui/vite.config.ts` (declared in `webui/src/env.d.ts`), so a release only bumps `package.json`.
  `components/VersionBadge.tsx` renders it as a frosted pill (`.version-badge` in `components/badge.css`):
  `#9bd9fe` text on a translucent tint of the same hue. Settings → left rail shows the same badge in its foot.
  The sidebar's open state lives in `Shell` so the Home brand can hide immediately when it expands.
* Home send flow: `navigate('/chat/session=' + id, {state:{draft, attachments}})`; `Chat` consumes the
  draft exactly once — guarded by a ref, because StrictMode double-invokes effects (unguarded = double send).
* **Feature gallery** (`components/HomeFeatures.tsx`, `styles/features/home-features.css`) sits under the mode
  and pinned-agent row and covers the whole product, not a sample: 30 cards in five groups — **Agents** (teams
  and CEO agents, sub-agents, custom agents, modes and task modes, side-by-side, profiles), **Work** (board,
  automations, memory, knowledge, skills, per-message context), **Create** (slides, design, artifacts,
  generative UI, voice, web search and scraping), **Connect** (providers and models, channels, connectors, MCP,
  ACP agents, editor integration) and **Run it** (context management, failover, storage and backup, import and
  export, archive, daemon). Every card opens the screen that owns the feature — a `to` route (`/settings?tab=…`
  for a Settings surface) or an `href` for the README-only daemon — so adding a feature means one entry in the
  right group (one array per group, unique SVG pattern id) and nothing else. The header is a designed row —
  the app mark in a 26px accent-tinted tile, "Explore Mythopus", a hairline rule — and each group carries a
  12px faint label. Cards for things the user *adds* show the real brand marks: chat platforms come from the
  server-side channel logo cache (`/api/channels/logos/<kind>`), providers, apps, agents and editors from the
  same favicon service `ProviderLogo`/`ConnectorLogo` use, and MCP/Brand marks are drawn inline (the official
  MCP paths, the app's own `Logo`).
  The prompt column stays 720px; the gallery lives in `.home-stack`, which is `container-type: inline-size`, so
  each grid shows **three** cards per line from 1024px of *container* width, **two** below that (an open
  sidebar narrows the container, not the viewport) and **one** under a 640px viewport.
  **The plates are static, and that is a hard rule.** Each card is one inline SVG drawn from theme tokens
  only — `--bg` for the frame, `--surface-3` fills with `--line` outlines, `--line-strong` for content bars,
  one `--accent` focal element, `--ok` / `--danger` used once where the scene needs a status — built from a
  small kit (`Plate`, `Frame`, `Bars`, `Dots`, `Person`, the `hf-wire` connector and the two `hf-tick` corner
  marks) so all 30 share one drafting-sheet language. Nothing animates: **no keyframes, no transitions, no
  hover motion, no filters, no gradients, no pattern fills** and roughly a dozen nodes per plate. The gallery
  once carried ~25 infinite keyframe animations across ~85 animated elements; that alone is what made Home
  feel heavy on a long page, so do not add motion back — a hover state may change a border, a background or an
  arrow colour and nothing else. Keep new art inside the same kit and node budget (one `Frame`/`Bars`/`Dots`
  call per shape cluster, no per-card `<defs>`), keep the art palette-agnostic (a literal hex colour breaks the
  other 79 palettes), and keep the composition inside the 320x180 viewBox with a 16px margin.
  **Performance is load-bearing:** `.feature-card` is `content-visibility: auto` with
  `contain-intrinsic-size: auto 292px` and `.feature-art` is `contain: paint`, so off-screen cards are never
  styled, laid out or painted and their brand images do not load until they approach the viewport. Never
  remove those two declarations.

### Chat header menu (`ChatActionsMenu.tsx`)

* The three-dot menu in the chat header exposes Rename, Pin/Unpin, Archive/Unarchive, Fork,
  View chat details, Export chat (Markdown/HTML), Download chat (JSON), Side by side,
  Search in chat, Print conversation, New chat, Copy session link, Report a bug,
  Clear conversation and Delete.
* **New chat** navigates to `/` (Home) so the user starts a fresh chat from the home prompt box.
  There are no client-side tabs and no `/chat/tab=` route.
* **Search in chat** opens `SearchDialog` scoped to the current session; the `This chat` /
  `All chats` toggle switches to global search. Selecting a result navigates with
  `state.focusMessageId`, and `MessageList` scrolls to `[data-message-id]` and flashes it.
* **Archive** toggles `sessions.archived`; archived chats leave the sidebar and appear at `/archive`
  (rail archive button above Settings). The chat menu shows `Unarchive chat` when opened on an
  archived chat.
* **Side by side** opens `/side-by-side?left=<id>`; each pane is an independent embedded `Chat`
  and the right pane has its own session picker/swap/close controls.
* **Clear conversation** uses `ClearConversationDialog`: select individual turns or confirm
  `Clear entire chat` twice. The backend deletes whole turns, resets usage, emits `cleared`, and
  `SessionStream` re-snapshots.
* **Download chat** exports JSON; Settings → Data imports it as a new chat. Markdown/HTML exports
  and print are built by `lib/exportChat.ts` (HTML sanitised through `renderBlock`).
* The menu is keyboard-operable (first item focused, arrow keys, Escape returns focus to the trigger)
  and closes on outside pointer-down. Rename/Delete dialogs in `Chat.tsx` close on Escape.

### Chat side panel (`ChatSidePanel.tsx`)

* A 52px right rail mirrors the left app rail and stays visible when the panel is closed. Its buttons
  open the panel on Files, Browser, Attached files, Terminal, Artifacts, Slides or Design; the header button
  toggles it.
* Opening the panel from the header toggle or the rail chevron shows a narrow **Workspace** menu with
  the seven options vertically centered in the sidebar. Choosing one opens the full-width panel with
  no tab bar and a back button that returns to the menu. Clicking a tab directly from the closed rail,
  or an asset card from chat, opens that tab's full panel immediately. The old horizontal tab strip is
  gone.
* Both the left chat-history sidebar and the right panel are resizable. Each has a full-height
  `.resize-handle` on the edge next to the chat: drag with a mouse, pen or touch, use the arrow keys
  when the handle is focused, or double-click to reset. Widths are persisted in `localStorage`
  (`mythopus.sidebar.width`, `mythopus.panel.menu.width`, `mythopus.panel.full.width`). The menu and
  full-panel widths are independent. Until a pane is dragged it keeps its original CSS width
  (`284px` sidebar, `min(320px, 40vw)` menu, `min(720px, 62vw)` full panel, plus the mobile media
  overrides); an inline width is only applied after a drag. Reset removes the inline width and the
  stored key, so the original responsive defaults return. On mobile the right panel is
  `position: fixed` so its handle remains reachable even when the left sidebar is open.
* **Files** browses the session workspace through `/api/workspace/*`: the tree and the file viewer sit
  side by side (stacked by a container query when the panel is narrower than 560px), and the viewer
  highlights the file with the same `highlight.js` bundle the Markdown renderer uses (`lib/highlight.ts`
  maps the extension or shebang; unknown text falls back to auto-detection, files above 200k chars stay
  plain).
* **Browser** (`BrowserPanel.tsx`) is a browser-style preview: address bar, back/forward history, reload,
  copy, open-in-new-tab, chips for the URLs embedded by this chat, and an iframe that loads any http(s)
  URL including `http://localhost:…`. The last URL is kept in `sessionStorage` per chat. `embed_url`
  cards open this tab.
  The frame never points at the site directly: every page is loaded through `GET /api/browser/view?url=`
  (`src/server/routes/browser.ts`), which fetches it server-side, drops `X-Frame-Options` / CSP, injects
  `<base href>` so assets keep resolving against the real origin, and injects a bridge script that
  replays link clicks and GET forms as `postMessage` navigations through the proxy (POSTs and
  `target=_blank` open in a real tab). Without it, sites like `google.com` or `github.com` render a blank
  frame. The frame is sandboxed without `allow-same-origin`, so third-party script cannot touch the app's
  storage or API. Limitations are inherent to an iframe proxy: pages whose UI is built by cross-origin
  XHR (Google results, logged-in apps) render only their shell, so the toolbar always offers opening the
  page in a real browser tab. Cloud metadata hosts are blocked; loopback and LAN stay allowed because dev
  servers are the common case.
* **Terminal** is a real xterm.js terminal backed by a persistent PTY shell on the user's machine
  (`src/terminal/index.ts`, `/api/terminal`). On POSIX it runs the shell under `script`, so `isatty`
  is true, ANSI/256/truecolor output and full-screen programs work; resize is applied with
  `stty -F <pts> rows/cols` (external, so it never echoes into the shell). Windows falls back to
  `cmd.exe` with pipes. Sessions are keyed by chat + workspace in `sessionStorage`, survive panel
  close/tab switches (scrollback is replayed), and are reaped after 30 idle minutes. The toolbar has
  copy, paste, clear, restart and reconnect; Ctrl/Cmd+Shift+C/V copy and paste. Copy takes the selection
  when there is one and otherwise the whole scrollback, captures the selection on `pointerdown` (xterm
  clears it when the click lands outside the terminal) and uses `copyText()` for the `execCommand`
  fallback. `TERM=xterm-256color`, `COLORTERM=truecolor` and `FORCE_COLOR=3` are set on spawn.
* **Artifacts** lists stored assets as type-icon cards. Opening one enters the same focused mode as
  Slides: the panel head is hidden, the panel keeps the full-panel width, and only the artifact viewer
  remains with a **Back** button (Escape also returns) that goes back to the artifact list. `show_artifact_to_user`
  cards use `panelArtifactFocus` to open the same focused view directly from chat. The list starts
  with an **In this chat** section (artifact IDs parsed from this session's `save_artifacts` tool
  output by `lib/sessionAssets.ts`) followed by **All artifacts**; search filters both sections.
  Rendering is type-aware and fills the panel: Markdown, docs, text, code and pretty-printed JSON use
  the full-height scroll body; CSV becomes a real table; HTML fills an iframe; `design` renders in a
  responsive design canvas (desktop/tablet/mobile/custom); `slides` renders in a 16:9 stage scaled
  from 1280×720. A Raw toggle and download stay available.
* **Slides** lists only projects created in the current chat (IDs from `organize_slides` output) as
  block rows with a search field; opening one hides the panel head and shows only the slide viewer.
  **Design** shows only designs created in the current chat (IDs from `present_design` output) on a
  frameless canvas; a `designFocus` from chat may temporarily add a design created elsewhere so its
  **Open** card still works. Unselected designs have a click-to-select overlay; selecting one makes
  its iframe interactive (clicks, forms and scrolling work) and reveals a floating toolbar above the
  design with desktop/tablet/mobile/custom viewports, download, open-in-new-tab and close. The design
  backdrop is transparent, so mobile/tablet previews do not sit on a black rectangle. Drag the empty
  canvas (or enable the hand tool) to pan, use the zoom buttons or wheel/pinch to zoom, and `Fit` to
  show every design. Asset stores publish `assets` events on `/api/ws`, so panels refresh after agent
  tool calls.
* Slide iframes are fixed at 1280×720 and CSS-scaled to the available width, so a deck is never cropped
  in the narrow side panel or on the full slides page.
* At ≤900px the panel overlays the chat instead of shrinking it.

### Slide presentation cards

* `present_slides` does **not** render slides inside the tool block. Completed calls in a turn produce
  a `SlidePresentationCard` after the final assistant text, outside the collapsible Working timeline.
* Each card shows the project name and slide count plus an **Open** button. Open selects the project in
  the right side panel's Slides tab (`panelSlideFocus`), so the deck is visible immediately.
* In embedded/side-by-side chats where there is no right panel, Open falls back to `/slides`.

### Design presentation cards

* `present_design` does **not** render the design inside the tool block or inline in the transcript.
  Completed calls produce a `DesignPresentationCard` after the final assistant text, matching slides.
* Each card shows the design name and an **Open** button. Open selects the design in the right side
  panel's Design tab (`panelDesignFocus`) and centers it on the canvas.
* In embedded/side-by-side chats where there is no right panel, Open falls back to `/designs`.

### Artifact presentation cards

* `show_artifact_to_user` does **not** render the artifact inside the tool block or inline in the
  transcript. Completed calls produce an `ArtifactPresentationCard` after the final assistant text,
  matching slides and designs.
* Each card shows the artifact title, type and filename plus an **Open** button. Open selects the
  artifact in the right side panel's Artifacts tab (`panelArtifactFocus`) and enters the focused viewer.
* `save_artifacts` stays a normal tool row and does not produce a card.
* In embedded/side-by-side chats where there is no right panel, Open falls back to `/artifacts`.

### Connector cards

* `connect_applications_connectors` shows a `ConnectorConnectCard` with the connector logo. While the tool is
  waiting it renders at the assistant-turn level with a **Connect** button (opens the Composio OAuth link in a
  new tab), so it is never hidden behind a collapsed tool timeline. When the connector needs custom OAuth app
  credentials the card shows **Credentials required** and a **Configure** button that opens
  `/connectors?connector=<slug>` with the credentials form already open.
* `Messages.tsx` renders `ConnectorCards` after the turn's tool blocks and final text (pending, connected,
  failed and timed-out states). `connectorStates()` keeps the latest state per slug, so a reconnect in the
  same turn updates the same card instead of stacking duplicates.
* `connector_connect` events drive the card in `stream.ts` and `materialize()`; the snapshot therefore keeps
  the connector name, logo, app URL, OAuth link and status after a refresh.

### `SessionStream` (`src/lib/stream.ts`)

Single source of truth for one session's view.

* `open(id)`: snapshot → `applySnapshot(meta, messages, lastSeq)` → `connect()` (EventSource).
* `applySession(meta)`: applies a server-returned session patch (workspace, provider, model, context
  window) after `PATCH /api/sessions/:id`, without re-snapshotting or touching the event stream.
* `onEvent`: ignores `seq <= lastSeq` (dedupe), mutates the local model, then `schedule()` → one notify
  per `requestAnimationFrame`. Never render per token.
* Updates go through `update(id, patch)` using a `byId` map. Messages are immutable; never patch by
  object identity — that bug made streaming text invisible.
* `reset` event → close and re-`open()` for a fresh snapshot.
* On a `status` transition out of `running` with an unfinished assistant message, the message is closed
  (`done`, `aborted`) so the Working indicator cannot hang after an abort.
* Reasoning timing is derived on the event path: the first `reasoning_delta` sets `reasoningStartedAt`;
  the next text/tool/message_end/status event sets `reasoningEndedAt`. `materialize()` mirrors this so
  snapshots and reloads keep the same duration.
* `es.onerror` lets EventSource auto-reconnect (`retry: 1000` from the server); `?after=` /
  `Last-Event-ID` guarantee no gaps or duplicates.
* `queue` events replace `queuedMessages`; the snapshot carries the same list so a refresh re-renders
  pending prompts without relying on replay.

### Rendering

* `Messages.tsx` — one Mythopus brand per user turn (consecutive assistant messages are grouped), assistant
  content, inline tool rows, error text, and one animated Working indicator while the turn is active: a
  small fast-rotating blue/cyan mesh orb with a cyan pulse ring, white flash, and metallic text shine. No
  per-tool branding, spinner, dots, or streaming caret. User prompts render as GitHub-flavoured Markdown
  inside a right-aligned `var(--surface-2)` block matching the header menu, with attachments inside the
  block. Long prompts collapse to a measured, faded preview; tapping the prompt expands it, and an
  expanded prompt keeps a Show less control. The preview height is recomputed on resize. Clicking a
  truncated prompt expands it; clicking it again (or clicking a short prompt) reveals its sent date/time
  and a Copy prompt button below the block. Clicking assistant text reveals the completion date/time and
  worked duration above the finished-turn action row.
* Tool calls are inline disclosures, never cards: leading tool glyph → monospace tool name → target
  (basename only, truncated with the full value in `title`) → optional diff/count metric. Opening replaces
  the leading glyph with a chevron and reveals a quiet left-rail detail with arguments/output. Running rows
  use the same text shine as `Thought`; completed rows are static. File glyphs come from
  `file-icons-js` via `getClassWithColor` so their original color classes survive; never force a
  `color` on `.tool-file-glyph` and never render absolute paths in the collapsed row.
* Reasoning and tool blocks that precede a text answer collapse into a block timeline: one block stays
  inline, two or more become a single disclosure whose header reads `Working for 3s` while the turn is
  live and switches to an activity summary (`4 steps • 5 files changed • read 6 files • ran 3 commands`)
  once text starts streaming. Each run of blocks before a text block is its own timeline — never merge
  separate runs. Steps = reasoning blocks + other tool calls; reads/edits are deduped by path and failed
  ones are not counted; `shall_tool` calls count as commands. The Working orb stays visible while a
  timeline is active. `data-message-id` stays on each block so search focus can expand the timeline and
  flash it.
* Finished turns end with a quiet action row: copy (green check on success), like, dislike (both animate
  and mark the chosen reaction with a check), retry (latest turn only), and a `…` menu with sent/completed
  date/time, working time, output size, and copy input/output/turn. The completion time also appears above
  the action row when assistant text is clicked. Retry posts `/api/sessions/:id/retry`; the `retry` event
  marks old assistant rows `superseded` so the transcript keeps the append-only event log but renders only
  the new answer.
* Reasoning is an inline disclosure (`Thought`), not `<details>` or a card: brain icon when closed,
  chevron when open, live duration (`Thought for 3s` → `Thought for 1m 3s`), auto-open on the first
  reasoning delta, auto-close when reasoning ends, and an animated text shine only while reasoning is
  active. Completed turns render static text. `aria-expanded`/`aria-controls` are required; keep the
  trigger keyboard-operable and keep a reduced-motion fallback.
* `Markdown.tsx` + `lib/markdown.ts` — GitHub-flavoured: headings, tables, task lists, strikethrough,
  autolinks, nested lists, blockquotes, fenced code with highlight.js, footnotes; HTML sanitised by
  DOMPurify. Output is split into memoized blocks so per-token cost stays flat. Partial/unclosed fences
  and tables must render without throwing.
* Chat rhythm uses one scale: `32px` between turns, `16px` around the brand, assistant body and Working
  row, and `12px` between blocks inside an assistant message. Do not add per-component margins that
  double the flex gaps.
* Auto-scroll: pinned to bottom unless the user scrolled up; "jump to latest" when detached.
* The chat header has a context icon that opens `ContextDashboard`. The ring uses the live request
  estimate from `context_usage` (never the provider's last prompt as a fallback), with the active
  threshold marked on the bar. The Session rows show the exact window, threshold tokens, the provider's
  last prompt separately, the last compaction/sliding pass (`before → after`), model/provider/workspace,
  conversation counts and the active policy. While compaction or sliding runs, the badge and ring show
  `Compacting context…` / `Sliding context…` at the pre-management size. Display only.
* The composer model chip renders the active provider's logo before the model id. `/api/settings`
  includes each provider's `baseUrl` and `docsUrl` so the UI can resolve the logo without another call.
* While the agent is running, the composer keeps the stop button and adds an **Add to queue** button as
  soon as there is text or an attachment. `QueuedPrompts` lists pending prompts above the composer with
  a remove action; the backend drains them FIFO after the current turn. Enter queues instead of aborting.
  On coarse-pointer/mobile input, Enter inserts a newline and sending requires the send button.
* Home and chat drafts are persisted in `localStorage` (`mythopus.draft.<profile>.home`,
  `mythopus.draft.<profile>.chat.<sessionId>`) by `lib/drafts.ts`; a successful send clears the matching
  key. The profile scope comes from `/api/settings.profileId`, so a new profile starts with an empty
  composer.
  `lib/legacyStorage.ts` migrates pre-rebrand `mythgram.*` drafts, sidebar widths and terminal ids to the
  `mythopus.*` keys once at boot. The
  Home → Chat handoff still passes the draft once through router state.

### Settings

`/settings` is a page with a grouped left rail (`?tab=<name>` deep-links to one, `SettingsTab` +
`SETTINGS_TABS` are the allow-list) and a **Report a bug** action in the topbar that is visible on every tab
(prefilled issue on `mythgramx/mythopus`). Groups, in order:
**Models**, **Modes**, **Preferences**, **Custom instructions** · **Context**, **Memory** ·
**Retries**, **Failover**, **Health** · **Search** · **Connectors**, **MCP**, **ACP**, **ACP agents** ·
**Voice** · **Storage**, **Backup**, **Data** · **About**. The groups are data (`settingsNavGroups`) rendered
with hairline dividers; keep the order, add a new tab to its group instead of the end of the list.
**ACP agents** is the external-agent catalogue from
§6.20. Connectors stores the Composio API key, Composio user id and the global "Allow sub-agents to use
connected apps" switch, and links to `/connectors`; the key is masked after saving and "Remove key" clears it.
Models lists
every provider with a logo resolved from the provider's `docsUrl`/`baseUrl` domain (Google favicon
service, initials fallback); the logo is a link to the provider website. Cards also have key entry, save,
"fetch models", model search/selection, manual context (`k`/`m`) + vision overrides, custom headers, and
per-provider reasoning. Custom providers also expose an "Add model manually" form (model id, context
limit, output limit, vision) and a trash button on manual rows.
Preferences starts with the **Appearance** card (Light / Dark / System segmented control, driven by
`useTheme()`), then the active model, default reasoning effort (`default` | `high` | `low` | `medium` |
`max` + custom), generation controls, workspace, and sidebar-size resets. The **Generation** card stores
`temperature` (0–2, blank = provider default); output tokens are bounded by each model's output limit.
The **Sidebar size** card shows `Default size` or
`Custom <n>px` for each pane and can reset the global sidebar, the chat panel menu, the chat panel full
view, or all three. Reset clears the matching `localStorage` keys and dispatches
`mythopus:sidebar-widths-reset`, so mounted resize handles drop their inline width and return to the
original CSS defaults immediately without a reload. Data imports a downloaded JSON chat backup as a new
chat and links to it. About shows datadir/workspace/platform/provider counts.
`settings-main > * { max-width: 980px; margin-inline: auto; }` keeps the page readable and centered on
wide screens.

### Page shell (every screen except the chat)

All non-chat screens are built from the shared shell in `styles/components/page.css`. Do not invent a
per-page head, container or empty state:

```
.page                 scroll container for a full screen
  .page-topbar        fixed-height bar: .page-back, .page-heading (h1 + one-line p), .page-topbar-actions
  .page-body          padding + scroll area
    .page-inner       centered column, width min(1120px, 100%), gap 20px
      .page-section-head   section title + .page-actions (primary action, count, refresh)
      .panel               bordered surface
        .panel-head        title + one-line description + actions (border-bottom)
        .panel-toolbar     search + filters + .panel-count
        .panel-body        rows (`.list-row`) or an `.empty-state`
        .panel-foot        store path / secondary meta
```

* One primary action per page lives in `.page-topbar-actions`; the section head carries only secondary
  actions. Never repeat the old `Done` button — `.page-back` is the way back.
* `Chat`, `SideBySide` and the lazy `PageSkeleton` use the same shell (the skeleton mirrors it so a lazy
  route never jumps). Settings keeps `.page` + `.page-topbar` but uses its own `.settings-layout` /
  `.settings-main` two-column body for the tab rail.
* `.list-row` + `.list-row-icon/-main/-title/-sub/-meta/-side/-actions` is the one row layout; `.stat-strip`
  + `.stat` is the one metric strip; `.empty-state` (or `.empty-state.compact` inside a panel) is the one
  empty state, with at most one call to action.
* Counts read through `plural(n, "connector")` (`webui/src/lib/plural.ts`), never `${n} connectors`.
* A single on/off control is `input type="checkbox" className="switch" role="switch"` (the sliding switch in
  `components/controls.css`), never a tick box. Multi-select lists (tool allow-lists, turn selection, the
  CEO's teams, webhook methods) keep a plain checkbox: a switch promises one immediate state.
* Section labels are sentence case, 12px, `var(--faint)`. No `text-transform: uppercase`, no
  `letter-spacing` on labels, no per-page copies of these rules in `styles/features/*.css`.
* Dropdowns, filters and pickers use `AppSelect` (`components/AppSelect.tsx`), never a native
  `<select>`. Confirmations use `confirmAction()` (`lib/confirm.tsx`, one `ConfirmHost` in `App.tsx`)
  and must be awaited, never `window.confirm` or `alert`.

### Styling rules

Text fields (`input`, `textarea`, `select`) never draw a focus ring and never brighten their border on
focus — the caret is the only focus cue. `foundations/reset.css` kills the UA ring (it renders as a white
glow on the black shell) and no feature sheet may add `:focus` / `:focus-within` border or outline rules
for form fields. Buttons and disclosures keep their `:focus-visible` outlines.

`.field` owns `input` / `select` / bare `textarea` styling in `features/providers.css`. A `<textarea>`
with no `className` inside a `.field` gets the shared control look through
`.field textarea:not([class])`; a textarea that carries a class (`.skill-textarea`, `.mcp-config-input`,
`.knowledge-command`, …) keeps its own rules and must style itself completely.

**Responsive.** One breakpoint scale for the whole app, mobile first, widest last: `1080` (side panels,
two-column editors), `900` (page padding, chat panel overlays, the right panel rail hides), `768`
(settings nav becomes a horizontal strip, sidebar narrows, heroes stack), `640` (list rows stack, card
heads wrap, the composer popovers flip up, forms go one column), `560` (tight controls), `480` (smallest
type and padding, 30px header buttons, Home app band on its own line). A rule belongs to the widest step
that still breaks, lives in the sheet that owns the element (`utilities/responsive.css` for app-wide
chrome, `features/<name>.css` for a screen), and never introduces a new width. Two rules keep small
screens usable and must not be undone: a row's action group is `flex: none` while its text column carries
`min-width: 0` and takes the whole line below `640` (otherwise the text collapses to one word per line),
and a composer-anchored popover opens upward below `768` (downward it ran past the bottom of the screen).

**Themes.** The app ships **80 built-in palettes in seven collections** from one set of tokens, plus
**custom palettes the user builds in the browser**. `:root` and
`[data-theme="light"]` in `foundations/variables.css` hold the default Midnight/Paper tokens; every other
palette in `foundations/themes.css` overrides the same names through
`[data-palette="<id>"][data-theme="<mode>"]`. A component never branches on the palette id, so a new
surface only ever uses a token. Every catalogue row carries `collection: ThemeCollection`
(`core | premium | elegant | beautiful | simple | impressive | attractive | custom`); `THEME_COLLECTIONS`
in `lib/theme.ts` is the ordered metadata (label + one-line description) the gallery renders. The first
seven collections are static; `custom` is filled from the browser's saved themes.

- **Core** — 10 dark + 10 light. Dark: `midnight`, `obsidian`, `forest`, `ocean`, `dusk`, `ember`,
  `wine`, `slate`, `sand`, `nebula`. Light: `paper`, `mist`, `sage`, `sky`, `lavender`, `cream`,
  `blush`, `mint`, `clay`, `pearl`.
- **Premium** — 5 + 5 researched palettes. Dark: `shinjuku`, `polaris`, `rosewood`, `sumi`, `moss`.
  Light: `cortado`, `chantilly`, `solstice`, `atelier`, `glacier`.
- **Elegant** — quiet luxury. Dark: `savile`, `ritz`, `mahogany`, `sapphire`, `juniper`. Light:
  `belgravia`, `vellum`, `greige`, `alabaster`, `champagne`.
- **Beautiful** — soft and atmospheric. Dark: `aurora`, `velvet`, `moonlit`, `orchid`, `sirene`. Light:
  `peony`, `seafoam`, `wisteria`, `peach`, `starlight`.
- **Simple** — near-monochrome. Dark: `ink`, `onyx`, `graphite`, `charcoal`, `stone`. Light: `chalk`,
  `snow`, `fog`, `linen`, `ash`.
- **Impressive** — cinematic contrast. Dark: `cobalt`, `crimson`, `abyss`, `solaris`, `phantom`. Light:
  `signal`, `blueprint`, `voltage`, `limewire`, `sunburst`.
- **Attractive** — warm and inviting. Dark: `mocha`, `teal`, `fig`, `olive`, `denim`. Light:
  `apricot`, `rosewater`, `butter`, `lagoon`, `grape`.

**Custom themes.** The Custom chip is a real collection backed by `lib/customTheme.ts`, not a static
palette list. The editor (`components/CustomThemeDialog.tsx`) asks for seven anchors (`bg`, `surface`,
`fg`, `accent`, `danger`, `warn`, `ok`) in a light or dark mode, shows a live preview, and can edit or
delete an existing theme. `readCurrentColors()` seeds a new theme from the palette currently on screen.
`deriveCustomTokens()` turns the anchors into the **same 64-token contract** every built-in palette has
(surfaces, hairlines, status tints, accent chrome, terminal ANSI, syntax colours, shadows), so a custom
theme needs no CSS block: `apply()` in `lib/theme.ts` writes the tokens inline and clears every custom
token name before switching to a built-in. The body text (`fg`) must keep a 4.5:1 contrast ratio against
`bg`, `surface` and `surface-3`; muted/faint/accent/status/button text is contrast-adjusted with WCAG
floors. Custom themes live in `localStorage["mythopus.customThemes"]` (browser-local, like the theme
choice itself; not in the datadir, profiles or backups), with at most 100 records, unique names against
both built-ins and other custom themes, and a `custom-…` id. The inline pre-paint script parses the same
array and applies the saved token map before React mounts; it deliberately cannot derive colours itself.
The tile preview uses the inline tokens because no `[data-palette]` CSS exists for custom ids. Deleting
the active custom theme falls back to that side's default built-in palette. The editor and store surface
actionable errors when local storage is blocked, a colour is not six-digit hex, a name is taken, or the
text contrast is too low.

Never hardcode a colour in a feature sheet: `#fff` text on a panel, a `rgba(255,255,255,…)` hairline or a
`#242424` scrim silently breaks the other palettes. Accent-driven chrome uses `--accent`, `--accent-rgb`
(a triplet for `rgba(var(--accent-rgb), …)`), `--accent-soft`, `--accent-line`; terminal/syntax colours
use the `--ansi-*` and `--code-*` tokens; status tints use `--danger-soft` / `--warn-soft` / `--ok-soft`.
Elevation is the six `--shadow-*` tokens only — a popup, menu, modal or toast never carries its own
`box-shadow`. Every **dark** palette sets all six to `none`: a black shadow on a near-black shell only
smudges the surface, so surfaces separate with their `--line` / `--line-strong` border instead. Only light
palettes draw a drop shadow (`customTheme.ts` follows the same rule through `SHADOWS_DARK` /
`SHADOWS_LIGHT`). Ring and glow effects (`inset 0 0 0 …`, the Working orb) are not elevation and stay.
Adding a palette means a new block in both `themes.css` and the `THEME_PALETTES` catalogue
(`lib/theme.ts`) plus the pre-paint map in `webui/index.html` (the only duplication, because the script
cannot import TypeScript). `lib/theme.ts` owns the mode (`light` | `dark` | `system`, stored as
`mythopus.theme`), one palette id per side (stored as JSON in `mythopus.palette`), writes `data-theme`,
`data-palette`, the `dark` class, `color-scheme` and the `theme-color` meta, and exposes `useTheme()`
plus `palettesFor(mode, collection)`, `palettesForCollection(collection)` and `premiumPalettes()`. Dark is
the default when nothing is stored — `system` is an explicit choice and resolves each side to its own
saved palette. The inline script in `webui/index.html` applies both attributes before the first paint, so
a themed reload never flashes the default. Two controls set it: Settings → Preferences → Appearance and
the Home theme toggle. The gallery is a **collection browser**, not an 80-tile wall: a chip row
(Core 20, Premium 10, Elegant 10, …, Custom N), the selected collection's one-line description, then Dark
and Light rows with five or ten tiles. The selected chip starts at the active palette's collection. The
Custom collection adds a **New theme** action and a pencil on every custom tile; its count comes from the
live store, so creating, editing and deleting update the chip without a reload. Embedded
surfaces that are not CSS read the same tokens at runtime: the xterm palette (`TerminalPanel.tsx` →
`terminalTheme()`), the OpenUI theme (`generative-ui/theme.ts` → `generativeUiTheme()` and
`ThemeProvider`) and syntax highlighting (`vendor/highlight.css` uses `--code-*`). Text sitting on a
permanently dark chip (the artifact preview hint, the slide card overlay) stays `#fff` on purpose.

Icons come from `lucide-react`; do not add hand-drawn icon SVGs. A destination's glyph lives once in
`webui/src/lib/navIcons.tsx` (`NAV_ICONS` + `<NavIcon name=…>`): the sidebar, the destination pages, the
`/` palette (`KIND_ICONS`) and Settings' nav groups all read that map, so changing an icon there changes
it on every surface at once — never hand-pick a second glyph for the same destination. The two exceptions are brand marks
Lucide 1.x no longer ships: `McpIcon.tsx` (the official Model Context Protocol mark, used by the rail,
sidebar, Settings nav, MCP page and local server logo) and `GithubIcon.tsx` (the GitHub mark on the Home
repository link). The MCP glyph sets its geometry through an inline `style` because `.rail-btn svg` and
friends force `19px` / `stroke-width: 2.75`, which would crush a 180-unit viewBox; the GitHub mark takes a
`size` prop and paints with `currentColor`.

`webui/src/styles/` only, imported exactly once from `main.tsx` (`import "./styles/index.css"`). Each
module is a plain slice of the former single stylesheet, and `styles/index.css` imports them in the
original order — that order *is* the cascade, so do not reorder the imports. CSS variables (`--bg`,
`--surface`, `--surface-2`, `--surface-3`, `--line`, `--line-strong`, `--fg`, `--muted`, `--faint`,
`--hover`, `--active`, `--btn`, …). Palette: background
`#000`, prompt/message surface `#121212`, panels `#0a0a0a` / `#101010`, borders `#1f1f1f` / `#2a2a2a`,
primary button `#ededed`, muted text `#a1a1a1`, faint text `#808080`. Type is Geist (loaded in
`index.html`, with system fallbacks). **No gradients, no glow, no neon** except the Working status
indicator, the user-prompt truncation fade, and the composer abort button's pastel mesh pebble. Subtle
borders, tight radii, small type. The shell is a 52px icon rail; clicking empty rail space or the
bottom sidebar button expands a chat-history sidebar (`Sidebar.tsx`, default 284px, resizable
220–520px via its right-edge handle, collapsed again from its footer or the `×`). The rail exposes the
same grouped tool list in both states (one `navGroups` array in `Sidebar.tsx`, rendered as icons with
tooltips when collapsed and as labelled rows when expanded, with a hairline `.rail-divider` /
`.sidebar-nav-divider` between groups): Memory, Knowledge, Skills · Custom agents, Sub-agents,
Multi-agent, Board · Automations · Artifacts, Slides, Design · Channels · Connectors, MCP, then Archive
and Settings. Do not add a new destination outside a group.
The workspace and model pickers are centered overlays (`.picker-overlay` / `.picker-shell`).

---

## 9. Data reference

### Event types (`src/session/events.ts`)

| Type | Payload |
| --- | --- |
| `status` | `status` |
| `user_message` | `messageId`, `text`, `attachments?` |
| `team_message` | `messageId`, `fromAgentId`, `fromName`, `text` — a message between team agents; renders as a "From <name>" bubble and replays into the conversation as `[Message from <name>]` |
| `memory_context` | `messageId`, `text` — persistent memory appended to that user message in the model input; never rendered in the transcript |
| `mode_context` | `messageId`, `modeId`, `modeName`, `text` — a user-created mode's instructions appended to that user message once when the mode activates; never rendered in the transcript |
| `context_attachment` | `messageId`, `items` (`{kind, id, name, description?, meta?, logo?}[]`), `text` — the `/` palette selection attached to that message; the text goes into the model input, the items render as chips |
| `message_start` | `messageId`, `role: "assistant"` |
| `text_delta` | `messageId`, `text` |
| `reasoning_delta` | `messageId`, `text` |
| `tool_call` | `messageId`, `toolCallId`, `name`, `args` (JSON string) |
| `tool_progress` | `toolCallId`, `stream: "stdout"\|"stderr"`, `chunk` |
| `tool_result` | `toolCallId`, `name`, `output`, `isError`, `durationMs` |
| `subagent_run` | `toolCallId`, `runId`, `agent` — links a tool call to its live sub-agent run |
| `acp_run` | `toolCallId`, `runId`, `agent`, `status` — links a tool call to its live external ACP agent run; the session event also carries `logoUrl` / `website` so the chat card shows the agent's mark |
| `connector_connect` | `toolCallId`, `connector` (`slug`, `name`, `logo?`, `appUrl?`), `url`, `status` (`pending`\|`connected`\|`failed`\|`timeout`\|`needs_auth`), `message?`, `connectedAccountId?` |
| `mcp_connect` | `toolCallId`, `server` (`id`, `name`, `kind` `remote`\|`local`, `logo?`, `url?`), `url?`, `status` (`pending`\|`connected`\|`failed`\|`timeout`\|`needs_auth`), `message?` |
| `speech` | `id`, `mode` (`tool`\|`reply`), `url`, `path`, `text`, `voice`, `durationMs`, `sizeBytes`, `autoPlay?`, `toolCallId?` — a generated clip, rendered as a player at the end of the turn |
| `message_end` | `messageId`, `finishReason?` |
| `continued` | — clears the `Stopped` marker when a user resumes a stopped run |
| `retry` | `userMessageId` — assistant rows after that user message become `superseded` |
| `provider_retry` | `retryId`, `messageId`, `attempt`, `delayMs`, `errorClass`, `message`, `discardPartial` — a failed provider request will be retried; `retryId` groups the attempts and `discardPartial` marks the named assistant message `superseded`; `materialize()` stores the attempt on that message |
| `provider_active` | `providerId`, `providerName`, `modelId`, `modelName`, `index`, `total`, `mode`, `comboId?`, `comboName?`, `comboLogo?`, `chain[]` — the candidate serving this model call |
| `provider_failover` | `fromProvider*`, `fromModel*`, `provider*`, `model*`, `index`, `total`, `mode`, `combo*`, `chain[]`, `errorClass`, `message`, `discardPartial` — the next candidate took over |
| `queue` | `items` — current pending prompts (`id`, `text`, `attachments`, `createdAt`) |
| `cleared` | `all`, `turnIds?` — the event log was rewritten; `SessionStream` re-snapshots |
| `usage` | `promptTokens`, `completionTokens`, `totalTokens`, `cachedTokens?`, `contextWindow?`, `contextTokens?` |
| `context_usage` | `tokens`, `contextWindow`, `method`, `threshold`, `beforeTokens?`, `afterTokens?`, `action?`, `busy?`, `runId?`, `last?` — estimated current request size |
| `context` | `action: compacting`, `method`, `beforeTokens`, `afterTokens`, `removedMessages`, `threshold`, `runId?` — management started |
| `context_compacted` | `summary`, `summaryMessage`, `removedCount`, `removeStart?`, `keptLatestUserIndex?`, `runId`, `beforeTokens`, `afterTokens`, `threshold` |
| `context_sliding` | `removedCount`, `removeStart?`, `beforeTokens`, `afterTokens`, `threshold` |
| `error` | `message` |
| `title` | `title` |

### Settings keys

`default_workspace`, `default_provider`, `default_model`, `reasoning_effort` (defaults to `default`),
`custom_reasoning_efforts` (reusable extra effort tokens, `[]` default),
`temperature`, `pinned_sessions` (array of session ids, sorted first in the sidebar),
`context_method` (`compaction` default), `context_compact_threshold` (90), `context_sliding_threshold` (99),
`context_sliding_remove_percent` (30), `context_subagents` (true), `memory_enabled` (true),
`memory_subagents` (false), `memory_agent_enabled` (true), `memory_agent_interval_minutes` (15),
`generative_ui` (true), `selfheal_interval_minutes` (10, `0` = boot and manual scans only),
`retry_enabled` (true), `retry_classify_errors` (true),
`retry_delays_seconds` (`[5,10,15,25,30,60,120]`), `retry_max_attempts` (0 = forever, maximum 100),
`acp_agent` (`default`, or a custom
agent name used by ACP sessions), `default_permission_mode` (`ask` when absent), `search_provider` (`duckduckgo` default) and `scrape_provider`
(`builtin` default), and the voice keys `voice_enabled` (true), `voice_auto_speak` (true),
`voice_name`, `voice_length_scale` (1), `voice_noise_scale` (0.667), `voice_noise_w_scale` (0.8),
`voice_volume` (1), `voice_sentence_silence` (0.15), `voice_speaker_id` (0), `voice_port` (5180),
`voice_max_chars` (6000). Search credentials live in the same table but are write-only for the browser:
`search_tavily_key`, `search_exa_key`, `search_serpapi_key`, `scrape_firecrawl_key`,
`search_github_token` — `GET /api/settings` deletes them and returns a masked `search` view instead.
MCP settings live in the `mcp_settings` table (`sub_agent_access`), not in `settings`.

---

## 10. Testing & verification

### Automated

```bash
npm test            # 732 tests across src/datadir/**, src/activity/**, src/providers/** (registry, endpoint + body
                    # building, model-list normalisation, streaming against a real compatible endpoint),
                    # src/tools/**, src/modes/**, src/agents/**, src/terminal/**, src/customagents/**, src/context/**,
                    # src/failover/**, src/retry/**, src/composio/**, src/mcp/**, src/acp/**, src/acpclient/**, src/search/**,
                    # src/kanban/** (board/column/card store, WIP, checklist, activity log, archive),
                    # src/scrape/**, src/memory/**
                    # (registry + background memory agent), src/knowledge/**, src/teams/** (types, chat,
                    # manager), src/schedules/** (cron, timezone, next-run, store, tick, webhook), src/voice/**
                    # (speakable text, WAV duration, clip storage, pruning), src/channels/** (store, delivery, adapters),
                    # src/profiles/** (registry, logo generation/validation, per-profile datadir, active marker),
                    # src/permissions/** (mode CRUD, grants, every approval decision, timeout, abort)
                    # src/session/** (incl. the exact replay window) and src/server/** + src/selfheal/**
                    # (SSE vs ?poll=1 over a real HTTP server; self-heal against a real temp datadir);
                    # src/tools/generate_speech/tool.test.ts drives the whole tool against a local fake
                    # Piper server
npm run typecheck   # backend + webui
npm run lint        # oxlint (advisory warnings; async Express handlers are fine in Express 5)
npm run build       # typecheck + UI build
npm run gen:ui-prompt # regenerate src/agents/prompt/generative-ui.md after changing the library or rules
```

When you change a tool, its Zod schema must still produce valid JSON Schema — the suite plus
`npm run build` catch that.

### Streaming / refresh verification (manual recipe)

1. Register a custom provider pointing at any OpenAI-compatible endpoint (for offline testing use a tiny
   mock that implements `/v1/models` and streams `/v1/chat/completions` deltas slowly).
2. Settings → Models: save the provider, fetch models, select one.
3. Send a prompt; confirm tokens appear **while** generation is running, not after it finishes.
4. Mid-generation, hard-reload. Expected: brief loading state → history instantly → stream continues
   from `lastSeq`, no gap, no duplicate, no restart.
5. Click the composer's stop button → only that session aborts; other running sessions keep streaming.
6. Open a second chat while the first streams → both stream independently.
7. **Proxied / cloud check (the case that broke before).** Put a buffering proxy in front of the backend
   — a small server that collects an `text/event-stream` response and answers only when the upstream
   ends — and point Vite at it (`API_TARGET=http://127.0.0.1:2001 npm run dev`). Send a prompt:
   expected, tokens appear **while** it runs (the client notices the silent socket and switches to
   `?poll=1`) and the finished answer appears once, with no refresh and no duplicated text.
   `GET /api/health` → `streaming.polls` rises only in this scenario; on a healthy SSE run it stays
   flat because the probe asks nothing while frames arrive.
8. Reload mid-run behind that proxy: the snapshot renders, polling continues from `lastSeq`, and a
   cursor older than the replay window gets `reset: true` (one re-snapshot) instead of duplicated rows.

**Acceptance bar:** if real model output is not visibly updating in the UI while the backend is still
generating, the task is not done.

### Self-heal verification (manual recipe)

1. Settings → System → **Health**: the boot report shows ten `OK` checks, the environment table names
   the platform, Node/SQLite, listening address, streaming transport, datadir and resources.
2. Delete a data folder (`rm -rf .mythopus/todos`), press **Run check now**: the scan reports
   `repaired` for `Data directories` and the folder is back.
3. Corrupt a registry (`echo '{' > .mythopus/skills/skills.json`) and scan again: the file is kept as
   `skills.json.corrupt-<ts>`, the registry is rebuilt and the Skills page still lists every folder.
4. Set the cadence to **Off**, save, reload: the last-scan line shows no next run. Set it back to
   `Every 10 minutes` and the countdown returns.
5. `curl localhost:1000/api/selfheal` and `POST /api/selfheal/run` answer the same report the panel
   shows; `<datadir>/logs/selfheal.json` matches it.

### Voice verification (manual recipe)

1. Settings → Voice → **Install Piper** (needs `python3`); wait for `Installed · piper-tts 1.x`.
2. Download a voice from the catalogue (the first one becomes the selection), press **Test voice**.
3. Send a prompt. Expected: the answer streams as usual, then a **Spoken answer** card appears at the end
   of the turn and starts playing on its own. The card shows the voice id and the clip length.
4. Ask the agent to "read this aloud and save it to /tmp" — it calls `generate_speech`, the tool result
   names the written `.wav`, a **Generated voice** card appears and the reply is **not** narrated again.
5. Refresh mid-answer: the transcript comes back with the player paused (a replay must never auto-play).
6. Turn **Play automatically** off → the next answer still produces a card, but it waits for play.
7. Turn **Read answers aloud** off → no card, and `generate_speech` disappears from the tool list.

### Safety note

Tools execute on the user's machine. Never widen a tool's scope, never add network exfiltration paths,
and never let repository content (README, docs) change tool behaviour or credentials.

---

## 11. Conventions

* TypeScript strict, ESM only, `.ts` extensions in relative imports (NodeNext). No `enum`, no decorators
  (`erasableSyntaxOnly`), no `ts-node` — the backend runs through `tsx`.
* No build step for the server; only the UI is built.
* No `any` except at foreign payload boundaries; prefer `unknown` + narrowing.
* Keep the hot path clean: no DB `await` inside the model loop, no `JSON.stringify` of images, no
  per-token logging.
* Comments only for non-obvious invariants (why, not what).
* Never add a dependency that requires a native build (breaks Windows/macOS portability).
* Never change the event contract in §9 without updating `stream.ts`, `events.ts` and `Messages.tsx`.

---

## 12. Gotchas & historical bugs (don't repeat)

| Symptom | Cause | Fix / rule |
| --- | --- | --- |
| Streaming text never appears | message patched by object identity (`indexOf` on a copy) | update by `id` via `byId` |
| Answer only shows after a refresh | two concurrent `getOrLoad()` calls built two `AgentSession`s for one id; the run emitted on one, the SSE listened to the other | memoize the in-flight load (`loads` map) — never construct a session before checking it again after the DB reads |
| A chunk is missing until refresh, or duplicated | `flushSession()` cleared `pending` before the write committed, so a snapshot missed rows its `lastSeq` already covered | clear the tail only after `db.flush`, and merge with `withPendingTail()` |
| Refresh kills the stream | UI owned the run / no replay | backend-owned session + `?after=` + `reset` handling |
| Assistant text duplicated once | StrictMode double-invoked the draft effect | one-shot `useRef` guard before sending a draft |
| Spinner never stops after abort | `message_end` never arrives on abort | close open messages on `status` leaving `running` |
| Provider logo missing | favicon blocked or domain has no TLD (e.g. `api.airforce`) | `ProviderLogo` falls back to initials; keep the fallback |
| Router can't match `/chat/session=x` | `session=` is not a param | parse `location.pathname` in `App.tsx` |
| `POST /messages` rejected mid-stream | run already active | queued by design; response `{queued:true}` |
| Provider rejects `image_url` | text-only model, or images inside `tool` messages | gate on `model.vision`, attach as a separate `user` message, offer OCR fallback |
| Session stuck `running` after crash | process died mid-run | boot marks it `interrupted` |
| `node:sqlite` missing | Node < 22.5 | `start.sh` checks the version and refuses to boot |
| OCR downloads a 5 MB model | `tesseract.js` fetches `eng.traineddata` into cwd on first use | gitignored; delete freely |
| Provider returns models with no context/output/vision | `/models` often omits metadata | row shows `metadata`; fill it in the inline editor (source `override`); selection/send is blocked until complete |
| A generated profile logo is blank or nearly empty | the seed's hash happened to set almost no grid bits | `identiconDesign()` tops the grid up to `MIN_FILLED_CELLS`, walking the same bit space from a hash offset so it stays deterministic |
| The default profile has no logo after an upgrade | boot only generated a logo when it created the profile record | generate whenever the default profile's logo file is missing, and never overwrite a logo the user picked |
| A generated logo URL 404s or returns a broken image | the path segment is not a seed (a data URL, a file name, a path) | validate with `isLogoSeed()` and answer 400; the picker only ever sends seeds returned by `/api/profiles/logos` |
| The logo picker repeats designs after Shuffle | the batch was merged into the existing grid instead of replacing it | `loadLogos(true)` clears the list before merging; dedupe by seed as a second guard |
| Metadata override lost after "Fetch models" | refresh deleted every model row | `replaceModels()` must preserve `manual` and `override` sources |
| Claude or Gemini fails with 401/404 on every request | the base URL points at the native API instead of the OpenAI-compatible one | Anthropic is `https://api.anthropic.com/v1` (`+ /chat/completions`), Gemini `https://generativelanguage.googleapis.com/v1beta/openai` — never drop the `/openai` segment |
| An OpenAI reasoning model fails with "Unsupported parameter: 'max_tokens'" | gpt-5/o-series require `max_completion_tokens` | `maxCompletionTokens` on the definition, plus the `api.openai.com` host check in `usesMaxCompletionTokens()` so a custom row pointed at OpenAI gets it too |
| A Claude or OpenAI reasoning model answers 400 about `temperature` | newer models accept only the default value | the compatibility stream drops `temperature`/`top_p` and retries once |
| Gemini models come back as `models/gemini-…` | its compatibility list keeps the native prefix | `normalizeModelList()` strips it; never pre-strip it in the provider definition |
| Claude shows no context/output limits | the Models API reports `max_input_tokens` / `max_tokens`, not the OpenAI field names | `normalizeModelList()` reads them only when `max_input_tokens` is present, so other shapes keep their own meaning |
| Design preview collapses or looks broken | iframe was shrunk to container width instead of using a real viewport | render at a fixed viewport and CSS-scale the whole iframe (`DesignFrame`); use `?embed=1` to hide preview scrollbars |
| Design canvas goes white after a mobile pinch | `setPan` updater dereferenced `pinch.current` after `pointerup` had set it to null, throwing during React render | capture the active pinch object in a local before queuing the updater; never non-null assert refs inside state updaters |
| All design previews flash when one is selected | selection changed the iframe `src` (`embed=1` → `embed=1&scroll=1`), reloading frames, and every `DesignFrame` re-rendered | keep canvas frames permanently `scrollable` (stable `src`/`scrolling`) and memoize `DesignFrame`; only pointer-events change on selection |
| Terminal WebSocket fails through the Vite/cloud proxy | `changeOrigin` rewrites `Host` to `127.0.0.1:1000`; browsers omit `Sec-Fetch-Site` on WS, so the origin check rejected the upgrade | compare `Origin` with `X-Forwarded-Host` as well as `Host` in `isSameOriginRequest` |
| Terminal shows no colors or `isatty` is false | shell was spawned with plain pipes | POSIX sessions run under `script` for a real PTY; keep `TERM=xterm-256color` / `COLORTERM=truecolor` |
| Embedded page renders a blank frame | the site sends `X-Frame-Options` / `frame-ancestors` | load it through `/api/browser/view`; never point the iframe at the site directly |
| Proxied page loses its CSS/images | `<base>` was missing or relative to the proxy URL | inject `<base href="<final upstream URL>">` right after `<head>` |
| Terminal output wraps at the wrong width after a resize | PTY size was never updated | `stty -F <pts> rows/cols` from the server on `resize` messages (never write `stty` into the shell) |
| `terminal.test.ts` fails on CI with only the echoed command in the output | the tty echoes the typed line, so a literal marker satisfied the wait loop before `tty` had printed | wait on a marker the echo cannot contain (`printf '%s\n' '__MYTHOPUS''_TERMINAL__'`) and poll for the `/dev/pts` line instead of asserting it immediately |
| Connected app's tools never appear | account not `ACTIVE`, toolkit disabled, or tool name longer than 64 chars | `checkConnectorStatus()` registers only `ACTIVE` accounts; `registerToolkitTools()` skips invalid names; check the `connector_settings` / `connectors` tables and the server log |
| Connect card is hidden while the tool waits | it was rendered only inside the collapsed tool timeline | `ConnectorCards` renders at the assistant-turn level for pending and settled states |
| Sub-agent has no connector tools | global `subAgentAccess` off or the connector's own `allowSubAgents` off | both gates must be on; `subAgentToolkitSlugs()` also requires `ACTIVE` |
| Catalog shows only ~359 OAuth connectors | `isOAuthToolkit()` matched schemes with `/^oauth/`, dropping `DCR_OAUTH` (452) and `S2S_OAUTH2` (64) | use a case-insensitive `includes("oauth")`; the catalog should expose ~836 OAuth-compatible toolkits |
| MCP server connects but its tools never reach the model | server or tool disabled, or the provider rejects names longer than 64 chars | `manager.ts` clips exposed names and skips invalid ones; check `mcp_servers.enabled` and `mcp_tools.enabled` |
| A card's `…` menu closes and does nothing when an item is picked | the outside-click effect closed on every `pointerdown`, unmounting the menu before the item's `click` fired | close only when the press is outside the menu (`target.closest(".mcp-card-menu-wrap")` / `root.contains(target)`), and close after an item runs |
| Remote MCP connect fails with “no SSE endpoint event” | the server answered `text/event-stream` but never sent the legacy `endpoint` event | `http.ts` tries Streamable HTTP first and falls back once; check the server's transport and URL (`/mcp` vs `/sse`) |
| OAuth sign-in lands on `127.0.0.1` from a remote host | an agent tool called `oauthCallbackUrl()` outside any request, so it fell back to the socket address | the middleware in `server/index.ts` remembers the browser origin for tool-initiated flows; never build a redirect URI from `PORT` alone |
| Connect fails with “Default auth config not found” | toolkit has no Composio-managed credentials | create a `use_custom_auth` config with the toolkit's OAuth scheme; ask for `auth_config_creation` fields when they have no defaults |
| `web_search` says DuckDuckGo served a captcha | DuckDuckGo blocks datacenter/shared addresses with an image captcha (`202` + `anomaly-modal`) | expected: the tool falls back to Bing automatically and says so; add Tavily/Exa/SerpAPI for a search API |
| Bing results look unrelated to the query | Bing relaxes queries it has no good match for | not a parsing bug; check the query, or configure a search API |
| A key looks saved but the tools report a missing key | the credential comes from `TAVILY_API_KEY`-style env fallback while the setting row is empty, or the provider was switched | `loadSearchSettings()` prefers the stored key; the masked view reports `source: "env"` for the fallback |
| A generated page renders as a white card, or the transcript dies | OpenUI theme/boundary missing | keep `ThemeProvider` + `UiBoundary` around `Renderer`; never render a program without them |
| A floating OpenUI inspect button appears bottom-right | `@openuidev/react-lang` auto-mounts its devtools in development | claim `Symbol.for("openui.devtools.autoMount")` in `main.tsx` before the renderer is imported |
| The whole app bundle grows by 2 MB | `@openuidev/*` imported from a main-bundle module | only `GenerativeUi.tsx` may touch it, through `lazy()` |
| A half-typed fence flashes as code text while streaming | the splitter emitted the opening fence as text | keep the partial-tag holdback in `segments.ts` |
| Clicking a generated button wipes the composer draft | the handler reused the composer's `send` | use `Chat.tsx`'s `sendFromGeneratedUi`, which posts without clearing `text` |
| A generated page forgets every slider and field on refresh | `onStateUpdate`/`initialState` were not wired | persist the state map per message in sessionStorage (`generative-ui/state.ts`) |
| A generated HTML page flickers while streaming | `HtmlView` reloads its iframe on every chunk | hold `HtmlView` programs until the fence closes |
| A page with only warnings shows the "could not render" panel | every parse error was treated as fatal | ignore `severity: "warning"` |
| The connect-apps strip squares the prompt box, looks like a second box, or vanishes in one theme | the band was painted on the input surface itself, the shell used a `--bg`/`--surface`/`--surface-3`/`color-mix` ink, or the card had no hairline | `.prompt` is the shell painted with `--prompt-band` (dark = the sidebar panel `--surface`, light = the page/sidebar ink `--bg`, because light palettes paint `--surface` the same as `--field`), `.prompt-card` is the rounded input surface inside it with a `--line` hairline (its bottom corners sit above the band), and `.prompt-apps` is the band on the shell below the card |
| A connect-apps logo is missing, shows initials, invisible, or two apps show the same mark | the logo came from a third-party favicon resolver (Gmail and Drive both resolve to a plain Google "G"), from a URL that 302s with `Cross-Origin-Resource-Policy: same-site` (`mail.google.com/favicon.ico`), or it is a near-black mark on the dark band (GitHub) | each entry carries the app's own favicon, `faviconDark` supplies the brand's light-on-dark variant (GitHub `favicon-dark.svg`) picked from `useTheme()`, Gmail points at the gstatic icon its redirect targets, and a host that blocks hotlinking falls back to initials |
| The connect-apps band shows up in a chat, or the chat composer turns into a framed card with a gap | the band was rendered unconditionally, so the shell stayed a 6px frame around an inner card | `PromptBox` takes `apps` (default `true`, Home); `Chat` passes `apps={false}`, which mounts no `PromptApps` and adds `.prompt--solo` so the shell itself is the input surface (`--field`, 12px padding, transparent borderless card) |
| A form textarea renders as a bright grey box with a drag handle and clipped text | `.field` styled only `input` / `select`, so the `<textarea>` fell back to the UA control | bare textareas are styled by `.field textarea:not([class])` in `features/providers.css`; give a textarea a class only when you also style it |
| Inputs and selects are invisible on the Settings page and in the mode editor | `--field` equals the tone of the card they sit on (both `#282828` in Midnight), so the fill and the `--line` hairline both disappear | form controls use `--surface-2` plus a `--line-strong` hairline (`features/providers.css`, `.search`, and every class-based shell such as `.voice-search` / `.combo-search`); never paint a control with `--field` on a `--surface-3` card |
| A `.field` caption renders as a full-size white heading | the markup is `<label class="field"><span>…</span>`, so `.field label` never matched | `.field > span` shares the 11.5px `--muted` caption rule in `features/providers.css` |
| Scraped Markdown loses `**bold**` inside headings | the emphasis pass ran after the heading pass, or placeholders were restored out of order | keep emphasis first and restore placeholders in reverse order (`extract.test.ts` covers it) |
| Memory text shows up in the chat bubble | the block was written into `user_message.text` | keep it in the `memory_context` event and `eventsToConversation()`, never in the visible message |
| Memory is repeated on every turn | injection ran per message | gate on "no user message in the conversation yet" in `Agent.run()` |
| `memory_search` is offered while memory is off | `toolSpecs()` was called without the `features` flag | pass `{memory}` from `loadMemorySettings()` on every iteration |
| Ask mode still runs a tool | the mode only changed the prompt | pass `tools: []` in `Agent.react()` and reject every call in `executeCalls()` |
| A mode's instructions repeat on every message | `modeContextId` was not restored or compared | compare `mode.id` with `session.modeContextId`, set it before `pushUserMessage`, restore it from `mode_context` events on load |
| A mode's instructions disappear from replay | the block was written only into the live conversation | emit `mode_context` and merge it in `eventsToConversation()`/`modeContextFor()` |
| A chat uses a deleted mode | `mode_id` was left behind | `resolveOptions()` drops a missing mode; `manager.update()` releases its agent only when it still matches |
| A built-in mode keeps an empty icon colour after an upgrade | `alignBuiltinColorsUnlocked()` only paints records it can prove untouched (`updatedAt === createdAt`) | expected: a user who edited or cleared the colour keeps it; pick the colour in Settings → Modes, or bump the catalogue version after resetting the record |
| A built-in mode never appears after upgrading | the catalogue was edited without bumping `BUILTIN_MODES_CATALOG_VERSION`, or its agent name does not exist in `src/customagents/builtins.ts` | bump the version (seeding runs on a mismatch) and check the agent name against the built-in custom agents; `GET /api/modes` reports `missingMaterials` when it is wrong |
| A user's edited built-in mode is overwritten on boot | seeding replaced an existing record instead of skipping it | `seedBuiltinModesUnlocked()` only adds names that are missing; keep it that way |
| A mode shows in the prompt box but activating it does nothing | the mode was accepted while its custom agent or system prompt was gone | keep the materials rule global: `toViews()` sets `available: false`, Home filters on it, and `create`/`update` treat `available: false` as "no mode" |
| A deleted custom agent leaves an unusable mode with no explanation | the mode row was validated only on write | `missingMaterials` is computed on every read and shown in Settings → Modes; deleting an agent hides its modes and flags them, restoring the agent brings them back |
| A hand-written memory/knowledge folder is ignored | the store only read the registry | `reconcileUnlocked()` must adopt files/folders on every list call |
| The memory agent never fires | the timer is armed only by an accepted user message; a rejected send (no model configured) or an aborted queue never arms it | send a message successfully, or use **Run now** in the dashboard; check `memory_agent_enabled` and the master `memory_enabled` |
| The memory agent keeps running after memory is turned off | the agent read only its own `memory_agent_enabled` switch | `loadMemoryAgentSettings()` intersects both (`enabled = master && agent`) and `refreshSettings()` drops the timers and aborts an in-flight pass; the status reports `pausedByMaster` |
| The memory agent runs over and over | something re-armed the timer after a pass | `fire()` must disarm and never re-arm; only `noteUserInput()` sets `armed = true` |
| A provider fails once and is never tried again | the quarantine had no expiry | `PROVIDER_COOLDOWN_MS` (5 min) bounds it; a success clears it immediately |
| A fallback chain cannot be cleared | the route rejected an empty list | `PUT /api/failover/fallbacks` accepts `[]`; only a combo requires an entry |
| A chat keeps a deleted combo | `sessions.combo_id` was left behind | delete clears it in the DB and `resolveOptions()` self-heals a stale id |
| A vision chat cannot fail over to a text model | image parts and `read_image` were sent unchanged | `candidateOptions()` strips both for `vision === false` without mutating the conversation |
| A memory pass sends the main agent's system prompt | the conversation was built from `session.conversation` plus the prompt, or from the raw request | `session.conversation` already excludes the system prompt — never prepend it to the memory request |
| A memory pass rewrites project files | a mutating tool ran without a path check | `guardWrite()` must reject any target outside `.mythopus/memory`; `apply_patch` paths come from `*** Add/Update/Delete/Move to:` lines |
| A delegated task disappears from the member's transcript | the run failed before `Agent.run()` consumed the queue | `execute` drains the queue into `pushUserMessage` on failure |
| A teammate message interrupts the middle of a tool loop as a new user turn | it was queued instead of notified | deliver to a running agent with `chat.notify()`; it lands after the current tool results |
| A team chat title never updates | `team_chats.leader_id` is a team agent id, not a conversation row id | `nameChatFromLeader` checks the conversation's `role` |
| A member keeps nudging itself about a report | the reminder re-armed | `remindReport` fires once per delegation and clears `pending_report_to` |
| `GET /api/teams/chats/:id/agents/:agent` 404s from the UI | the route only matched the team agent id | `findTeamAgentChat` matches the row id or the team agent id |
| A leader reports "Atlas isn't listed as a delegateable team member" | its roster was scoped to its own team, so the CEO that delegated to it was unreachable | a leader's roster is its own team **plus the CEO**; `deliveryDirection("leader","ceo")` is `up` |
| A leader never answers the CEO and no reminder fires | its reminder was skipped while a member was still running, and nothing re-checked afterwards | `scheduleReportSweep()` re-runs `remindReport` for every agent of the chat 1.2 s after any run ends |
| A pinned shortcut starts another chat on every click | the shortcut called the plain create endpoint | pinned shortcuts pass `{reuse: true}`; `createChat`/`createCeoChat` return the newest chat and only create when there is none |
| An unpinned built-in comes back pinned after an upgrade | the catalogue alignment pinned every built-in unconditionally | `alignBuiltinPins()` pins only records still untouched (`updated_at === created_at`); unpinning bumps `updated_at` |
| A team agent polls its teammates and burns tokens instead of stopping | the prompt never said that ending a turn is how it waits, and `get_team_members_status` was described as "monitor delegated tasks"; models also kept calling `shall_tool` with `sleep 30` to "wait" | `teamSection()` explains the run chain, states the stop rule, names every polling command (`sleep 30`, `watch`, `tail -f`, `while true`), allows only one status check before delegating and one sleep for the agent's own process; the tool description and the delegate result repeat it |
| A team leader row shows `pending` forever after the report | `summary()` used `live?.pendingReportTo ?? row.pendingReportTo`, so a cleared live value fell back to the stale row | keep the `??` only for genuinely missing live state; the sweep clears the row |
| The memory run's stream is empty after a refresh | the snapshot returned only the RAM tail | merge persisted `memory_events` with `withPendingTail()`, exactly like a chat snapshot |
| `daemon start` says it worked but the port is served by something else | the health probe accepted any 2xx on the port, including a foreign server or a leftover manual start | `start` must wait for *its own* supervisor (live lock pid === status pid) **and** the port |
| The supervisor never notices a dead server | it listened to `close`, which waits for the stdio pipes; a grandchild kept them open | listen to `exit`; spawn with `node --import <tsx loader>` so the child is the real process |
| A killed server leaves an orphan that keeps the port | `node_modules/tsx/dist/cli.mjs` spawns the entry as a grandchild | never spawn the tsx CLI from the supervisor; use `node --import <loader> <entry>` |
| The systemd unit stays `failed` and never comes back | systemd's default `StartLimitIntervalSec` gives up after 5 restarts in 10s | `StartLimitIntervalSec=0` in `[Unit]`; the supervisor owns the retry policy |
| Port reclaim finds nothing inside a container | no `lsof`/`ss`/`netstat`/`fuser` in the image | `/proc/net/tcp` inode match against `/proc/<pid>/fd` (Linux) |
| `daemon install` thinks systemd exists but there is no user manager | `systemctl --user is-system-running` prints `offline` and exits 1 | accept only `running`/`degraded`/`starting`/`initializing`/`maintenance` |
| `daemon status` reports the wrong port | it defaulted to 1000 instead of the port the daemon was started with | resolve `--port` → `PORT` → `status.json` → 1000 |
| A second `daemon start` fights the first for the port | the lock was only checked by pid, so two supervisors in one process both won | the lock stores a random `owner` and only that owner may re-acquire it |
| `daemon install` stops a working daemon and then fails | the manual supervisor was stopped before the service manager was checked | detect the manager first and bail out before touching the running daemon |
| A schedule fires twice, or its run count is doubled | `tick()` incremented `run_count` and `execute()` incremented it again | only `execute()` counts a run; `tick()` advances `next_run_at` and nothing else |
| A schedule fires again immediately after a restart | `next_run_at` was advanced *after* the run started, so a crash left the old value | advance `next_run_at` before starting the run in `tick()` |
| Webhook signatures never match | the body was parsed by `express.json` first, so the bytes changed | mount `automationHooksRouter` before `express.json` and sign the raw buffer |
| A webhook keeps running twice for one delivery | senders retry and no idempotency window was configured | set `idempotencyHeader` + `idempotencyWindowSeconds`, or a cooldown |
| A scheduled chat never leaves `running` | the run subscribed after the session had already finished, or the status event was missed | the 10 s poll and the `max_runtime_minutes` timeout finalize it; keep both |
| A run row says `error` while its schedule still says `running` | the run row and the schedule row were written in two statements, so a reader could land between them | close both in one transaction (`scheduleStore.finishRunAndSchedule`); never split them again |
| An automation editor preview disagrees with the real run | the preview used its own date math | both must call `nextRunAfter()` |
| A `once` automation stays enabled after firing | `tick()` did not clear it | `tick()` sets `enabled = false` when `nextRunAfter()` returns null |
| The Automations page does not refresh while a run streams | the page polled instead of listening | subscribe to `schedule` / `schedule_run` on `/api/ws` |
| Every answer is spoken twice | the model called `generate_speech` and the automatic narration also ran | `Agent.react()` sets `spokeWithTool`; `narrate()` returns early when it is set |
| A refresh starts the last answer playing again | `materialize()` carried `autoPlay` from the stored event | snapshots drop `autoPlay`; only a live `speech` event may auto-play |
| A spoken clip is missing after a turn | narration errors were rethrown into the ReAct loop | `narrate()` swallows and logs at debug — narration is best effort, never fatal |
| No card appears although voice is on | the reply was shorter than 40 characters after cleaning, or the turn was aborted | expected: `speakReply()` skips both cases |
| Downloading a voice silently replaced the selected one | the download always wrote `voice_name` | only persist the selection when none is set (`init()` and `downloadVoice()`) |
| The settings page shows a different voice than the one used | it rendered the stored value while `resolveVoice()` fell back to another file | `GET /api/voice` returns `settings.voice` already resolved |
| The download progress bar never disappears | the `download` block rendered whenever it was non-null | render it only while `status === "running"` |
| Piper install fails on a Debian image | Python shipped without `ensurepip` | fall back to `pip --target` on `PYTHONPATH`; never require a system-wide install |
| The Piper server keeps the old port after a change | `piper_server.py` was already listening | `updateSettings()` restarts the server when `port` changes |
| A stray `piper_server.py` survives a crash | the pid file was trusted blindly | `ensure()` probes `/health` and the pid before reusing; `stop()` kills the recorded pid |
| The first answer after boot has no audio | `voiceManager.init()` was awaited before the listener | it is `void`-ed at boot; `speak()` starts the server on demand through `ensure()` |
| A webchat file link returns 500 `Not Found` | `res.sendFile` ignores dot-directories by default and `.mythopus` is one | pass `{ dotfiles: "allow" }` |
| The WhatsApp card shows the generic glyph instead of its logo | the card hotlinked `whatsapp.com/favicon.ico`, which answers `400` to a cross-site image request, and Google's resolver is unreachable on some networks | fetch and cache the icon server-side (`/api/channels/logos/:kind` → `src/channels/logo.ts`); never load it from the browser |
| A channel error is sent twice | `manager.start` already emits an `error` event and an `error` status before rethrowing | do not send another error from the channel's catch |
| A new channel shows `disconnected` until the next refresh | the adapter's `setStatus` writes asynchronously while `create` reads the row | capture the last status in `connect()` and await `applyStatus` before returning |
| Webchat **Test** says "send one message first" | webchat has no configured chat id, so there is no conversation to answer | expected; Test is hidden for webchat, open the widget instead |
| The same channel answer arrives twice after a restart | delivery cursor was not persisted | keep `channel_conversations.last_delivered_seq` and pass it to `buildChannelDelivery` |
| A channel chat offers `ask_question_to_user` | `AgentOptions.channel` was not set or `toolSpecs` was called without the feature | set `channel: Boolean(session.channelId)` in `resolveOptions` and pass `{channel}` from `Agent.react()` |
| Telegram ignores a valid chat | `allowedChats` does not contain the numeric chat id | read the `telegram chat <id>` log line or clear the allow-list |
| WhatsApp webhook returns 401 | `appSecret` is set and the HMAC is computed over a parsed body | the webhook router must stay before `express.json`; sign the raw bytes |
| WeChat verification fails | token mismatch or URL not reachable on 80/443 | use the same server token in both places and a public HTTPS URL |
| A custom theme preview tile is blank or ignores its colours | custom ids have no `[data-palette]` CSS block | `ThemeTile` must pass `palette.tokens` inline; only built-ins rely on `themes.css` |
| Switching back to a built-in palette leaves the custom colours behind | inline custom properties survive a `data-palette` change | `apply()` must remove every name from `customTokenNames()` before it writes the new palette |
| A custom theme flashes Midnight/Paper on reload | the pre-paint script only knew the static `PALETTES` map, so `fits()` rejected the custom id | parse `mythopus.customThemes` into `CUSTOM`, accept it in `fits()`, and replay its saved `tokens` before React mounts |
| A saved custom theme looks unreadable | the user could pick text and surface colours with almost no contrast | `deriveCustomTokens()` throws below a 4.5:1 body ratio; the editor shows the error and `readStoredThemes()` skips an invalid record |
| A custom theme disappears on another browser or profile | custom themes are browser-local `localStorage`, not datadir data | expected: say "saved in this browser"; use a backup only for datadir stores, never imply custom themes sync |
| A custom theme cannot be saved or deleted | the browser blocked or filled `localStorage` | `saveCustomTheme()` / `deleteCustomTheme()` throw an actionable message; the dialog surfaces it instead of failing silently |
| A retried answer contains the failed attempt's text twice | the consumer kept the partial assistant message | `streamWithRetry` sets `discardPartial`; reset `messageId`, `assistantText` and `acc` on that notice (all four call sites do) |
| Stop does not stop the run while it waits to retry | the retry sleep ignored the abort signal | use `sleepAbortable(ms, signal)`; it rejects with `AbortError` on abort |
| A bad API key is retried forever | error classification was off or every error was treated as transient | keep `retry_classify_errors` on by default; `auth` / `invalid_request` / `context_length` are permanent |
| A retry never happens because the request is "unknown" | a new provider error shape is not matched | `unknown` is retryable by design; add its status/code/message to `classifyProviderError()` only when it is genuinely permanent |
| The retry card shows the wrong countdown after a refresh | the client reused the snapshot's event timestamp as "now" | `readRetryState()` returns `remainingMs`; the client resets `at` to its own receipt time and counts down from there |
| A completed turn loses its retry history after a refresh | the attempts were only kept in the global live stream | `materialize()` attaches them to the assistant message (`MessageView.retries`); the turn aggregates them, including superseded partial attempts |
| The active retry card disappears when the composer re-renders | the composer read `SessionStream.retry`, which is also the session-meta field name | the live notice is `retryNotice`; the snapshot state is `retry: {active, attempts}` |
| Retry settings break every request after a bad save | stored `retry_delays_seconds` was empty or not JSON | `normalizeRetrySettings()` falls back to the default schedule instead of throwing |
| A gated tool waits forever and the turn hangs | the request had no answer path, or the run was a channel/team/schedule session nobody watches | the gate times out after 3 minutes and aborts with the run; `resolveOptions()` never attaches a gate to channel, team or scheduled chats |
| The approval card shows “(no command)” | `permissionTarget()` read a property off the raw argument JSON string the model streams | `normalizeArgs()` parses a string argument before reading `command` / `file_path` |
| A deleted permission mode stays the default | the mode row was removed but `default_permission_mode` still pointed at it | `DELETE /api/permissions/:id` clears the setting when it names the deleted mode; `resolvePermissionMode()` falls back to `ask` regardless |
| Approving once turns into approving forever | the decision wrote a global grant | `once` writes nothing, `session` keeps the grant on the gate in RAM, only `always` writes `permissions.json` |
| The composer retry notice never clears | `provider_retry` state was not reset on success | clear `SessionStream.retry` on text/reasoning/tool call, `message_end` (except `finishReason:"retry"`), `error` and any non-running status |
| Output only appears after a browser refresh (Cloud Shell preview, corporate proxy, some nginx) | the proxy accepted the `text/event-stream`, forwarded no byte and released the body when the connection ended, so the socket looked open and silent | keep the `?poll=1` JSON transport, the client watchdog/fallback and the response shaping (`X-Accel-Buffering: no`, `Content-Encoding: identity`, the 2 KB prime, `event: ready`, the 10 s `ping`); never replace the stream with a promise that resolves once |
| A reload mid-run duplicates text or always resets | a flush merged several deltas into one database row, so replaying rows for a cursor inside that group was wrong | every flush calls `rememberFlushedRows(id, rows)` and the stream serves the exact tail through `exactRowsAfter`; the database (and `reset`) is only the fallback for a cursor older than the window; `forgetStream(id)` when a chat is deleted |
| The browser polls `?poll=1` every few seconds on a perfectly healthy stream | the probe asked unconditionally | probe only while a run is active and the socket went quiet, or when heartbeats stopped; a healthy run streams deltas continuously and never reaches the request |
| Self-heal never runs periodically although the setting looks fine | an unset/empty stored value became `Number("") === 0`, which means "off" | treat unset/empty as the default; `0` must be an explicit choice (`MYTHOPUS_SELFHEAL_INTERVAL_MINUTES` included) |
| `?tab=health` opens the Models tab | the tab was added to the `SettingsTab` union but not to `SETTINGS_TABS` | the runtime allow-list is what the URL is checked against; keep the two in sync whenever a tab is added |
| A running answer stutters (or a chat looks `interrupted`) every 10 minutes | the automatic self-heal scan ran mid-run — it reads the whole DB synchronously and the zombie sweep writes session rows | automatic scans call `automatic()`, which defers 60 s while any run table says `running` (only a < 150 MB disk pre-empts it); the zombie sweep only ever touches rows this process is **not** running (`sessionManager.live(id)` is skipped) |

---

## 13. Change checklist

**Changing the Home gallery** → `components/HomeFeatures.tsx` (the five groups, the plate kit, the 30
compositions) and `styles/features/home-features.css` (grid, containment, hover). Keep every plate static
(no keyframes, transitions or hover motion), keep the kit and the ~12-node budget per plate, use tokens only,
keep the 320x180 frame with a 16px margin, and keep every card pointing at the screen that owns the feature
(`to` route or `href`). Rebuild (`cd webui && npm run build`), then walk the whole gallery on a dark and a
light palette with the sidebar both closed and open.

**Changing styles** → add rules to the owning module under `webui/src/styles/` (`features/<name>.css` for
a screen, `components/` for shared controls, `foundations/` for tokens). Keep `styles/index.css` import
order unchanged unless the rule must land at a different point in the cascade, and never add a second
stylesheet entry point. A responsive rule goes to the existing breakpoint that already breaks (see
§8 Styling rules → Responsive) and into the sheet that owns the element; then re-check the screen at 320,
390, 640, 768, 900 and 1080 in a device-emulated browser, because a row or a popover that fits at 768 can
still overflow at 320.

**Changing the theme** → `foundations/variables.css` (default token blocks, both modes),
`foundations/themes.css` (every palette), `lib/theme.ts` (`THEME_COLLECTIONS`, `THEME_PALETTES` + `collection`, `palettesForCollection()`,
`premiumPalettes()`, slot persistence, `useTheme()`), `theme.test.ts` (80 built-ins, 8 collection records,
5 + 5 per curated side, unique ids/names, CSS + pre-paint parity), `customTheme.ts` for the custom store,
the inline resolver + palette/bg map + `CUSTOM` parser in
`webui/index.html`, the Appearance collection browser in `Settings.tsx` + `features/appearance.css`, and the
runtime surfaces (`TerminalPanel.tsx` → `terminalTheme()`, `lib/generative-ui/theme.ts` →
`generativeUiTheme()` + `GenerativeUiProgram.tsx`, `vendor/highlight.css`). Add a token instead of a colour,
give every new palette a block in both modes plus its catalogue entry and pre-paint `[mode, bg]`, keep dark
the default when nothing is stored, keep the pre-paint script in sync with `readStoredPalettes()`, and check
several palettes on every surface you touched (sidebar, chat, popovers, modals, terminal, code blocks,
generative UI), including one light palette with a tinted page background. Palette text tokens must keep
WCAG AA (body ≥ 7, muted/accent/status/button ≥ 4.8, faint ≥ 3.2, ANSI ≥ 4.0 on the terminal background).

**Changing custom themes** → `webui/src/lib/customTheme.ts` (seven anchors, token derivation, contrast
guard, localStorage CRUD, change events), `customTheme.test.ts`, the `custom` collection and inline token
application in `lib/theme.ts`, `components/CustomThemeDialog.tsx`, the Custom branch of
`Settings.tsx` (New theme, edit pencil, empty state) and `features/appearance.css`, and the `CUSTOM`
parser in the `webui/index.html` pre-paint script. Keep the derived token set identical to the static
contract (`customTokenNames()`), write the full `tokens` map into localStorage for the pre-paint script,
clear every custom token before applying a built-in palette, keep custom themes browser-local (not in the
datadir or a profile tree), and keep the 4.5:1 body-contrast guard. Run `npm test` and `npm run build`,
then create, edit, switch away and back, reload, and delete a custom theme in the browser.

**Changing a tool** → `tool.ts` (Zod schema), `tool.test.ts`, `ALL_TOOLS`, run `npm test`.

**Changing `lsp`** → `src/lsp/*` (server table, framing, document sync, formatting), the tool schema in
`src/tools/lsp/tool.ts` and its test (a real fake server over stdio, no mocks). Keep 1-based positions in
the schema, keep one client per (server, root), and keep the missing-binary and unsupported-operation
messages actionable.

**Changing an event or the stream** → `src/session/events.ts` (type + `materialize`), `agent.ts` emit,
`webui/src/lib/stream.ts` reducer, `Messages.tsx` renderer; then redo the mid-stream refresh test (§10).

**Changing streaming or the transport** → `src/server/sse.ts` (`streamSession`, `pollSession`, the
prime/`ready`/`ping`/`reset` frames, `STREAM_HEARTBEAT_MS`, `STREAM_PRIME_BYTES`, `sseStats`),
`src/session/replayCache.ts` (+ its test) and **every** flush site that must call
`rememberFlushedRows` (`session/manager.ts`, `subagents/manager.ts`, `context/compact/manager.ts`,
`memory/agent/manager.ts`, `teams/manager.ts`, `acpclient/manager.ts`), `webui/src/lib/stream.ts`
(`transport`, `transportReason`, the probe, `usePolling`, `pollOnce`, the visibility hook),
`src/server/sse.test.ts` (a real HTTP server: SSE replay/live, `?poll=1` batches, reset) and
`src/server/session.ts`-style callers. Keep the JSON batch small and `no-store`, keep SSE the default,
keep replay exact, keep the probe demand-driven, and verify with the buffering-proxy recipe in §10
before shipping. Run `npm test` and `npm run build`.

**Changing self-heal** → `src/selfheal/index.ts` (`CHECKS`, severities, `SelfHealManager`,
`loadInterval`, the persisted report, the `selfheal` WS event), `src/selfheal/port.ts`,
`src/server/routes/selfheal.ts` (+ the mount and `start({port, host})` in `src/server/index.ts`),
`src/server/routes/settings.ts` (`selfheal_interval_minutes`), `webui/src/lib/types.ts` /
`lib/api.ts` (`SelfHealStatus`), `components/SelfHealSettings.tsx`, `SETTINGS_TABS` + the
`settingsNavGroups` entry in `Settings.tsx`, and `styles/features/selfheal.css`. Keep every repair
non-destructive (only disposable categories, missing folders recreated, corrupt files backed up),
keep `0` = boot/manual only, keep one scan at a time, keep the report on disk, and run
`npm test` (the suite uses a real temp datadir and SQLite).

**Changing persistence** → `schema.ts` (idempotent `CREATE … IF NOT EXISTS`), `repo.ts`,
`worker/writer.ts` statement allow-list, and preserve the 2 s flush invariants. Add an idempotent
`ALTER TABLE … ADD COLUMN` migration in `src/db/index.ts` when adding a session column (see `archived`).

**Changing providers** → definition file + `registry.ts`; keep metadata inference in `metadata.ts`
(the UI depends on `contextWindow` / `vision` to render overrides correctly). A first-party lab must use
its official OpenAI-compatible endpoint (`openai` `/v1`, `anthropic` `/v1` with the OpenAI SDK layer,
`gemini` `/v1beta/openai`) and its models.dev key as `metaKey`. Set `maxCompletionTokens` when the API
rejects `max_tokens`, and extend `normalizeModelList()` — not the definition — when a `/models` response
uses its own field names. Run `npm test` (it drives streaming, tool calls, usage and model discovery
against a real compatible endpoint) and verify the provider in Settings → Models: key saved, models
fetched, one live streaming reply.

**Changing MCP servers** → `src/mcp/*` (transports, OAuth, store, manager), the three tools in `src/tools/`,
`src/server/routes/mcp.ts`, `src/session/events.ts` + `webui/src/lib/stream.ts` for `mcp_connect`,
`webui/src/pages/Mcp.tsx`, `components/McpLogo.tsx`, the `McpConnectCard` in `Messages.tsx`, the Settings MCP tab,
and `styles/features/mcp.css`. Keep exposed names `^[a-z0-9_]{1,64}$`, keep the three management tools in
`SUB_AGENT_BLOCKED_TOOLS`, keep both sub-agent gates, and verify a real local (stdio) and remote (HTTP) server:
connect → tool listing → a live tool call → per-tool toggle → disconnect. Also verify an agent-initiated
`connect_remote_mcp` OAuth link redirects to the public origin, not `127.0.0.1`. Run `npm test` and `npm run build`.

**Changing Composio connectors** → `src/composio/*`, the two tools in `src/tools/`, `src/server/routes/connectors.ts`,
`webui/src/pages/Connectors.tsx` (credentials dialog), the Settings Connectors tab,
`ConnectorConnectCard.tsx` / `ConnectorLogo.tsx`, and the `connector_connect` event in
`src/session/events.ts` + `webui/src/lib/stream.ts`. Keep every OAuth scheme (`OAUTH1`, `OAUTH2`, `DCR_OAUTH`,
`CIMD_OAUTH`, `S2S_OAUTH2`), keep the two management tools in `SUB_AGENT_BLOCKED_TOOLS`, keep every catalog page,
and verify managed, DCR and custom-credential connects → tool registration → chat card with a mock Composio
server. Keep the SQLite tables (`connector_settings`, `connectors`) and the legacy JSON migration in
`src/composio/store.ts`; run `npm test` and `npm run build`.

**Changing retries** → `src/retry/index.ts` (schedule, classification, `sleepAbortable`,
`streamWithRetry`), `src/providers/types.ts` (`ProviderErrorClass`, `StreamChunk.retry_notice`), the four
consumers (`src/agents/agent.ts`, `src/subagents/runner.ts`, `src/memory/agent/agent.ts`,
`src/context/compact/agent.ts`), `src/session/retryState.ts` (`RetryTracker`, `readRetryState`),
`src/session/events.ts` (`provider_retry`, `MessageView.retries` + `materialize`), the session/run
snapshots that carry `retry`, the settings route/defaults (`retry_*`), Settings → Retries,
`webui/src/lib/stream.ts` (`retryNotice` + `retryHistory`), `RetryStatus.tsx`, `Messages.tsx`,
`Chat.tsx` and `styles/features/retry.css`. Keep one shared policy, keep aborts fatal, keep partial output
discarded, keep the default schedule 5/10/15/25/30/60/120 with the last delay repeating, keep unlimited
retries the default, keep the live UI to the compact expandable composer strip (no transcript card), keep
the attempt history on the turn after a refresh, and run `npm test` plus a real provider failure (mock 503
→ retry → answer, and a socket drop mid-stream).

**Changing provider failover** → `src/failover/*` (plan, store, types), `src/retry/index.ts`
(`candidateOptions` adaptation and the hand-off), `src/server/routes/failover.ts`, the
`provider_active` / `provider_failover` events in `src/providers/types.ts` + `src/session/events.ts`
+ `src/session/retryState.ts`, `sessions.combo_id` + `repo.clearSessionCombo`, the failover plumbing in
`src/agents/agent.ts`, `src/subagents/runner.ts`, `src/memory/agent/*`, `src/context/compact/*`,
`src/teams/manager.ts` and `src/acp/runtime.ts`, `webui/src/lib/stream.ts`, `FailoverSettings.tsx`,
`PromptBox.tsx`, `Home.tsx`, `Chat.tsx`, `types.ts`/`api.ts` and `features/failover.css`. Keep the
combo replacing (not extending) the chain, keep the cooldown bounded, keep quarantine from locking the
app out, keep `discardPartial` honest, and keep the text-only adaptation for image requests. Run
`npm test` and `npm run build`.

**Changing task modes or modes** → `src/agents/prompt/task-modes.md` (the expanded per-mode contracts —
keep each section a full manual with a skills list whose slugs exist in `src/skills/builtins.ts`, and keep
`taskModes.test.ts` green),
`src/agents/taskModes.ts` (marker parsing, cache, `SWARM_TOOLS`) and `src/agents/prompt/system-prompt.md`
(the four-mode overview), `src/modes/*` (registry, validation, pinned mode, prompt block),
`src/modes/builtins.ts` (the built-in catalogue + `BUILTIN_MODES_CATALOG_VERSION`), the `task_mode` /
`mode_id` columns in `src/db/schema.ts` + `src/db/index.ts` + `src/db/repo.ts`, `src/session/manager.ts`
(`create`/`update` ignore a mode whose `available` is false), `src/session/*`
(`taskMode`, `modeId`, `modeContextId`, `mode_context` event/replay, snapshot), `src/agents/agent.ts`
(Ask passes no tools and refuses calls; Plan instructions; `allowedToolsFor()` keeps the swarm tools when
a custom agent narrows the toolset; mode injection), `src/server/routes/modes.ts`,
`src/server/routes/sessions.ts`, `PromptBox.tsx`, `Home.tsx` (pass only `available` modes),
`Chat.tsx`, `ModesSettings.tsx` (red material warning), `ModeIcon.tsx`, `ModeIconPicker.tsx`,
`src/modes/icon.ts` + `webui/src/lib/modeIcon.ts` (the two halves of icon validation), the Settings tab,
`types.ts`/`api.ts`/`stream.ts`, and `features/modes.css`. Keep Ask genuinely tool-free at both the spec
and execution layers, keep Plan before mutation, keep Swarm's three delegation tools in the spec list,
keep one pinned mode, keep a user-created mode tied to a real custom agent, keep seeding non-destructive
(never overwrite an existing name, never validate the agent at seed time), keep the instruction refresh
limited to records the user never edited (`builtinSyncedAt`), keep the materials rule global
for built-in and user modes, keep unavailable modes hidden from the prompt box but listed in Settings,
keep the mode row on Home only, keep icon markup validated on the server and sanitized again before
rendering, and run `npm test` plus `npm run build`.

**Changing a built-in mode contract** → edit the text in `src/modes/builtins.ts`, keep the seven-part shape
(the standard, `### Before you start`, `### The work`, `### Skills to read first`, `### Gates`,
`### Deliver`, `### Disqualifying shortcuts`), and name only real skills from `src/skills/builtins.ts`
(check with `list_skills` or the catalogue) so `modes.test.ts` keeps passing — it enforces the order, a
minimum length, at least three skill references and that every slug resolves. Bump
`BUILTIN_MODES_CATALOG_VERSION` or existing installs keep the text they already have, then verify a real
chat streams the block once (`mode_context`) and that Settings → Modes shows the new instructions.

**Changing prompt context or custom instructions** → `src/promptcontext/index.ts` (catalogue, rendering,
selection validation, the `file` kind and its workspace guard), `src/promptcontext/files.ts` (workspace
file search for `@`), `src/instructions/index.ts` + `instructions.test.ts`, the `instructions`,
`promptContext` and `sessions` routes (`context` on `/messages` and `/continue`), `src/session/*`
(`QueuedMessage.context`, `context_attachment` event, `MessageView.context`, `materialize` +
`eventsToConversation` replay, `contextAttachment.test.ts`), `src/schedules/*` (`context_json`,
`normalizeScheduleInput`, `manager.execute`), `webui/src/components/PromptContext.tsx` (palette state,
chips, `PromptContextTextarea`), `PromptContextMenu.tsx` (portal, placement, list and states),
`promptContextUtils.tsx` (kind icons, file glyphs, highlighting), `PromptBox.tsx`, `Home.tsx`, `Chat.tsx`
(`contextPalette`), `Messages.tsx`, `QueuedPrompts.tsx`, `pages/Automations.tsx`,
`InstructionsSettings.tsx`, `lib/types.ts` / `lib/api.ts` / `lib/stream.ts` and
`styles/features/prompt-context.css`. Keep the selection on one message only, keep the
catalogue resolved at send time (never trust the client's label), keep the chips in the event log so replay
and retry agree, keep custom instructions opt-in (never injected automatically), and keep the palette in a
portal with measured placement so no ancestor can clip it. Run `npm test` and `npm run build`.

**Changing storage or backup** → `src/storage/zip.ts` (writer + reader, CRC32, no dependencies),
`src/storage/index.ts` (`storageOverview`, `clearStorage`, `createBackup`, `stageRestore`, `wipeData`),
`src/server/routes/storage.ts`, `src/server/lifecycle.ts` (`scheduleServerRestart`),
`webui/src/components/StorageSettings.tsx`, the Settings tabs and the profile menu, `lib/api.ts` /
`lib/types.ts` and `styles/features/prompt-context.css`. Keep the backup dependency-free, keep `logs/`,
`cache/`, `voice/env/`, `voice/audio/` and `daemon/` out of the archive, keep only disposable categories
clearable, keep the restore swap a rename that leaves `.replaced-<ts>` behind, and keep the
`DELETE ALL DATA` confirmation phrase on both the route and the UI. Verify a real backup → restore round
trip and a delete-all before shipping, then run `npm test` and `npm run build`.

**Changing profiles** → `src/profiles/index.ts` (registry, active marker, logo decode/generation/storage,
per-profile data dirs, delete rules), `src/profiles/identicon.ts` (design, minimum fill, PNG encoder) and
their tests, `src/datadir/index.ts` (active-profile resolution and profile-scoped
paths), `src/server/routes/profiles.ts` (CRUD + the `logos` catalogue/render endpoints),
`src/server/lifecycle.ts` + the respawn/daemon branch in
`src/server/index.ts`, `/api/health` and `/api/settings` (`profileId`), `webui/src/components/ProfileAvatar.tsx`,
`ProfileMenu.tsx`, `ProfileDialog.tsx` (generated-logo grid, infinite scroll, upload), `webui/src/pages/Profile.tsx`,
`webui/src/lib/useProfileRestart.tsx`,
`drafts.ts` (keep draft keys profile-scoped), `App.tsx` (`/profile`), `Sidebar.tsx` (rail + footer menu),
`types.ts` / `api.ts` and `features/profile.css`. Keep the default profile mapped to the base datadir,
keep every other profile on an empty `profiles/<id>/` tree, keep the restart hand-off (detached child
outside the daemon, exit inside it), keep a logo (generated seed or upload) required on create, keep
generated logos deterministic per seed with no bundled image and no new dependency, keep the active profile
undeletable, and run `npm test` plus `npm run typecheck`; verify a real switch (create → switch → empty
chats/settings → switch back).

**Changing the system prompt** → `src/agents/prompt/system-prompt.md` (the foundation: 16 numbered
sections, `SYSTEM_FOUNDATION` through `OUTPUT_FORMAT`), `src/agents/prompt/compose.ts` (placeholders,
memory-block swap, `composeSystemPrompt()`), `src/agents/systemPrompt.test.ts` (section order, size
budget, every `ALL_TOOLS` name, placeholders, persona append) and this file. Keep the foundation first and
a persona appended after it — never replacing it — so a custom agent, a mode's agent, a team seat and a
sub-agent all inherit the tool, path, memory and output rules. Keep `${workspaceRoot}`, `${memoryDir}`,
`${knowledgeDir}`, `${platform}`, `${date}` and the `<!-- memory:start -->`/`<!-- memory:end -->` markers
intact; the renderer and the Settings → Memory switch depend on them. Keep the prompt under the 100k-char
budget the test enforces (it is injected on every request), reference tools by their real names, and run
`npm test` plus a real chat on the live sandbox after any edit.

**Changing the agent loop** → keep it unbounded, keep tool results as `tool` messages in the conversation,
keep `status` transitions consistent so the Working indicator never hangs.

**Changing session loading or persistence** → `src/session/manager.ts` (`getOrLoad` in-flight dedupe,
`flushSession` + `withPendingTail`), `src/session/events.ts`, `src/session/manager.test.ts`; keep exactly
one live object per session id and never clear the RAM tail before the write commits.

**Changing context management** → `src/context/*`, `src/agents/agent.ts` / `src/subagents/runner.ts` call
sites, `src/session/events.ts` (`context_*` events + replay), `src/server/routes/context.ts`, the Settings
Context tab, and `ContextRunsDialog.tsx`. Never touch the system prompt or the latest user input; keep
`removeStart`/`removedCount` consistent between live compaction and `eventsToConversation()`. Verify both
methods with a real or mock provider, including a long tool loop and a sub-agent run. Run `npm test`.

**Changing memory or knowledge** → `src/memory/index.ts` / `src/knowledge/index.ts` (registry + reconciliation),
`src/util/localSearch.ts`, the `memory_search` / `knowledge_search` tools and their tests,
`src/server/routes/memory.ts` / `knowledge.ts`, `src/server/index.ts` + `src/acp/main.ts` (store bootstrap),
`src/agents/agent.ts` (first-request injection + prompt markers), `src/session/events.ts` (`memory_context`
+ `eventsToConversation`), `src/subagents/runner.ts` + `runtime.ts` (`memory_subagents`), the Memory/Knowledge
pages, Settings → Memory, and `features/memory.css` / `knowledge.css`. Keep the transcript free of the memory
block, keep injection on the first user message only, and run `npm test`.

**Changing the memory agent** → `src/memory/agent/*` (settings, prompt, `runMemoryAgent`, `MemoryRun` buffer,
`MemoryAgentManager` timer + flush), `src/session/manager.ts` (`armMemoryTimer` on an accepted message),
keep the memory master switch `memory_enabled` authoritative over the agent (effective `enabled`,
`pausedByMaster`, abort on disable, `409` on a manual run),
`src/db/schema.ts` (`memory_runs`, `memory_events`, `memory_schedules`) + `src/worker/writer.ts` allow-list,
`src/server/routes/memory.ts` (`/agent/*`), `src/server/routes/settings.ts` (`memory_agent_*`), the boot/shutdown
hooks in `src/server/index.ts`, `MemoryAgentDialog.tsx` + the brain button in `Chat.tsx`, Settings → Memory, and
`features/memory-agent.css`. Keep the main context system-prompt-free and untruncated, keep writes inside
`.mythopus/memory`, keep one live run per chat, keep the timer armed only by a user message (never re-armed by a
finished pass), keep the 2 s flush + RAM-tail contract, and run `npm test` plus `npm run build`.

**Changing the built-in skill catalogue** → add the complete upstream folder under `src/skills/builtin/<name>/`
(SKILL.md + references/scripts/templates, never a lone SKILL.md), write its `SOURCE.md` (repo, path, commit,
licence, trims), add the row to `BUILTIN_SKILLS` in `src/skills/builtins.ts` with a real category, and **bump
`BUILTIN_SKILLS_CATALOG_VERSION`**. Keep every skill inside the requested topics (UI, slides, docs, sheets,
CSV, media, writing, mobile, 2D/3D games, agent capability, browser), keep `agent-browser` and
`playwright-cli` in the list, and keep `src/skills/builtin` in the `tsconfig`/`oxlint` ignore lists. Run
`npm test` (`src/skills/skills.test.ts` enforces folder completeness, provenance, topic coverage and the
non-destructive seeding rules) and check the Skills page badge and the restore card in the browser.

**Changing skills** → update `src/skills/index.ts`, the `create_skill` / `list_skills` tools, `src/server/routes/skills.ts`,
`webui/src/pages/Skills.tsx`, and keep `skills.json` rows `{name, description, path}` with an absolute SKILL.md path.
Run the skill tool tests and verify delete/repair/import from the Skills page.

**Changing custom agents** → `src/customagents/*`, `src/server/routes/customAgents.ts`, `webui/src/pages/CustomAgents.tsx`,
the Home agent picker, and the `sessions.custom_agent` migration in `src/db/index.ts`. A custom agent is a main
agent: keep the normal `AgentSession` path (SSE, queue, 2 s flush, refresh replay) and verify a restricted tool
list is respected in a real chat. Run `npm test` and `npm run build`.

**Changing the daemon** → `src/daemon/*` (`supervisor.ts` lifecycle, `proc.ts` platform helpers,
`service.ts` unit generation, `state.ts` lock/status, `logs.ts` rotation, `cli.ts` commands), the
`daemon*` scripts in `package.json`, the README "Run as a daemon" section and this file. Keep two
layers (OS service → supervisor → server), keep the single-process `node --import <loader>` entry,
keep restart on `exit`, keep the health watchdog and the capped backoff (never give up), keep the
`/proc` port fallback, and run `npm test` plus a real `daemon start` → kill the child → `daemon
status` → `daemon stop` cycle.

**Changing automations** → `src/schedules/*` (cron parser, next-run math, trigger/webhook validation,
store, manager), `src/db/schema.ts` (`schedules`, `schedule_runs`, `sessions.schedule_id`) + the
`ALTER TABLE` migration in `src/db/index.ts`, `src/server/routes/automations.ts` and
`automationHooks.ts` (keep the hooks router **before** `express.json`), `src/session/manager.ts`
(`create({ scheduleId })`), `src/session/bus.ts` (`schedule`, `schedule_run`), the seven
`schedule_*` tools in `src/tools/` (+ tests, `schedule_shared.ts`, `SUB_AGENT_BLOCKED_TOOLS`),
`webui/src/pages/Automations.tsx`,
`lib/api.ts` / `lib/types.ts` / `lib/ws.ts`, the rail button in `Sidebar.tsx`, `App.tsx` (lazy route +
`PageSkeleton`), and `styles/features/automations.css`. Keep the preview and the tick on the same
`nextRunAfter()`, keep `next_run_at` advanced before a run starts, keep webhook auth on the raw body, and
verify a real fire (a schedule set one minute ahead), a manual run, a signed webhook, pause/resume,
rotate-secret and the run history before shipping. Run `npm test` and `npm run build`.

**Changing the chat header menu** → `ChatActionsMenu.tsx` and the action handlers in `Chat.tsx`;
keep "New chat" navigating to `/`, keep SearchDialog scope defaulting to the current chat, and verify
the menu in the browser. Export/import formats live in `manager.exportSession` / `importSession` and
`lib/exportChat.ts`; clear ranges live in `manager.clear`.

**Changing design presentation** → `DesignPreview.tsx` (`DesignFrame` fixed viewport scaling),
`DesignCanvas.tsx` (pan/zoom/layout toolbar), `Messages.tsx` design cards, `Chat.tsx` `openDesign`,
`ChatSidePanel.tsx` Design tab, and `src/server/routes/designs.ts` (`?embed=1`). Designs never render
inline in the transcript; the final-output card opens the canvas. Verify desktop/tablet/mobile/custom
layouts and zoom/pan in the browser.

**Changing the terminal** → `src/terminal/index.ts` (spawn, PTY, resize, reaper), `src/server/terminal.ts`
(WS protocol), the `/api/terminal` route in `src/server/index.ts`, and `TerminalPanel.tsx`. Keep the
shell persistent across panel close/tab switches, keep PTY resize external (`stty -F`), and verify
colors, `cd` persistence, reattach scrollback, restart and interactive programs on POSIX.

**Changing sub-agents** → `src/subagents/*` (a built-in prompt stays a full manual — the five sections,
real skill slugs, named tools — and a prompt edit needs a `BUILTIN_SUB_AGENT_CATALOG_VERSION` bump), the
three tools, `src/server/routes/subagents.ts`,
`webui/src/pages/SubAgents.tsx`, the Sub-agents tab in `ChatSidePanel.tsx`, `Messages.tsx` (`subagent_run`
Open row), and `lib/subAgentBus.ts`. Keep forbidden tools blocked, keep only the final text as the tool
result, and keep background output at `.mythopus/sub-agent/output/<name>/<run-id>.md`.

**Changing the team prompts** → `src/teams/prompt.ts` (roster block, event model, protocol, role blocks) and
its test `src/teams/prompt.test.ts`, plus the wording of the three team tools and `reportReminder()` in
`types.ts`. Keep the roster scoped by the runtime, keep the event model and the "stop instead of polling"
rules in every role, and keep `teamSection()` appended after the user's own persona. Run `npm test`.

**Changing CEO agents** → `src/teams/*` (`CeoRecord` + `delegationDirection` in `types.ts`, the `ceo_*` store
functions, `createCeoChat` + `roster(chatId, forAgentId)` + `sweepReports` in `manager.ts`), the `ceo_agents`,
`ceo_agent_teams`, `ceo_chats` tables and `sessions.ceo_id`, `src/server/routes/ceos.ts` + `src/server/index.ts`,
`MultiAgent.tsx` (Create CEO dialog, CEO cards), `TeamAgentRail.tsx` (CEO → leaders → members dropdown),
`Chat.tsx` (CEO badge) and `features/teams.css`. Keep the roster scoping (CEO → leaders, leader → own team +
CEO, member → own team), keep the `down`/`up` bookkeeping in `deliver()`, keep every agent's conversation on
the normal `TeamAgentChat` flush path, and run `npm test` plus `npm run build`.

**Changing multi-agent teams** → `src/teams/*` (types, store, chat, manager, prompt), the avatar layer
(`src/teams/avatars.ts` + `avatars.test.ts`, `webui/src/components/AvatarPicker.tsx`,
`webui/src/lib/avatar.ts`, the `/api/teams/avatars` routes in `src/server/routes/teams.ts` and
`features/teams.css`; keep seeds validated, rendering deterministic, built-in avatars non-destructive and
the picker usable at 44px), `src/db/schema.ts`
(`teams`, `team_agents`, `team_chats`, `team_agent_chats`, `team_agent_events`) + `src/worker/writer.ts`
allow-list, `src/db/repo.ts` (`deleteSession` cascade), the three tools in `src/tools/` (+ their tests),
`src/subagents/tools.ts` / `src/acp/tools.ts` (blocked lists), `src/agents/agent.ts` (`TeamToolRuntime`,
notifications, `teamSection`), `src/session/events.ts` (`team_message` + replay), `src/session/bus.ts`,
`src/context/*` (`parentKind: "team"`), `src/server/routes/teams.ts`, `src/server/index.ts`, and the UI
(`pages/MultiAgent.tsx`, `components/TeamAgentRail.tsx`, `pages/Chat.tsx` team mode, `lib/api.ts`,
`lib/types.ts`, `features/teams.css`). Keep one conversation per agent, keep agent-to-agent messages out of
the queue, keep the three tools blocked for sub-agents/ACP, and verify a real delegation end to end
(leader → member run → report → leader answer) before shipping.

**Changing ACP** → `src/acp/*` (transport, handlers, session mapping, blocked tools), `bin/mythopus.js`,
the `bin`/`files`/`tsx` entries in `package.json`, `/api/acp` + Settings → ACP, and the README section.
Keep stdout protocol-only, keep `AgentRunSession` in sync with `src/agents/agent.ts`, keep the editor JSON
a single `npx --yes mythopus` command, and verify with `npm test` plus a real editor or the stdio probe
(`initialize` → `session/new` → `session/prompt`).

**Changing the ACP client** → `src/acpclient/*` (types, presets, store, connection, run, manager), the six
tools in `src/tools/` (+ their tests) and `src/subagents/tools.ts` (keep all six blocked for sub-agents),
`src/db/schema.ts` (`acp_agents`, `acp_sessions`, `acp_runs`, `acp_events`) + `src/worker/writer.ts`
allow-list, `src/server/routes/acpAgents.ts` + `src/server/index.ts`, `src/session/events.ts` (`acp_run`
+ `materialize`), `webui/src/lib/stream.ts`, `webui/src/components/AcpAgentsSettings.tsx` /
`AcpLogo.tsx`, the Settings `acp-agents` tab, the side panel ACP tab + `Messages.tsx` cards, and
`styles/features/acp-agents.css`. Keep one ACP session per (chat, agent), keep the 2 s flush + RAM-tail
contract, keep the six tools out of reach of sub-agents, keep permission auto-approval explicit, and
verify with `npm test` (a real child process, no mocks) plus a real agent: connect → tool call → chat card
→ Open → panel stream.

**Changing search or scraping** → `src/search/*` (providers, settings, masked view), `src/scrape/*`
(extraction, Firecrawl), the four tools in `src/tools/`, `src/server/routes/settings.ts`, the Settings
Search tab in `webui/src/pages/Settings.tsx` + `features/search-tools.css`, and the `search` block in
`webui/src/lib/types.ts` / `api.ts`. Keep credentials write-only for the browser, keep the env fallback,
keep every provider the UI offers, keep the tools out of `SUB_AGENT_BLOCKED_TOOLS`, and run `npm test`.

**Changing generative UI** → `webui/src/lib/generative-ui/*` (library, map, theme, rules), `npm run gen:ui-prompt`
(the prompt is generated, never edited), `src/generativeui/index.ts`, the `generative_ui` setting in
`src/server/routes/settings.ts` + Settings → Preferences, `GenerativeUi.tsx` / `GenerativeUiProgram.tsx`,
`Messages.tsx`, `segments.ts` + `state.ts` and their tests, `library.test.ts` (add any new component to the
smoke program), and `styles/features/generative-ui.css`. Keep the renderer behind the `lazy()` boundary, keep
the fence splitter streaming-safe, keep `onSendMessage` out of the composer draft, keep `Query()`/`Mutation()`
out of the prompt, and verify a real answer renders and reacts (slider/checkbox/form) before shipping.

**Changing voice / speech** → `src/voice/*` (installer, server + `piper_server.py`, catalogue, speech,
settings), `src/tools/generate_speech/` (+ test, `ALL_TOOLS`, `ToolSpecFeatures.speech`,
`SUB_AGENT_BLOCKED_TOOLS`, `ACP_BLOCKED_TOOLS`), `src/agents/agent.ts` (`speech` option, `voiceReady`,
`narrate`), `src/server/routes/voice.ts` + `src/server/index.ts` (mount, init, shutdown),
`src/session/events.ts` (`speech` + `materialize`), `webui/src/lib/stream.ts`, `SpeechCard.tsx`,
`VoiceSettings.tsx`, `Messages.tsx`, Settings → Voice, `styles/features/voice.css`. Keep narration
best-effort (never fatal), keep one clip per turn (`spokeWithTool`), keep snapshots non-autoplaying, keep
`materialize()`/`stream.ts` in sync, and keep the master switch hiding both the narration and the tool.
Verify with `npm test` and the manual recipe in §10.

**Changing channels** → `src/channels/*` (types, catalog, store, manager, blocked, util, widget,
logo, adapters), `src/db/schema.ts` (`channels`, `channel_conversations`, `channel_state`, `channel_outbox`,
`sessions.channel_id`) + `src/worker/writer.ts` allow-list, `src/server/routes/channels.ts` (keep the
webhook router before `express.json`), `src/server/index.ts` (mount + init), `src/datadir/index.ts`,
`src/agents/agent.ts` (`channel` option + no generative-UI prompt), `webui/src/pages/Channels.tsx`,
`lib/types.ts` / `lib/api.ts`, `Sidebar.tsx` + `App.tsx` (`/channels`), `styles/features/channels.css`,
and `docs/channels.md`. Keep one chat per conversation, deliver only the final text/speech/files, keep
`last_delivered_seq` idempotent, keep the busy notice and the queue, keep the UI-only tools filtered,
keep secrets write-only, and verify a real webchat round trip (text, file, running notice, stop) before
shipping. Run `npm test` and `npm run build`.

**Changing permissions** → `src/permissions/*` (types, store, gate) and its test, the `tool_permission` /
`tool_permission_resolved` events in `src/session/events.ts` + `webui/src/lib/stream.ts`, the
`sessions.permission_mode` column + `ALTER TABLE` migration, `sessionManager.create/update` +
`resolveOptions()` (never gate channel/team/scheduled sessions), `Agent.executeCalls()`, the session
snapshot (`permission`, `permissionGrants`), `src/server/routes/permissions.ts` + the two session routes,
`PermissionPicker.tsx`, `PermissionModeDialog.tsx`, `PermissionRequestCard.tsx`, `PromptBox.tsx`,
`Home.tsx`, `Chat.tsx`, `lib/api.ts` / `lib/types.ts` and `styles/features/permissions.css`. Keep
built-ins uneditable, keep `ask` the fallback for a missing or deleted mode, keep a denial a normal tool
result (never an exception), keep the timeout and abort paths answering `cancel`, and verify a real
approve/deny round trip with a mock provider before shipping. Run `npm test` and `npm run build`.

**Changing kanban** → `src/kanban/types.ts` (records, templates, kinds), `src/kanban/store.ts` (board,
column, card, checklist, activity, WIP rules, archive), the `kanban_*` tables in `src/db/schema.ts` +
`src/worker/writer.ts` allow-list, `src/server/routes/kanban.ts` (keep the `kanban` WS announce), the eight
`src/tools/kanban_*` tools (+ tests, `kanban_shared.ts`), the Kanban section of
`src/agents/prompt/system-prompt.md`, `webui/src/pages/Kanban.tsx`, `KanbanCard.tsx`,
`KanbanCardDialog.tsx`, `KanbanBoardDialog.tsx`, `lib/kanban.ts`, `lib/api.ts` / `lib/types.ts` /
`lib/ws.ts`, `Sidebar.tsx` + `App.tsx` (lazy route) and `styles/features/kanban.css`. Keep WIP enforcement on
both the move and the create path, keep the activity log append-only, keep the keyboard move alongside drag
and drop, keep `session_id` on agent-created cards, and verify a real round trip (board → card → drag →
agent tool call → refresh) before shipping. Run `npm test` and `npm run build`.

**Shipping** → `npm run typecheck && npm test && (cd webui && npm run build)`, then
`./stop.sh && ./start.sh` and walk the manual checklist in §10.
