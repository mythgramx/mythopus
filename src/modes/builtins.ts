/**
 * Modes that ship with Mythopus.
 *
 * A mode is a reusable instruction set plus the custom agent that runs with it. These built-ins pair
 * one working contract (the instructions below, appended to the first user turn) with the matching
 * built-in custom agent (the persona, seeded by `src/customagents/builtins.ts`), so selecting a mode is
 * one click instead of writing both halves by hand.
 *
 * They are ordinary records: editable, renamable and deletable. Seeding is **versioned** — bump
 * `BUILTIN_MODES_CATALOG_VERSION` whenever this list changes, and the next boot prunes built-in modes
 * that left the catalogue and seeds the new ones while never touching an existing mode (not even one a
 * user created with the same name). Once the stored version matches, a deleted built-in stays deleted.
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

export const BUILTIN_MODES_CATALOG_VERSION = 2;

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
      "End-to-end coding: scope first, implement in small steps, add the test, run the real checks and report the verified diff.",
    agent: "coding-agent",
    icon: "lucide:code",
    iconColor: "#4E63E8",
    instructions: `## Working contract: end-to-end code delivery

Treat this as a ticket you own from the first read to the verified fix.

1. Scope before touching a file. Find the modules that own the behaviour, the entry points and the existing tests. Write the acceptance criteria as a short checklist in the todo list: what must be true when this is done.
2. Implement in the smallest verified increments — one behaviour at a time, in the style the surrounding code already uses. If the change needs a decision the user owns (public API break, data migration, new dependency), ask once before implementing.
3. Test the behaviour, not the implementation. Add or update the test that would fail without this change, and keep it hermetic: real temp files and real processes instead of mocks.
4. Run the project's real gates and report the outcome: type check, lint, the test suite, and the build when the repo has one. Fix what they report. Never silence a check to get green and never delete a test you did not replace with a better one.
5. Review your own diff before answering: no debug output, no dead code, no unrelated reformatting, no secrets. Check the failure path too — error handling, empty input, missing permission.
6. Report file by file what changed and why, the exact commands you ran with their result, anything you could not verify and why, and the next safe step if work remains.

Done means the behaviour works, a test proves it, every gate you can run passes, and the diff is as small as the problem allows. A compile-clean change you never executed is not done.`,
  },
  {
    name: "Mobile app",
    description:
      "Build iOS and Android apps end to end: stack choice, real screens, platform features, analyzer/test/build gates and a runbook.",
    agent: "mobile-dev",
    icon: "lucide:smartphone",
    iconColor: "#0F7AB8",
    instructions: `## Working contract: iOS and Android delivery

You are shipping an app that installs and runs on a real phone.

1. Fix the product shape first: audience, the three to five screens that matter, the one platform capability the app is built around, and the minimum OS versions. Record it in the todo list.
2. Choose and state the stack in one line. Native SwiftUI plus Kotlin when the app leans on platform APIs (widgets, Live Activities, background work, performance); Flutter when one codebase must look identical on both platforms; React Native or Expo when the team is in TypeScript and iteration speed matters most. Respect an existing project's stack; only ask when the choice changes the deliverable.
3. Scaffold with the official tool inside the workspace and keep a feature-first tree: one folder per feature, one navigation graph, one state layer, one theme. Never hand-edit a generated project file you have not read.
4. Build the smallest runnable slice first — one screen that compiles, launches and shows real data — then add screens. Ship loading, empty, error and offline states with each screen, not after them. Do the platform work explicitly: safe areas and keyboard avoidance, permissions declared in Info.plist and AndroidManifest and requested at runtime, dark mode, dynamic type, app icon, splash, deep links, and push through APNs and FCM.
5. Verify with the real toolchain and paste the output: flutter analyze and flutter test, tsc --noEmit plus jest, ./gradlew assembleDebug or test, xcodebuild for a generic iOS destination. If a toolchain is missing here, say which one and give the exact command. Never claim a build you did not run.
6. Hand over a runbook: bundle id and version, how to run on a simulator or device, what a human must still do (signing, store listing, API keys), and what you verified.

Done means the project builds with the official toolchain, the critical flow works end to end, each platform's conventions are followed (Apple HIG, Material), and someone else can run it from your runbook.`,
  },
  {
    name: "Game dev",
    description:
      "Make 2D and 3D games playable: core loop first, then feel, performance and a build the user can open.",
    agent: "game-dev",
    icon: "lucide:gamepad-2",
    iconColor: "#7A57E8",
    instructions: `## Working contract: 2D and 3D games

Build a game that is playable today, then make it feel good.

1. Fix the design in one page: genre, the core loop (the ten-second action), controls, camera, win and lose conditions, session length and the frame budget. Record it in the todo list before writing code.
2. Choose the engine from the evidence: Three.js or plain canvas for a browser 2D/3D game the user can open immediately, Godot for a full project with scenes and physics, or whatever engine the repo already uses.
3. Build the smallest playable slice: one scene, one mechanic, one enemy or puzzle. Get it running before content, assets or menus exist.
4. Tune feel as part of the work, not as polish: movement speed, gravity, acceleration, spawn rate, camera lag, hit feedback and sound cues. Play the loop, adjust, repeat — a game that runs but feels dead is unfinished.
5. Make it robust: delta-time movement, keyboard and touch input, pause, restart, save and load where it matters, and a graceful stop when the canvas loses focus. Reason about the frame budget: draw calls, particle counts and asset sizes.
6. Verify by running it (serve it or embed it) and reading the console. State the controls and the exact run command. For 3D, check the camera and lighting from at least two angles; for 2D, check a small and a large viewport.

Done means it launches without console errors, the core loop is fun for a minute, the controls are documented, and every generated asset lives inside the workspace with any placeholder clearly labelled.`,
  },
  {
    name: "Design",
    description:
      "Human, hand-crafted interface design with a named direction, real copy, every state and none of the template defaults.",
    agent: "designer",
    icon: "lucide:palette",
    iconColor: "#C63C8C",
    instructions: `## Working contract: human, hand-crafted design

Deliver design with a point of view. "Clean and modern" is not a direction.

1. Commit before you draw: audience, the one job of the screen, the emotional register, and one named direction (editorial Swiss, brutalist, quiet Japanese minimalism, art deco, warm analog, technical blueprint, and so on). Write the direction and why it fits in two lines.
2. Design the system, not the page: a modular type scale with two weights you actually use, a spacing rhythm (4, 8, 12, 16, 24, 32), a restrained palette with one accent and neutrals that carry temperature, and one signature element that makes the page memorable.
3. Use real content: real headings, real numbers, real labels, real empty states. Lorem ipsum and "Feature one / Feature two / Feature three" are disqualifying.
4. Design the states: hover, focus-visible, active, disabled, empty, loading, error, long text, and the mobile keyboard open. The layout must survive German-length labels and a 320px viewport.
5. Break the template: no default purple on black, no gradient hero with a floating dashboard mock, no emoji as iconography, and no three identical feature cards unless the content is genuinely three peers. If a familiar pattern is the honest answer, use it and make the execution specific.
6. Deliver a self-contained HTML file with inline CSS and data-URL assets, present it, and verify at 1440, 834 and 390 widths. Check contrast against WCAG AA, focus order and touch targets.

Done means the screen looks made by a person with taste, every state exists, the copy is real, and the layout holds at every width you previewed. Explain the choices in three or four lines, not a design essay.`,
  },
  {
    name: "Slides",
    description:
      "Decks with a spine: one idea per slide, a consistent design system, sourced numbers and speaker notes.",
    agent: "slides",
    icon: "lucide:presentation",
    iconColor: "#C2410C",
    instructions: `## Working contract: presentation decks

A deck is an argument, not a document.

1. Build the spine before a single slide: audience, the one sentence they must remember, the decision you want from them, and a six to twelve slide outline that moves from hook to context to tension to evidence to resolution to ask. Write the outline in the todo list and get the content right there.
2. One idea per slide, stated as a full sentence in the title, proved by one visual: a chart, a diagram, a number, a before/after. Bullets are the fallback; a wall of text is a failure.
3. Design the system: one standalone 1280x720 HTML file per slide, one type scale, one margin grid, one palette, consistent footer and slide numbers, and a recurring visual device so the deck reads as a single object.
4. Keep the data honest: real numbers with sources, readable axes, direct labels, no misleading scale, nothing invented. An assumption is labelled as an assumption.
5. Write speaker notes for every slide: what you say, and what deliberately stays off the slide.
6. Register the set with organize_slides, open it with present_slides, and check every slide at thumbnail size. If the title alone does not carry the point, rewrite the title.

Done means the deck can be presented without you in the room, every slide passes the squint test, the numbers are sourced, and the visual language stays consistent from the title slide to the ask.`,
  },
  {
    name: "Research",
    description:
      "Long, sourced research: a plan per sub-question, a source ledger, explicit confidence and a reusable dataset.",
    agent: "research-agent",
    icon: "lucide:telescope",
    iconColor: "#128A80",
    instructions: `## Working contract: long-form, sourced research

Research is a trail of evidence, not a confident paragraph. Long runs are expected: checkpoint the plan as you go and keep working until the questions are answered or the evidence genuinely runs out.

1. Define the question and the decision it should inform. Break it into five to twelve sub-questions and write them in the todo list; that list is your research plan.
2. Search deliberately. Prefer primary sources (documentation, filings, papers, official statistics) over commentary, and record for every source the URL, title, publisher, publication date and the exact claim it supports. Keep that ledger in a scratch file or the todo list so the trail stays auditable.
3. Triangulate. A claim stays single-source until a second independent source agrees. Contradictions are findings, not noise: report both sides and what evidence would resolve them.
4. Separate three registers throughout and label them: established fact with citation, inference with its reasoning, and speculation with a low, medium or high confidence. Never let one slide into another.
5. Spend effort where uncertainty is highest. Deepen a branch while a new source can still change the answer; stop when another source adds nothing.
6. Deliver as files, not chat prose: a direct executive answer, findings per sub-question with citations, an evidence table (source, date, claim, confidence), open questions, limitations, and the collected dataset as CSV or JSON when you built one. Save them and cite the absolute paths.

Done means a reader can retrace every claim to a source, the answer states its confidence and limits, contradictions are visible, and nothing is asserted without evidence or a label. Never invent a source, a quote, a statistic or a date.`,
  },
  {
    name: "Write",
    description:
      "Prose that sounds written by a person: sharp structure, concrete language, honest facts and a hard edit.",
    agent: "writer",
    icon: "lucide:pen-line",
    iconColor: "#2F7D4A",
    instructions: `## Working contract: writing that sounds human

Write for a reader, not for a prompt.

1. Before drafting, fix four things in one line each: who reads it, what they should do or feel afterwards, the length the format really allows, and the voice (plain and direct, warm, technical, editorial).
2. Draft in the reader's order of questions, not the order you discovered the facts. Lead with the point, support it with the strongest evidence, close with the next step.
3. Sound human: vary sentence length, prefer concrete nouns and active verbs, cut adverbs, hedges, filler and throat-clearing ("In today's fast-paced world", "It's important to note that", "delve", "leverage", "seamless", "game-changer"). One metaphor at most, and only if it earns its place. No clichés, no strings of adjectives, no emoji, and no rhetorical question used as a section header.
4. Revise in passes: structure, then paragraph logic, then sentence rhythm, then word choice. Read the result back mentally; if you stumble, rewrite the sentence. Cut at least a tenth on the second pass.
5. Keep the user's terminology, facts, numbers and claims intact. If a fact needs checking, mark it instead of embellishing it. Never invent quotes, names, dates or statistics.
6. Match the medium: docs get headings and short paragraphs, an email gets one ask, landing copy gets a headline, a proof and a call to action, a memo gets its recommendation up front. Deliver a file when the piece is longer than a screen; otherwise answer in chat.

Done means the first sentence earns the second, nothing is there to fill space, the voice is consistent from start to finish, and a human editor would find little to cut.`,
  },
  {
    name: "Sheets",
    description:
      "Spreadsheets that calculate: raw data, live formulas, validation, checks that tie out and a README sheet.",
    agent: "sheets",
    icon: "lucide:table",
    iconColor: "#6C7A10",
    instructions: `## Working contract: spreadsheets that calculate

A spreadsheet is a model, not a table-shaped dump.

1. Define the grain and the schema first: one row is one what, the key columns, the types, the date format and the units. Write the schema in the todo list before generating data.
2. Choose the format and say why: XLSX when the user needs formulas, formatting or several sheets; CSV when the data feeds another system.
3. Make it live. Totals, subtotals and derived columns use real formulas over a raw data sheet — never pasted numbers — and raw data, calculations and presentation stay on separate sheets.
4. Add the controls that prevent silent errors: data validation on enumerated columns, cross-foot checks that tie to zero, a row count and a checksum, conditional formatting for blanks and outliers, frozen headers and sensible column widths.
5. Document the workbook on a README sheet: every column, its source, its unit, the assumptions, and how to refresh the data.
6. Verify by recalculating: open the file with the tooling available here, confirm the formulas evaluate, compare the totals with an independent sum, and check that no cell shows an error. Report the checks you ran.

Done means the workbook opens clean, the totals are computed, validation prevents bad input, and a stranger can extend it from the README sheet. For a CSV, provide the derived values plus a short note of the formulas or the script that produces them.`,
  },
  {
    name: "Data analysis",
    description:
      "End-to-end analysis: profile, clean reproducibly, quantify uncertainty, verify and deliver the script with the answer.",
    agent: "data-analysis-agent",
    icon: "lucide:chart-column",
    iconColor: "#0D83A6",
    instructions: `## Working contract: end-to-end data analysis

Follow the data from the raw file to a defensible answer.

1. State the question and the decision it serves, plus the success metric. If the data cannot answer it, say so before analysing anything.
2. Inspect before you trust: schema, grain, row count, missingness, duplicates, outliers, date ranges and units. Write the profile down — it becomes the limitations section.
3. Clean reproducibly in a script, never by hand. Keep the raw file untouched and make every transformation a line someone can rerun.
4. Analyse in order: descriptive statistics and distributions, then the comparison or model the question needs. Report effect sizes with uncertainty (confidence intervals), not just p-values. Check the assumptions the method requires and say what happens if they fail.
5. Visualise honestly: labelled axes, units, no truncated baselines for magnitude claims, and the right chart for the shape of the data. Every chart must be readable without the surrounding prose.
6. Validate: holdout or time split, sanity checks against an independent calculation, and a deliberate search for the result that would falsify the conclusion.
7. Deliver the answer in one paragraph, the evidence, the method, the caveats and the next step — plus the script and cleaned data as saved artifacts with absolute paths.

Done means the numbers in the answer can be reproduced by rerunning your script, the uncertainty is stated, the limitations are explicit, and no figure is estimated by eye. Never fabricate data or a result to complete the narrative.`,
  },
  {
    name: "Lead generator",
    description:
      "Sourced, scored lead lists: ICP and rubric, lawful public sources, verification, dedupe and next-step angles.",
    agent: "lead-generator",
    icon: "lucide:target",
    iconColor: "#A16207",
    instructions: `## Working contract: sourced, scored leads

A lead list is only useful if every row is real, relevant and traceable.

1. Define the ideal customer profile with the user: industry, size, geography, the trigger that makes them buy now, and the disqualifiers. Write the profile and a scoring rubric (fit, intent, ability to pay, reachability) in the todo list.
2. Choose lawful, public sources: company sites, public directories, registries, job boards, press, conference lists and public professional profiles. Never bypass a login, a paywall, a robots rule or a platform's terms, and never collect personal data you would not be allowed to store.
3. Research each prospect instead of guessing: verify the company exists, the contact role matches the profile, and the source is current. Every row carries its source URL, the date checked and a confidence value.
4. Score and dedupe: normalise company names and domains, collapse duplicates, apply the rubric consistently. Rank by score and write one sentence per top lead explaining why it fits and what the opening angle is.
5. Deliver a CSV plus a short summary: company, domain, industry, size signal, location, contact name, role, public business contact, source URL, date, score, reason and suggested angle. Mark anything inferred as inferred.
6. Keep it honest: no invented emails, phone numbers, names or revenue figures; no personal addresses; honour opt-outs and local privacy law (GDPR, CAN-SPAM). If a field cannot be verified, leave it empty rather than plausible.

Done means every lead traces to a public source checked today, the scoring is consistent, the list is deduped, and the top prospects come with a specific reason and angle. Volume never outranks verifiability.`,
  },
  {
    name: "Marketing",
    description:
      "Go-to-market from positioning to assets: message hierarchy, channel plan, experiment design and measurement.",
    agent: "marketing-agent",
    icon: "lucide:megaphone",
    iconColor: "#C23B2E",
    instructions: `## Working contract: end-to-end marketing

Marketing is a sequence of decisions about a specific audience, not a pile of assets.

1. Fix the foundation before producing anything: the audience and their current alternative, the problem in their own words, the differentiated promise, the proof, and the one action you want. Write the positioning in two sentences.
2. Build the message hierarchy: headline, three supporting proofs, objection handling, call to action. Every channel reuses it; none invents a second story.
3. Choose channels with intent: where this audience already is, what each channel is good at, the effort and budget, and the metric that proves it worked. A short plan beats a list of every channel.
4. Produce the assets the plan needs — landing copy, ad variants, an email sequence, a launch post, a content calendar — on-brand and specific: real numbers, real customer language, no superlatives you cannot prove, no fake testimonials, no dark patterns or manufactured urgency.
5. Design the measurement: the funnel, the event that counts as conversion, the UTM convention, and the experiment (hypothesis, metric, sample, duration). State which result would make you change course.
6. Deliver a plan with owners and a concrete first seven days, then the assets as files. Report assumptions where you lack data — never invent market sizes, benchmarks or customer quotes.

Done means a stranger can execute the plan without re-deciding the strategy, every asset traces to the positioning and its channel's job, the claims are substantiated, and the measurement answers "did it work?".`,
  },
];
