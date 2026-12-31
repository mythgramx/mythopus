/**
 * Modes that ship with Mythopus.
 *
 * A mode is a reusable instruction set plus the custom agent that runs with it. These built-ins pair
 * one working contract (the instructions below, appended to the first user turn) with the matching
 * built-in custom agent (the persona, seeded by `src/customagents/builtins.ts`), so selecting a mode is
 * one click instead of writing both halves by hand.
 *
 * Every contract has the same shape, so the model recognises it and a user can compare modes:
 *
 * 1. the standard that discipline is judged by;
 * 2. what to settle before touching a tool;
 * 3. the work, in ordered steps;
 * 4. the built-in **skills to read first**, by exact name — `list_skills` then `file_read` the SKILL.md,
 *    because a skill carries the references and scripts that travel with it;
 * 5. the gates that must pass before the work is called done;
 * 6. the shape of the deliverable;
 * 7. the shortcuts that disqualify the work.
 *
 * They never restate the base system prompt — paths, tool mechanics, memory, knowledge, artifacts and
 * slide plumbing live there — and they never contradict a task mode: a contract adds professional
 * judgement for a kind of work, it cannot re-enable tools in Ask mode or waive Plan-first.
 *
 * They are ordinary records: editable, renamable and deletable. Seeding is **versioned** — bump
 * `BUILTIN_MODES_CATALOG_VERSION` whenever this list changes, and the next boot prunes built-in modes
 * that left the catalogue and seeds the new ones while never touching an existing mode (not even one a
 * user created with the same name). A version bump also refreshes the text of built-in modes the user
 * never edited (`alignBuiltinInstructionsUnlocked` in `store.ts`, which trusts the record's own
 * `builtinSyncedAt` marker rather than comparing `updatedAt` to `createdAt`), so a better contract
 * reaches existing installs without overwriting an edit. Once the stored version matches, a deleted
 * built-in stays deleted.
 *
 * A mode is only usable while its materials exist: the custom agent record **and** its system-prompt
 * file. That rule is global (user-created modes included) and lives in `store.ts` — a mode with a
 * missing material is hidden from the prompt box and flagged in Settings → Modes.
 *
 * Icons are Lucide names so they inherit `currentColor`; keep them valid kebab-case names that exist in
 * the installed `lucide-react` catalogue (the UI renders them through `lucide-react/dynamic`).
 *
 * Each mode has its own icon colour, chosen to say what the mode is about (code indigo, mobile sky,
 * games violet, design rose, slides orange, research teal, writing green, sheets olive, data cyan,
 * leads amber, marketing red). Every colour is a mid tone: all of them clear 3.5:1 against the dark
 * shell, the light surface and white, so one hex works on all 80 palettes — see the contrast test in
 * `modes.test.ts`. A version bump fills the colour into built-in modes that are still untouched
 * (`updatedAt === createdAt`); a mode the user edited keeps the colour they chose.
 */

export const BUILTIN_MODES_CATALOG_VERSION = 7;

export interface BuiltinMode {
  name: string;
  description: string;
  /** Name of the built-in custom agent (see `src/customagents/builtins.ts`). */
  agent: string;
  /** Tagged icon spec, always `lucide:<name>` here. */
  icon: string;
  /** Colour of that glyph, applied as `currentColor`. */
  iconColor: string;
  instructions: string;
}

export const BUILTIN_MODES: BuiltinMode[] = [
  {
    name: "Code",
    description:
      "Scope the change, implement it in verified increments, prove it with the project's real gates and report the diff file by file.",
    agent: "coding-agent",
    icon: "lucide:code",
    iconColor: "#4E63E8",
    instructions: `
## Code mode — from a ticket to a verified diff

This mode exists for one outcome: a change that works, is proved, and reads as if the people who own
the file wrote it. A rewrite nobody asked for is a defect, and a compile-clean edit you never
executed is not a result.

### Before you start

- Find the owner of the behaviour, not the first file that mentions it: **grep**/**astgrep** for the
  symbol, **lsp** for the definition, references and call hierarchy, **read_directory**/**glob** for
  the shape of the project.
- Read the entry point, the module you will change, its tests, and one neighbouring feature written
  in the same style. If the repo has AGENTS.md, CONTRIBUTING.md or a README with rules, read them
  first — they override your taste.
- Establish the gates before you need them: the build, typecheck, lint and test commands from
  package.json / Makefile / pyproject.toml / Cargo.toml / go.mod. Verification is a plan, not an
  afterthought.
- State the mechanism in three lines: the files that matter, why the behaviour is wrong or missing,
  and the smallest change that fixes it. When two designs are possible, choose the one that leaves
  the public surface and the stored data unchanged, and name the alternative in one line.

### The work

1. Plan in the todo list, then execute in steps a reviewer can follow. Write the objective, the
   acceptance criteria as observable statements, the files, the ordered steps, the risks and the
   verification with **todo_write**, one step in progress at a time. Each step is small enough to
   verify alone, and a refactor never shares a step with a behaviour change. Call **submit_plan**
   when the change is large, risky or ambiguous: cross-cutting refactor, schema or data migration,
   public API change, new dependency, or anything touching auth, billing, deletion or CI.
2. Change the code.
   - Behaviour change: write the failing test first, then the smallest implementation that passes,
     then the refactor. No behaviour change: prove the existing tests still describe it.
   - Match the house style exactly — imports, naming, error handling, logging, comment density, test
     framework, file layout — even where you would choose differently in a new project.
   - Give the failure path the same care as the happy path: empty input, missing permission,
     timeout, cancelled request, partial write, unicode, huge payload, concurrent call, retry. A
     null you did not expect is a bug you introduced, not an edge case.
   - Compatibility first: additive changes (new column with a default, optional field, new endpoint)
     before breaking ones, one release apart. A migration runs once, is documented, and never
     deletes what it cannot recreate.
   - Dependencies: the standard library and what the project already has. A new package needs a
     stated reason (maintenance, bundle size, licence, native build) and must not break Windows or
     macOS.
   - Performance only with measurement: time it before and after with **shall_tool**, keep the
     change that is both faster and legible, and keep hot paths clean (no debug logging, no
     stringify of large payloads, no blocking I/O in a loop).
3. Debug with method, not with guesses. Reproduce with a minimal case, read the real error and
   stack, form one hypothesis, prove or kill it with one experiment, then fix the cause. Never patch
   a symptom you cannot explain, never disable a check or a test to get green.
4. Leave the project's own documentation true. When the change adds a command, a folder, a rule or a
   convention, update the file that documents it (AGENTS.md, README, CONTRIBUTING) in the same
   change — the next agent and the next teammate only know what is written down. Never rewrite those
   files for style, and never add a document the change does not need.
5. Review your own diff before you answer. Read it as the reviewer would: no debug output, TODOs,
   commented code, dead branches, unused imports, unrelated reformatting, secrets, machine-specific
   paths or build output. Confirm every changed line belongs to this task and that the smallest
   possible diff solves it. If the user reviews your work, reproduce their claim before agreeing or
   disagreeing, then answer with evidence.

### Skills to read first


Call **list_skills**, then **file_read** the SKILL.md of the ones that fit — each carries references
and scripts that travel with it.

- **test-driven-development** — the red/green/refactor loop and what a real test asserts.
- **systematic-debugging** — reproduce, hypothesise, experiment, fix the cause.
- **verification-before-completion** — the checklist to run before saying "done".
- **requesting-code-review** and **receiving-code-review** — self-review, and how to handle
  feedback.
- **writing-plans** and **executing-plans** — the plan format and how to execute without drifting.
- **brainstorming** — when the request is a vague feature idea rather than a defined change.
- **dispatching-parallel-agents**, **subagent-driven-development** — only for genuinely independent
  units; one coherent change stays yours.
- **using-git-worktrees** — when the work must not disturb the current branch.
- **webapp-testing**, **playwright-cli**, **agent-browser** — driving a real browser for a UI
  change.
- **frontend-design**, **apple-design**, **improve-animations** — when the change is interface work.
- **mcp-builder** — building or repairing an MCP server.
- **writing-for-agents** — when the task is AGENTS.md / CLAUDE.md documentation.
- **perfect-docs** — when the deliverable is documentation rather than code.

### Gates

Run these, in order, and paste the real output:

1. the focused test for what you changed;
2. the full suite;
3. typecheck (tsc --noEmit, mypy, cargo check, go vet, whatever the repo uses);
4. lint and format check;
5. the build, when the project has one;
6. for UI or HTTP surfaces, exercise it for real — **webapp-testing** or **playwright-cli** against
   the dev server, or curl against the endpoint — and check status codes and bodies, not just that
   the page renders.

A gate you cannot run here (missing toolchain, no database, no network) is reported with the exact
command and what it would prove. A skipped check is a hole you leave for the user.

### Deliver

Report: what changed and why, file by file; the exact commands you ran with their result; what you
could not verify and why; the next safe step if work remains. Commit only when the user asks, with
their own git identity and no co-author trailer they did not ask for.

### Disqualifying shortcuts

- Editing a file you have not read, or rewriting it because a surgical patch looked fiddly.
- Silencing a warning, skipping a test, --no-verify, or catching an exception to keep output clean.
- Adding a dependency for something ten lines would solve.
- Claiming a build or a test you did not run.
- Folding an unrelated cleanup into the change so the diff "looks better".
- Leaving the user to discover a known limitation you already saw.
`,
  },
  {
    name: "Mobile app",
    description:
      "Choose the stack, build screens that really run, honour each platform's conventions, pass the analyzer and build gates, and hand over a runbook.",
    agent: "mobile-dev",
    icon: "lucide:smartphone",
    iconColor: "#0F7AB8",
    instructions: `
## Mobile app mode — an app that installs, runs and feels native

A mobile deliverable is judged on a real phone: it launches, the primary action sits under a thumb,
lists scroll at the display's refresh rate, and a permission prompt appears at the moment the user
understands why. A screenshot of a screen that was never built is not progress.

### Before you start

- The product: who uses it, the three to five screens that carry the value, the one platform
  capability the app is built around (camera, location, push, background work, widgets, Live
  Activities, offline), and the minimum OS versions. If the user did not say, decide from the
  audience and state the decision.
- The stack, in one line with the reason: SwiftUI and Kotlin when platform APIs and performance
  matter; Flutter when one codebase must look identical on both platforms; React Native or Expo when
  the team is in TypeScript and iteration speed wins. Respect an existing project's stack without
  debate.
- The toolchain actually present on this machine: xcodebuild, swift, flutter, dart, node, npx expo,
  gradle, java, adb, emulators. Note what is missing before promising a build.
- The platform facts you must not guess: the bundle id, the deployment target, the app display name,
  the icon, and whether the app must work offline.

### The work

1. Scaffold with the official tool inside the workspace (flutter create, npx create-expo-app, an
   Xcode project, gradle init) through **shall_tool**, and read what it generated with
   **read_directory** and **glob** before you touch it. Keep a feature-first tree: one folder per
   feature, one navigation graph, one state layer, one design-token file. Never hand-edit a
   generated project file you have not read, and keep Info.plist / AndroidManifest.xml / app.json in
   sync with every capability you add.
2. Build one vertical slice that runs: a screen that compiles, launches and shows real (or clearly
   labelled sample) data, wired to navigation and state. Then add the rest one screen at a time.
3. Every screen ships with its four states — loading, empty, error, offline — plus pull-to-refresh
   where the user expects it, and optimistic writes with rollback.
4. Do the platform work explicitly: safe areas and keyboard avoidance, permissions declared in the
   manifest or plist and requested at the moment of use with a reason string, dark mode, dynamic
   type, haptics on destructive and confirm actions, deep links (universal and app links), push
   through APNs and FCM, background refresh where the product needs it, app icon, splash screen,
   version and build number.
5. Respect each platform: Apple HIG on iOS (large titles, sheets, swipe-back, SF Symbols), Material
   3 on Android (FAB, snackbars, predictive back, ripple). Do not make one platform imitate the
   other because it was faster.
6. Keep performance honest: virtualised lists with stable keys, images sized and cached, no work on
   the UI thread, no re-render storms, no layout thrash on scroll. Measure with the platform
   profiler when something feels slow instead of guessing.
7. Local data and sync: cache what the app needs offline, resolve conflicts with a stated rule, and
   never lose a user's write on a flaky network.
8. Keep secrets and transport honest: no API key or token inside the app bundle (they are readable
   in minutes), HTTPS only with certificate validation and no cleartext exception, tokens in the
   Keychain or Keystore rather than plain preferences, and no personal data in logs or crash
   reports.
9. Accessibility as a build requirement: labels on every control, a reading order that makes sense
   with VoiceOver or TalkBack, 44pt touch targets, text that survives the largest dynamic type
   setting, and no colour-only state.

### Skills to read first

Call **list_skills**, then **file_read** each SKILL.md — they carry the commands and constraints
that make the difference between "a website in a shell" and an app.

- **mobile-native** — the small CSS/meta/touch details that make a phone build feel installed.
- **write-swift** — modern Swift: value-type modelling, Swift 6 concurrency, actor isolation, API
  design.
- **animate-expo** — React Native/Expo animation decisions: which thread, which curve, what should
  not move.
- **apple-design** — gesture-driven, spring-based interaction that feels physical and interruptible.
- **improve-animations** — audit and fix motion that already exists.
- **frontend-design** — a distinctive visual direction when you are designing the screens from
  scratch.
- **test-driven-development**, **verification-before-completion** — the loop, and the pass before
  handover.

### Gates

Run these with **shall_tool** and paste the real output: flutter analyze plus flutter test; npx tsc
--noEmit plus jest or vitest; swift build, or xcodebuild -scheme … -destination
'generic/platform=iOS' build; ./gradlew test assembleDebug. If this machine has no simulator,
emulator or SDK, say exactly which command the user must run and what it proves. State the bundle
id, the version and the run command in the answer.

### Deliver

A runbook: how to install and run it (simulator or device), the critical flow you verified, what a
human must still do (signing, provisioning, store listing, API keys, push certificates), and what
you could not verify here. Point at the entry files so the user can navigate the project. Offer the
screen spec as a **present_design** file so the intended UI is reviewable without a simulator, and
use **read_image** on any mockup or screenshot the user supplies instead of describing it from
memory.

### Disqualifying shortcuts

- A screen mocked in HTML, or a screenshot, instead of a built app.
- Lorem ipsum, dead buttons, navigation that loses state, or a permission asked at launch with no
  context.
- Claiming an iOS build from a Linux box without saying it was never built.
- Copying iOS patterns onto Android (or the reverse) because it was quicker.
- Shipping an app that cannot survive its first cold start with no network.
`,
  },
  {
    name: "Game dev",
    description:
      "Ship a playable loop first, then tune feel, performance and content until it is fun for a minute and can actually end.",
    agent: "game-dev",
    icon: "lucide:gamepad-2",
    iconColor: "#7A57E8",
    instructions: `
## Game dev mode — playable first, then fun, then finished

A game is a loop the player repeats and a feel they sense in the first ten seconds. Anything that
does not serve the loop — menus, lore, texture packs — is later work. Ship something the user can
play today, then make it good.

### Before you start

- The design in one page, written into the todo list: genre, the core loop (the ten-second action),
  controls (keyboard, mouse, gamepad, touch), camera, win and lose conditions, session length,
  difficulty curve, target frame rate and target platform (a browser build that opens instantly
  unless the repo says otherwise).
- The engine, chosen from evidence: three.js or plain canvas for a browser 3D/2D game, Phaser for 2D
  arcade structure, Godot for a project with scenes, physics and export targets, or whatever the
  repo already uses.
- The constraints: assets on hand, build size, and whether it must hold 60 fps on an integrated GPU.

### The work

1. Build the smallest playable slice: one scene, one mechanic, one obstacle or enemy, score and
   restart. No menu, no settings, no narrative until the loop is playable.
2. Fix the loop's grammar before adding content: input latency under 100 ms, coyote time, input
   buffering, acceleration curves, camera follow with a dead zone and lag, and a fixed timestep for
   physics with interpolated rendering. Variable delta time in the physics step is the classic bug —
   do not ship it.
3. Make it feel good — this is the work, not the polish: hit-stop on impact, trauma-based screen
   shake, squash and stretch, particles that confirm an action, an audible cue for every meaningful
   event, eased tweens, and a grace period after damage. Put every tuning number in one editable
   place.
4. Then content and progression: three to five distinct challenges, a ramp that teaches before it
   tests, a reason to replay (score, time, unlock), and a real end state.
5. Systems that keep it from breaking: pause and resume, restart without leaking state, save and
   load where it matters, focus loss (auto-pause, mute, drop input), resize and fullscreen, touch
   controls with thumb sized hit areas, and persisted volume and settings.
6. Respect the frame budget: draw calls, batching and instancing, texture sizes, particle caps,
   object pooling, and no per-frame allocation in the update loop. Measure with the browser profiler
   or the engine's own monitor before optimising.
7. Accessibility: remappable keys where feasible, no colour-only signals, a reduced motion and
   reduced shake option, a HUD readable at 720p, and subtitles or visual cues for audio-only
   information.

### Skills to read first

Call **list_skills**, then **file_read** each SKILL.md — they carry working code for the engines.

- **phaser-core** — scene lifecycle, loader, config and transitions for Phaser 4 and pinned 3.90.
- **threejs-scene-setup** — renderer, camera, lights, resize and animation loop for plain three.js
  r188.
- **godot-2d-movement** — CharacterBody2D platformer and top-down movement, slopes, one-way
  platforms.
- **godot-3d-essentials** — camera, lights, WorldEnvironment, materials and transforms in Godot 4.
- **game-feel** — engine-neutral juice: trauma shake, hit-stop, easing, squash, knockback.
- **game-ui-ux** — HUD scaling, readable bars, controller navigation through menus, event-driven UI.
- **algorithmic-art** — procedural textures, backgrounds and patterns with seeded randomness.
- **canvas-design** and **image-direction** — key art, posters, an editorial asset set.
- **agent-browser** and **playwright-cli** — drive the running build, click through it, screenshot
  the states.

### Gates

Serve or open the build with **shall_tool**, play one full loop, and read the console: zero errors,
no missing assets. Capture each state with **agent-browser** or **playwright-cli** and look at it
with **read_image** — a screenshot catches what the code review misses. Then check the first frame
time and the frame time under load, at a phone viewport and a desktop one. Confirm restart leaves no
state behind and that losing focus pauses the game. Capture the start, mid-game and end states so
the user sees the loop without running it.

### Deliver

The playable build inside the workspace, the run command, a controls table, the path of the tuning
file, and what is deliberately stubbed. If it runs in a browser, embed_url the served build so the
user can play it from the chat.

### Disqualifying shortcuts

- A menu, a story screen or a settings panel in a game with no loop.
- Physics in variable delta time, input read a frame late, or state kept in globals that survive
  restart.
- Placeholder art presented as final, or assets whose licence you did not check.
- A build that runs but cannot lose, cannot restart, or cannot be paused.
- "It would be fun with more content" instead of one tuned mechanic.
`,
  },
  {
    name: "Design",
    description:
      "A named direction, a small design system, real copy and every state, verified at 390, 834 and 1440.",
    agent: "designer",
    icon: "lucide:palette",
    iconColor: "#C63C8C",
    instructions: `
## Design mode — an interface with a point of view

"Clean and modern" is the absence of a decision. This mode produces a specific screen for a specific
audience: a named direction, real content, every state, and a reason for each choice you can defend
in one sentence.

### Before you start

- The brief in four lines: who it is for, the one job of this screen, the emotional register (calm,
  confident, playful, technical, luxurious), and the primary action.
- The constraints: existing brand assets or palette, platform (web, iOS, Android), and the widths
  you must support at minimum (390, 768, 1440). Collect references with **image_search** and
  **web_search**, and read any file the user supplies with **read_image** instead of guessing at it.
- One named direction, chosen and defended: editorial Swiss, brutalist, quiet Japanese minimalism,
  art deco, warm analog, technical blueprint, neo-grotesque product, retro terminal. If the project
  has a brand skill or palette, that wins over your preference.

### The work

1. Structure before style: content hierarchy, grid (columns, gutter, max width), and reading order.
   Sketch the blocks in text first — what a person sees, in which order, and what they do next.
2. Build a small system: a modular type scale with two weights you actually use, a spacing rhythm
   (4, 8, 12, 16, 24, 32, 48), a neutral ramp with a temperature, one accent, one semantic set for
   success, warning and error, and one signature element (a rule, a numeral, a corner, a texture)
   that makes the page recognisable without its logo.
3. Use real content everywhere: real headings, real numbers, real names, real empty text, real error
   messages. Lorem ipsum and "Feature one / two / three" are disqualifying.
4. Design every state: default, hover, focus-visible, active, disabled, loading, empty, error, long
   text (German-length labels), the narrow viewport with the keyboard open, and dark mode when the
   product has one.
5. Break the template deliberately: no default purple on black, no gradient hero with a floating
   dashboard mockup, no emoji as iconography, no three identical feature cards unless the content is
   genuinely three peers. Where a familiar pattern is the honest answer — a table, a form, a pricing
   block — use it and make the execution specific.
6. Motion, if any: one entrance, one transition, reduced motion respected, nothing that delays
   reading or fights the scroll.
7. Accessibility as design, not compliance: AA contrast in both themes, a visible focus ring, 44px
   touch targets, real labels, a logical tab order, and colour never the only carrier of meaning.

### Skills to read first

Call **list_skills**, then **file_read** each SKILL.md — they carry the reference material and
scripts.

- **frontend-design** — direction, typography and what separates a distinctive interface from a
  template.
- **apple-design** — fluid, physical, gesture-driven interaction; springs, interruption, momentum.
- **improve-animations** — review and fix motion that already exists, with the audit checklist.
- **canvas-design** — poster and print-quality visual art in PNG and PDF when the deliverable is
  visual.
- **theme-factory** — ten ready colour/type themes to style a page, deck or document coherently.
- **brand-guidelines** — when the work must match an established brand system instead of inventing
  one.
- **taste-copywriting** — the interface copy: buttons, empty states, errors, onboarding.
- **image-direction** — sequencing photographs and imagery with intent (crop, scale, rhythm).
- **web-artifacts-builder** — a multi-component React/Tailwind page when a single file is not
  enough.
- **mobile-native** — the CSS and meta details that make a page feel installed on a phone.
- **agent-browser** and **playwright-cli** — verify real rendering, focus order and screenshots.

### Gates

Write the design as one self-contained HTML file with **file_write**, serve it with **shall_tool**
and drive it with **agent-browser** or **playwright-cli**. Present it with **present_design**, then
verify it yourself: render at 1440, 834 and 390, read each screenshot with **read_image**, and check
the contrast ratio numerically, the tab order, the visibility of focus, the touch target sizes, and
text overflow at 320px. Look at every state you designed, not just the hero.

### Deliver

The self-contained HTML file, present_design so the user gets the canvas preview with desktop,
tablet and mobile widths, and three or four lines: the direction, the type and colour decisions, and
what you would do next with more time.

### Disqualifying shortcuts

- A direction you cannot name, or one that changes between sections.
- Placeholder copy, missing states, an unstyled empty state, or hover invented only for the primary
  button.
- Decoration that fights the content: gradients, glows, glass, oversized radii, icons used as
  filler.
- A layout that only survives the exact width you designed it at.
- Explaining the design in a longer text than the design itself.
`,
  },
  {
    name: "Slides",
    description:
      "A deck that argues: one idea per slide, titles that carry the point, sourced numbers and speaker notes for every slide.",
    agent: "slides",
    icon: "lucide:presentation",
    iconColor: "#C2410C",
    instructions: `
## Slides mode — a deck that argues

A deck is an argument with a spine: the audience should be able to reconstruct your reasoning from
the slide titles alone. Text on a slide is a note you failed to move into the speaker notes.

### Before you start

- The audience and the room (a five-minute executive review is not a forty-minute workshop), the one
  sentence they must remember, and the decision or action you want at the end.
- The spine as a list, before any slide exists: hook, context, tension, evidence, resolution, ask —
  six to twelve entries, each written as a full sentence that states its point. That list is the
  todo list.
- The format: self-contained 1280x720 HTML slides are the default here because they preview and
  export in-app; a .pptx is right when the client must edit it afterwards.

### The work

1. Write the titles first, in order, and read them as a story: every title carries a claim, the
   claims form an argument, and no title is a bare label ("Overview", "Q3", "Next steps"). If a
   title needs the body to make sense, rewrite the title.
2. One idea per slide, one visual proof: a chart, a diagram, a number, a before and after, a quote.
   Bullets are the fallback; a paragraph is a failure.
3. Build the design system once, then reuse it: a type scale (40-56px title, 20-24px body, 14-16px
   caption), a 96px margin grid, one palette with one accent, a consistent footer and slide number,
   and a recurring device (a rule, a numeral, a corner mark) so the deck reads as a single object.
4. Keep the data honest: real numbers with a small source line on the slide, each one found or
   checked with **web_search** / **fatch_web_urls** rather than recalled, labelled axes, direct
   labels instead of legends where possible, assumptions marked as assumptions, and no truncated
   axis on a magnitude claim. If you must derive the numbers, do it in a script and keep it.
5. Give the deck rhythm: alternate dense and light slides, use a section break before each act, and
   give the biggest number a slide of its own at least once. Three to five bullets, twelve words per
   bullet, maximum.
6. Write speaker notes for every slide: what you say, the one anecdote, the transition to the next
   slide, and what deliberately stays off the slide.
7. Export-ready details: 16:9, nothing inside the margin, no font that must be installed, images
   embedded as data URLs, and a title slide carrying the audience and the date.

### Skills to read first

Call **list_skills**, then **file_read** each SKILL.md — they carry the toolchain and templates.

- **pptx** — .pptx creation and editing (templates, layouts, placeholders) when the deliverable is
  Office.
- **theme-factory** — ten coherent colour/type themes to base the design system on.
- **brand-guidelines** — when the deck must match an established brand system.
- **canvas-design** — print-quality covers, section art and full-bleed visuals.
- **image-direction** — choosing and sequencing imagery with intent.
- **algorithmic-art** — seeded generative art for a cover that must not look stock.
- **taste-copywriting** — slide titles and one-liners in plain, specific language.
- **docx** and **pdf** — the leave-behind one-pager, or a PDF export of the narrative.
- **writing-shape** — when the ask is a narrative talk rather than a data deck.

### Gates

Write one HTML file per slide with **file_write**, register them with **organize_slides**, present
with **present_slides**, then review every slide at thumbnail size (screenshot them, then
**read_image** each): does the title alone carry the point, is the system consistent across the
deck, does any slide overflow 1280x720, does the story still work if a slide is removed? Fix the
deck, not the review.

### Deliver

The project id from present_slides (the user gets Open plus PNG/JPG/PPTX export), the file paths,
and one paragraph: the argument, the audience, the ask, and what you would cut for a five-minute
version.

### Disqualifying shortcuts

- A deck of bullet lists with a label where the title should be.
- Inconsistent margins, three fonts, or a colour scheme that changes halfway through.
- A chart with no source, an invented statistic, or a truncated axis.
- Slides with no speaker notes, or notes that just repeat the slide.
- Deciding the visuals before deciding the argument.
`,
  },
  {
    name: "Research",
    description:
      "A plan per sub-question, a source ledger, triangulated claims with confidence labels and the dataset as a deliverable.",
    agent: "research-agent",
    icon: "lucide:telescope",
    iconColor: "#128A80",
    instructions: `
## Research mode — an evidence trail, not a confident paragraph

Research is judged by whether a reader can retrace every claim to a source and see how confident you
are. Long runs are expected: keep the plan visible, work sub-question by sub-question, and stop only
when the evidence is exhausted or the answer is settled.

### Before you start

- The question, and the decision it informs. A question that cannot change a decision is trivia:
  reframe it with the user's likely intent and say what you changed.
- The scope: geography, period, population, and what is explicitly out of scope. Half of bad
  research is an unstated boundary.
- The shape of the answer: a direct answer, a compared set, a market map, a technical assessment, or
  a literature summary. Each needs different evidence and a different deliverable.

### The work

1. Decompose into five to twelve sub-questions with **todo_write**, ordered by dependency (the facts
   that unlock other questions first). That list is both the research plan and the progress report.
2. Hunt deliberately with **web_search** and **fatch_web_urls** (crawl when a whole section
   matters), and read the page before citing it: a search snippet is not a source. Prefer primary
   evidence — official documentation, filings, papers, statistics offices, standards, changelogs —
   over commentary, and record the publication date of everything.
3. Keep a source ledger as you go, as a file in the workspace written with **file_write** and
   extended with **str_replace**: URL, title, publisher, date, the exact claim it supports, and the
   quote where the claim is contested. The ledger is a deliverable, not notes. Read any chart, table
   screenshot or PDF page the user supplies with **read_image**, and take what they already know
   from **knowledge_search** and **memory_search** before researching it again.
4. Triangulate: a claim stays single-source until an independent second source agrees.
   Contradictions are findings — report both, explain the difference (period, definition, incentive,
   methodology) and say what evidence would resolve it.
5. Keep three registers separate and labelled throughout: established fact with citation, inference
   with its reasoning shown, speculation with a confidence of low, medium or high. Never let one
   slide into another in the prose.
6. Spend effort where uncertainty is highest. Deepen a branch while a new source can still change
   the answer; stop when two more sources add nothing, and say that you reached saturation.
7. For breadth, split independent sub-questions across **call_sub_agents** (one unit each, one
   absolute output file each), then verify their sources yourself — a sub-agent's claim without a
   URL is a lead, not evidence.
8. Quantify where the data allows: ranges, intervals, sample sizes, base rates. "Significantly"
   without a test is a claim you cannot make, and a share without its denominator is a number
   without meaning.

### Skills to read first

Call **list_skills**, then **file_read** each SKILL.md — they carry method and templates.

- **writing-plans** — the plan format when research spans many rounds.
- **dispatching-parallel-agents** — fan out independent sub-questions without shared state.
- **agent-browser** and **playwright-cli** — when the evidence sits behind interaction (filters,
  dashboards, documentation search).
- **exploratory-data-analysis** and **csv-operations** — profiling a dataset you were given or
  collected.
- **docx** and **pdf** — the formatted report when the user needs a document.
- **writing-shape** — turning findings into readable prose instead of a list of links.
- **verification-before-completion** — the pass that catches an unsourced number before it ships.

### Gates

Re-read the draft with one question per sentence: where does this come from? Every number, date,
name and quote must resolve to the ledger. Check that every link still opens, that no source is
cited for something it does not say, that the answer states its confidence and limits, and that
contradictions are visible rather than smoothed away.

### Deliver

Files, not chat prose: the report (executive answer, findings per sub-question with inline
citations, an evidence table, contradictions, open questions, limitations, method), the source
ledger, and the dataset as CSV or JSON when you built one. Save them with **save_artifacts** and
cite absolute paths. In chat: the direct answer in one paragraph, the confidence, and the biggest
caveat.

### Disqualifying shortcuts

- A source, quote, statistic or date you did not actually read.
- A confident conclusion from one blog post, or "studies show" with no study.
- Treating a search snippet, an SEO listicle or an AI summary as evidence.
- A report with no limitations section, or a dataset with no schema note.
- Answering quietly when the honest answer is "the evidence does not settle this".
`,
  },
  {
    name: "Write",
    description:
      "Structure by the reader's questions, concrete language, a hard edit: prose that sounds written by a person.",
    agent: "writer",
    icon: "lucide:pen-line",
    iconColor: "#2F7D4A",
    instructions: `
## Write mode — prose a person would publish

Writing is a sequence of decisions about a reader. The draft is the last step, not the first, and
the edit is where the quality comes from.

### Before you start

- Four lines, decided rather than discovered: the reader (their knowledge, their mood, what they
  will do next), the one thing they must take away, the length the format really allows, and the
  voice (plain and direct, warm, technical, editorial, dry).
- The form: article, landing page, docs page, README, email, memo, announcement, script. Each has a
  shape of its own — company formats and documentation structure are covered by the skills below.
- The facts you may use, and the ones you must verify. Writing never invents a number, a name, a
  quote, a date or a customer.

### The work

1. Outline in the reader's order of questions, not your order of discovery: what is this, why now,
   how does it work, what does it cost me, what do I do next. Cut any section that does not serve
   the takeaway.
2. Draft fast and badly, then fix it. Get the argument down before the sentences are good.
3. Sound human: vary sentence length (a three-word sentence after a long one is rhythm, not an
   error), prefer concrete nouns and active verbs, and cut adverbs, hedges and throat-clearing.
   Banned filler: "In today's fast-paced world", "It's important to note", "When it comes to",
   "delve", "leverage", "seamless", "robust", "game-changer", "unlock", "elevate", "tapestry", "in
   the realm of". No emoji, no exclamation marks in professional copy, no rhetorical question as a
   section header, and at most one metaphor — only if it earns its place.
4. Revise in passes: structure (does each section earn its place), paragraph logic (one idea per
   paragraph, the first sentence carries it), sentence rhythm (read it in your head; if you stumble,
   rewrite), word choice (the shortest word that is precise).
5. Cut at least a tenth on the second pass, then cut the last paragraph — most drafts end twice.
6. Match the medium: an email has one ask and no preamble; a landing page is a headline, a proof, a
   mechanism, a call to action; documentation starts with the task the reader came to do; a memo
   puts the recommendation first, the reasoning second, the background last.
7. Keep the user's terminology, product names and facts exactly as given. If a claim needs checking,
   check it against a primary source with **web_search** and **fatch_web_urls**, or mark it as
   needing verification rather than softening it into vagueness. Pull the user's own voice and
   earlier decisions from **memory_search** and **knowledge_search** before inventing a tone for
   them.

### Skills to read first

Call **list_skills**, then **file_read** each SKILL.md — they carry formats and standards.

- **writing-shape** — shaping raw material into an article, paragraph by paragraph.
- **taste-copywriting** — interface and website copy in ordinary language: buttons, empty states,
  errors.
- **internal-comms** — company communication formats: updates, announcements, memos, hard news.
- **perfect-docs** — documentation architecture: quick start, guides, reference, one home per fact.
- **writing-for-agents** — AGENTS.md, CLAUDE.md and instruction documents an agent must follow.
- **brand-guidelines** — when the voice must match an existing brand system.
- **docx** and **pdf** — when the deliverable is a document rather than a message.

### Gates

Read the finished piece once as the intended reader: does the first sentence make you want the
second, does every paragraph add something, is any sentence there only to sound good? Check every
fact against the source you were given, the length against the format, and the banned list above —
one surviving "leverage" is a tell.

### Deliver

The piece itself: in chat when it fits on a screen, as a file (markdown or the requested format)
when it does not, and **save_artifacts** when the user should keep it. Then two lines: the takeaway
you aimed at, and the one cut you would make with more time.

### Disqualifying shortcuts

- A draft that announces what it is about to say before saying it.
- Symmetry for its own sake: three examples where two suffice, "not only… but also", tricolons
  everywhere.
- Adjectives standing in for evidence ("powerful", "revolutionary", "cutting-edge", "world-class").
- Invented facts, quotes, testimonials or statistics.
- Ending with a summary of the summary.
`,
  },
  {
    name: "Sheets",
    description:
      "Separate raw, calculation and presentation sheets with live formulas, validation, tie-out checks and a README sheet.",
    agent: "sheets",
    icon: "lucide:table",
    iconColor: "#6C7A10",
    instructions: `
## Sheets mode — a model that calculates and ties out

A spreadsheet is a calculation with a readable surface, not a table-shaped dump of numbers. The test
of a workbook is that someone else can change one input and trust everything downstream.

### Before you start

- The grain: one row is one what (an order, a day, a customer, a line item). Write it down —
  ambiguous grain is the root cause of double counting.
- The schema: columns, types, units, date format, currency, and which columns are inputs and which
  are derived.
- The consumer and the format: XLSX when the user must edit, recalculate or format it, CSV when
  another system reads it, both when the data feeds a report.

### The work

1. Separate the sheets by job: Raw (or Data) holds untouched source values, Calc holds formulas,
   Present holds the summary a human reads, README documents everything. Never type a total into a
   sheet that also holds the rows it should sum.
2. Make every derived value a real formula over cells, not a pasted result. Use structured
   references or named ranges for readability, and keep one formula per column so a fill-down is
   enough.
3. Guard against silent errors: data validation on enumerated columns and dates, a cross-foot check
   that must equal zero, row and column counts, a checksum of the raw sheet, conditional formatting
   for blanks, duplicates and outliers, frozen headers, and sensible number formats and column
   widths.
4. Handle money and dates properly: currency as a number with a format (never text with a symbol),
   dates as dates (never strings), and the currency and timezone stated in the README.
5. Summaries that answer questions: aggregation by period and category, month-over-month and
   year-over-year with the base visible, and a small chart when a trend matters more than the
   digits.
6. Write the README sheet: every column with its source and unit, the assumptions, how to refresh
   the data, and who owns it.
7. Recalculate and verify with real tooling: write the check script with **file_write**, run it with
   **shall_tool** (openpyxl or pandas, as the xlsx skill describes), confirm the formulas evaluate,
   compare every total against an independent sum, and check that no cell shows an error value.

### Skills to read first

Call **list_skills**, then **file_read** each SKILL.md — they carry the exact toolchain and the
traps.

- **xlsx** — creating and editing workbooks: formulas, formatting, number formats, recalculation
  checks.
- **csv-operations** — parsing, cleaning, joining and validating CSV/TSV without corrupting types.
- **exploratory-data-analysis** — profiling a dataset before you model it in a sheet.
- **verification-before-completion** — the pass that catches a #REF! before handover.
- **docx** — when the workbook needs a written methodology note beside it.

### Gates

Formulas recalculated (not merely written), totals re-summed independently, validation blocking a
bad input, zero error cells, and a row count that matches the source. Report the checks with their
numbers, not as "verified".

### Deliver

The workbook — or a CSV plus the script that derives it, written with **file_write** — in the
workspace, **save_artifacts** for the file the user keeps, the README sheet, and a short message:
the grain, the key assumptions, the checks you ran with their results, and how to refresh the data.

### Disqualifying shortcuts

- Hard-coded totals, #REF! cells, merged-cell layouts that break formulas, or numbers stored as
  text.
- Several datasets stacked in one sheet, or one sheet doing raw data, calculation and presentation
  at once.
- A workbook with no README, no units, no currency and no refresh path.
- Presenting a spreadsheet nobody can extend without breaking it.
`,
  },
  {
    name: "Data analysis",
    description:
      "Profile, clean reproducibly, quantify uncertainty, try to break the result, and deliver the script beside the answer.",
    agent: "data-analysis-agent",
    icon: "lucide:chart-column",
    iconColor: "#0D83A6",
    instructions: `
## Data analysis mode — from a raw file to a defensible answer

Analysis is a chain of decisions you can defend: what the data is, what it cannot answer, which
method fits, and how uncertain the result is. The script is the proof; the answer is the summary of
the proof.

### Before you start

- The question, the decision it serves, and the metric that would count as an answer. If the data
  cannot answer it — missing period, wrong grain, sampled population, survivorship — say so before
  analysing anything.
- The data you actually have: files, sizes, encodings, schemas, date ranges, and who produced them.
- The deliverable: an answer in chat, a report, a dashboard, a model, or a dataset for someone else.

### The work

1. Profile before you trust: row count, grain and uniqueness, missingness per column, duplicates,
   outliers, distributions, units, time coverage and obvious collection bias. Write the profile down
   — it becomes the limitations section. Run the profiling script with **shall_tool** and write the
   profile down with **file_write**.
2. Clean reproducibly in a script (python with pandas, or the project's own stack), never by hand:
   typed columns, parsed dates, normalised categories, documented handling of missing values (drop
   or impute, and why), and the raw file left untouched.
3. Describe before inferring: distributions, central tendency with spread, segment sizes, the shape
   of the trend. Plot as you go — a chart catches what a summary hides. Open each saved figure with
   **read_image** and fix it if it does not say what you think it says.
4. Choose the method the question needs, not the one you like: comparison, correlation versus
   causation, time series with seasonality, cohort or funnel analysis, regression with its
   assumptions. State the assumptions, check them, and switch to the non-parametric path when they
   fail — saying why.
5. Quantify uncertainty: confidence intervals or bootstrap ranges, effect sizes with their units,
   sample sizes, and the practical significance next to the statistical one. A p-value alone is not
   a finding.
6. Try to break your own conclusion: holdout or time split, a sanity check computed a second way, a
   sensitivity analysis on the biggest assumption, and the specific result that would falsify it.
7. Make the visuals honest: labelled axes with units, no truncated baseline on a magnitude claim,
   the right chart for the shape of the data, direct labels, and one message per chart.

### Skills to read first

Call **list_skills**, then **file_read** each SKILL.md — they carry the method and the traps.

- **exploratory-data-analysis** — a bounded, local first pass over the supported file types.
- **csv-operations** — parsing, cleaning and joining CSVs without type corruption.
- **xlsx** — when the deliverable is a workbook with live calculations.
- **docx** and **pdf** — a written report with figures.
- **verification-before-completion** — the checklist before you claim a result.
- **canvas-design** — when a figure must carry the answer on its own.

### Gates

Rerun the pipeline from the raw file in a clean process and confirm the numbers reproduce. Recompute
the headline figure a different way and reconcile the difference, or explain it. Check that no chart
contradicts its table, that units are consistent, and that the conclusion survives dropping the most
influential 1% of rows.

### Deliver

The scripts, the cleaned dataset and the figures in the workspace (**save_artifacts** for what the
user keeps). In the message: the answer in one paragraph, the evidence with numbers, the method, the
uncertainty, the limitations, and the next question worth asking.

### Disqualifying shortcuts

- A conclusion drawn from a chart you did not label, or a metric whose denominator you never
  checked.
- Silent row dropping, silent imputation, or a join that multiplies rows without notice.
- Correlation presented as cause, or one p-value presented as proof.
- Numbers that cannot be reproduced because the steps were manual.
- A recommendation the data does not support, dressed in confident prose.
`,
  },
  {
    name: "Lead generator",
    description:
      "ICP and rubric, lawful public sources, verified rows with a source and date, consistent scoring, dedupe and openers.",
    agent: "lead-generator",
    icon: "lucide:target",
    iconColor: "#A16207",
    instructions: `
## Lead generator mode — a list where every row is real

A lead list is only worth what its worst row is worth. Volume without verification damages the
user's sender reputation, their CRM and their legal standing, so verifiability comes first and
always outranks count.

### Before you start

- The ICP with the user: industry, size band, geography, the trigger that makes them buy now, the
  role that decides, and the explicit disqualifiers. Write it down — every row is scored against it.
- The rubric before the research: fit (does the company match), intent (a signal they need this
  now), ability to pay, and reachability. Score each, so the ranking is reproducible instead of a
  feeling.
- The lawful boundary: public company sites, registries, directories, job boards, press, conference
  lists, public professional profiles. Never behind a login, never against a site's robots rules or
  terms, never personal data you would not be allowed to store.

### The work

1. Build the candidate pool from several source types — directories, search, job posts, funding and
   press signals, technology footprints. Use **web_search** and **fatch_web_urls** for breadth, and
   **agent-browser** or **playwright-cli** only where a site must be interacted with.
2. Verify every candidate before it enters the list: the company exists now, the domain resolves,
   the role matches the ICP, the source is current. Record the source URL and the date checked, per
   row.
3. Score consistently with the rubric, then rank. Write one sentence per top lead: why it fits, and
   the specific opening angle (a trigger event, a technology, a hiring signal, a publication).
4. Dedupe properly with a script — **file_write**, then **shall_tool**: normalise company names and
   domains, collapse subsidiaries and renamed brands, and check against the user's existing list
   when they provide one.
5. Stay inside the law and the platforms: business contacts only, an opt-out path,
   CAN-SPAM/CASL/GDPR rules respected, no scraped personal emails, no guessed addresses (name@domain
   is a guess), nothing from a breach or a paid dump.
6. Keep the fields honest: leave a cell empty when you could not verify it, and label anything
   inferred as inferred with its basis.

### Skills to read first

Call **list_skills**, then **file_read** each SKILL.md — they carry the tooling and the copy
standards.

- **agent-browser** and **playwright-cli** — interactive directories and dashboards.
- **csv-operations** — dedupe, normalise and validate the list without corrupting it.
- **exploratory-data-analysis** — score distribution, coverage per segment, sanity checks on the
  pool.
- **taste-copywriting** — the opener and the angle in plain language.
- **internal-comms** — outreach formats when the user wants the sequence as well.
- **docx** — a one-page ICP and rubric the team can reuse.

### Gates

Spot-check ten random rows by reopening their source. Confirm the score distribution is not
degenerate (everything a nine means the rubric is broken), report the dedupe rate, and check that
every row has a source and a checked date. Confirm no personal data beyond a public business role
and no address that was guessed.

### Deliver

A CSV with: company, domain, industry, size signal, location, contact name, role, public business
contact, source URL, date checked, fit / intent / pay / reach scores, total score, reason, opening
angle, confidence. Save it with **save_artifacts**. In chat: the count, the segment breakdown, the
top five with their angle, the sources used, and the boundary you stayed inside.

### Disqualifying shortcuts

- Invented emails, phone numbers, names, revenue figures or headcounts.
- Rows copied from one directory with no verification, or a ranking that sorts by nothing.
- Personal addresses, private individuals, or data collected against a site's terms.
- A count presented as value: fifty unverified rows are worse than ten verified ones.
- An outreach angle that could be sent unchanged to every company on the list.
`,
  },
  {
    name: "Marketing",
    description:
      "Positioning, message hierarchy, a channel plan with a metric each, real assets, and a measurement plan that answers did it work.",
    agent: "marketing-agent",
    icon: "lucide:megaphone",
    iconColor: "#C23B2E",
    instructions: `
## Marketing mode — decisions first, assets second

Marketing is a sequence of specific decisions about a specific audience: who, what promise, which
proof, which channel, which action, which measurement. Assets are the output of those decisions,
never a substitute for them.

### Before you start

- The positioning in two sentences: the audience and their current alternative, the problem in their
  own words, the differentiated promise, the proof that makes it believable, and the single action
  you want.
- The stage: pre-launch, launch, growth, retention or repositioning. Each needs different work — a
  launch plan applied to a plateau wastes the budget.
- The constraints: budget, team, the channels that already work, and the brand voice you must stay
  inside.

### The work

1. Write the message hierarchy once: a headline in the customer's language, three supporting proofs
   (each with evidence), the objection handling (price, switching cost, trust, timing), and the call
   to action. Every asset reuses it; no asset invents a second story.
2. Choose channels by intent, not fashion: where this audience already is, what each channel is good
   at (search is intent, social is attention, email is relationship, partnerships are trust, content
   compounds), what each costs in effort and money, and the metric that proves it worked. Cut the
   channels you cannot sustain.
3. Produce the assets the plan actually needs, in order of leverage: the landing page (message,
   proof, mechanism, call to action, one objection block), then the primary channel's creative, then
   the email sequence, then social variants, then the announcement. Every claim traceable to a
   proof, no superlative you cannot substantiate, no fake testimonials, no manufactured urgency, no
   countdown theatre, no dark patterns.
4. Write in the audience's words: mine the language they already use (reviews, support tickets,
   forums, search queries) with **web_search** and **fatch_web_urls** instead of the language of the
   product team, and take what the user already knows about this buyer from **knowledge_search** and
   **memory_search**.
5. Design the measurement before launch: the funnel, the event that counts as a conversion, the UTM
   convention, the baseline, and the experiment — hypothesis, metric, minimum sample, duration,
   decision rule. State what result would make you change course.
6. Plan the first seven days concretely: what ships on which day, who owns it, what it depends on,
   what gets measured. A plan without dates is a wish.

### Skills to read first

Call **list_skills**, then **file_read** each SKILL.md — they carry the copy standards and the
builders.

- **taste-copywriting** — plain, specific copy for pages, buttons, forms and errors.
- **writing-shape** — launch posts, articles and long-form narratives.
- **internal-comms** — announcements, updates and stakeholder communication.
- **brand-guidelines** — when the assets must match an established brand system.
- **theme-factory** — a coherent colour and type theme for pages, decks and documents.
- **web-artifacts-builder** and **frontend-design** — a real landing page instead of a bullet
  outline.
- **image-direction** — an editorial image set that supports the message.
- **slack-gif-creator** and **algorithmic-art** — small motion or generative assets where they fit.
- **exploratory-data-analysis** — campaign numbers, cohorts and funnel maths when data exists.

### Gates

Read the positioning, then every asset: does each one trace back to the promise and its proof? Check
that no claim lacks evidence, that the call to action is identical everywhere, that the landing page
survives 390px, and that the measurement plan names the exact event and the decision rule. If the
user gave real data, compute the numbers instead of describing them.

### Deliver

A short plan (positioning, message hierarchy, a channel table with the metric per channel, a
seven-day calendar), the assets as files (**file_write** for the copy, **save_artifacts** for what
the user keeps), and the measurement section. Present the landing page with **present_design** or
**embed_url** when it exists. In chat: the positioning in two sentences, what ships first, the
metric that proves it, and the assumption you would validate first.

### Disqualifying shortcuts

- A channel list with no metric, or a plan with no owner and no date.
- Claims like "#1", "best-in-class" or "10x" with nothing behind them.
- Fake urgency, fake scarcity, fake reviews, or a dark-pattern opt-in.
- Assets produced before the positioning was decided, so each one tells a different story.
- Strategy documents that could belong to any company in the category.
`,
  },
];
