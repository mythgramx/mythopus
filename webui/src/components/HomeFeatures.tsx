import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";

interface Feature {
  id: string;
  to: string;
  title: string;
  desc: string;
  art: ReactNode;
}

/**
 * Gallery scenes share one drawing language: a 320x180 frame with a dot grid, `--surface-3`
 * shapes outlined with `--line`, `--line-strong` content bars and `--accent` for whatever moves.
 */
const FEATURES: Feature[] = [
  {
    id: "teams",
    to: "/multi-agent",
    title: "Run a team of agents",
    desc: "A leader splits the work, delegates to specialists and reports back.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A leader agent delegating to two members">
        <defs>
          <pattern id="hf-dots-teams" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="var(--line-strong)" />
          </pattern>
        </defs>
        <rect width="320" height="180" fill="url(#hf-dots-teams)" />
        <circle cx="160" cy="86" r="80" fill="none" stroke="var(--line)" opacity="0.75" />

        <path className="hf-wire" d="M160 90C160 118 122 120 100 136" />
        <path className="hf-wire" d="M160 90C160 118 198 120 220 136" />
        <path className="hf-flow" pathLength="100" d="M160 90C160 118 122 120 100 136" />
        <path className="hf-flow hf-delay-1" pathLength="100" d="M160 90C160 118 198 120 220 136" />

        <circle className="hf-halo" cx="160" cy="58" r="32" fill="none" stroke="var(--accent-line)" strokeWidth="1.4" />
        <circle cx="160" cy="58" r="32" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <circle cx="160" cy="50" r="8.5" fill="var(--fg)" opacity="0.92" />
        <path
          d="M144 74c4.2-8.4 9.4-12.6 16-12.6S171.8 65.6 176 74"
          fill="none"
          stroke="var(--fg)"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.5"
        />

        <circle cx="100" cy="136" r="24" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <circle cx="100" cy="130" r="6.2" fill="var(--muted)" />
        <path d="M88 148c3-6.2 7-9.4 12-9.4s9 3.2 12 9.4" fill="none" stroke="var(--muted)" strokeWidth="2.4" strokeLinecap="round" />

        <circle cx="220" cy="136" r="24" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <circle cx="220" cy="130" r="6.2" fill="var(--muted)" />
        <path d="M208 148c3-6.2 7-9.4 12-9.4s9 3.2 12 9.4" fill="none" stroke="var(--muted)" strokeWidth="2.4" strokeLinecap="round" />

        <circle className="hf-blip" cx="117" cy="153" r="4.2" fill="var(--accent)" stroke="var(--bg)" strokeWidth="2" />
        <circle className="hf-blip hf-delay-2" cx="237" cy="153" r="4.2" fill="var(--accent)" stroke="var(--bg)" strokeWidth="2" />
      </svg>
    ),
  },
  {
    id: "board",
    to: "/kanban",
    title: "See the work on a board",
    desc: "Columns, WIP limits and cards the agent moves while it works.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A board with a card moving between columns">
        <defs>
          <pattern id="hf-dots-board" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="var(--line-strong)" />
          </pattern>
        </defs>
        <rect width="320" height="180" fill="url(#hf-dots-board)" />

        <g fill="var(--surface-3)" stroke="var(--line)">
          <rect x="20" y="16" width="86" height="148" rx="8" />
          <rect x="117" y="16" width="86" height="148" rx="8" />
          <rect x="214" y="16" width="86" height="148" rx="8" />
        </g>
        <g fill="var(--line-strong)">
          <rect x="32" y="28" width="28" height="4" rx="2" />
          <rect x="129" y="28" width="28" height="4" rx="2" />
          <rect x="226" y="28" width="28" height="4" rx="2" />
        </g>

        <g fill="var(--bg)" stroke="var(--line-strong)" strokeWidth="0.9">
          <rect x="32" y="44" width="62" height="13" rx="3.5" />
          <rect x="32" y="112" width="62" height="13" rx="3.5" />
          <rect x="129" y="44" width="62" height="13" rx="3.5" />
          <rect x="129" y="112" width="62" height="13" rx="3.5" />
          <rect x="226" y="44" width="62" height="13" rx="3.5" />
          <rect x="226" y="112" width="62" height="13" rx="3.5" />
        </g>
        <g stroke="var(--line-strong)" strokeWidth="2.4" strokeLinecap="round" opacity="0.7">
          <path d="M40 50.5h30" />
          <path d="M40 118.5h20" />
          <path d="M137 50.5h34" />
          <path d="M137 118.5h24" />
          <path d="M234 50.5h28" />
          <path d="M234 118.5h32" />
        </g>
        <circle className="hf-check" cx="277" cy="50.5" r="3.6" fill="var(--ok)" />

        <g className="hf-travel">
          <rect x="32" y="78" width="62" height="17" rx="4" fill="var(--accent-soft)" stroke="var(--accent-line)" />
          <rect x="39" y="84" width="28" height="3.4" rx="1.7" fill="var(--accent)" />
          <rect x="39" y="90" width="17" height="2.6" rx="1.3" fill="var(--accent)" opacity="0.5" />
        </g>
      </svg>
    ),
  },
  {
    id: "automations",
    to: "/automations",
    title: "Put it on a schedule",
    desc: "Cron, intervals and signed webhooks that start a real chat.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A schedule dial next to a list of upcoming runs">
        <defs>
          <pattern id="hf-dots-automations" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="var(--line-strong)" />
          </pattern>
        </defs>
        <rect width="320" height="180" fill="url(#hf-dots-automations)" />

        <circle cx="84" cy="90" r="56" fill="var(--surface-3)" stroke="var(--line)" />
        <circle
          className="hf-arc"
          cx="84"
          cy="90"
          r="56"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeDasharray="100 252"
        />
        <g stroke="var(--line-strong)" strokeWidth="1.8" strokeLinecap="round">
          {Array.from({ length: 12 }, (_, index) => {
            const angle = (index / 12) * Math.PI * 2;
            const major = index % 3 === 0;
            return (
              <line
                key={index}
                x1={84 + Math.cos(angle) * 45}
                y1={90 + Math.sin(angle) * 45}
                x2={84 + Math.cos(angle) * (major ? 34 : 39)}
                y2={90 + Math.sin(angle) * (major ? 34 : 39)}
                opacity={major ? 0.9 : 0.4}
              />
            );
          })}
        </g>
        <circle cx="84" cy="90" r="6" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <line className="hf-hand" x1="84" y1="90" x2="84" y2="40" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" />
        <circle className="hf-hand-dot" cx="84" cy="40" r="4" fill="var(--accent)" />

        <g fill="var(--surface-3)" stroke="var(--line)">
          <rect className="hf-run" x="162" y="44" width="140" height="26" rx="7" />
          <rect className="hf-run hf-run-2" x="162" y="77" width="140" height="26" rx="7" />
          <rect className="hf-run hf-run-3" x="162" y="110" width="140" height="26" rx="7" />
        </g>
        <circle cx="176" cy="57" r="3.4" fill="var(--ok)" />
        <circle cx="176" cy="90" r="3.4" fill="var(--accent)" />
        <circle cx="176" cy="123" r="3.4" fill="var(--line-strong)" />
        <g fill="var(--line-strong)">
          <rect x="188" y="55" width="56" height="4" rx="2" />
          <rect x="188" y="88" width="76" height="4" rx="2" />
          <rect x="188" y="121" width="46" height="4" rx="2" />
        </g>
      </svg>
    ),
  },
  {
    id: "channels",
    to: "/channels",
    title: "Talk to it from anywhere",
    desc: "Telegram, WhatsApp, Discord, Slack and a drop-in webchat widget.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="Messages arriving from chat apps and an answer going back">
        <defs>
          <pattern id="hf-dots-channels" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="var(--line-strong)" />
          </pattern>
        </defs>
        <rect width="320" height="180" fill="url(#hf-dots-channels)" />

        <g className="hf-bubble hf-bubble-1">
          <rect x="16" y="28" width="150" height="42" rx="12" fill="var(--surface-3)" stroke="var(--line-strong)" />
          <rect x="32" y="42" width="96" height="4.2" rx="2.1" fill="var(--muted)" />
          <rect x="32" y="54" width="62" height="4.2" rx="2.1" fill="var(--muted)" opacity="0.6" />
        </g>

        <g className="hf-bubble hf-bubble-2">
          <rect x="152" y="84" width="152" height="42" rx="12" fill="var(--accent-soft)" stroke="var(--accent-line)" />
          <rect x="168" y="98" width="80" height="4.2" rx="2.1" fill="var(--accent)" opacity="0.85" />
          <rect x="168" y="110" width="48" height="4.2" rx="2.1" fill="var(--accent)" opacity="0.5" />
          <path
            d="M280 99l3.6 4 6.6-7.4"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        <g className="hf-bubble hf-bubble-3">
          <rect x="16" y="138" width="100" height="30" rx="11" fill="var(--surface-3)" stroke="var(--line-strong)" />
          <rect x="30" y="151" width="54" height="4.2" rx="2.1" fill="var(--muted)" opacity="0.85" />
        </g>

        <circle className="hf-ping" cx="300" cy="42" r="4.4" fill="var(--ok)" />
        <circle className="hf-ping hf-delay-1" cx="16" cy="104" r="4" fill="var(--accent)" />
      </svg>
    ),
  },
  {
    id: "skills",
    to: "/skills",
    title: "Teach it your skills",
    desc: "Skill folders the agent reads on demand, written in plain Markdown.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A fan of skill folders with a highlighted page">
        <defs>
          <pattern id="hf-dots-skills" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="var(--line-strong)" />
          </pattern>
        </defs>
        <rect width="320" height="180" fill="url(#hf-dots-skills)" />

        <rect className="hf-deck hf-deck-1" x="64" y="34" width="150" height="96" rx="10" fill="var(--surface-3)" stroke="var(--line)" />
        <rect className="hf-deck hf-deck-2" x="82" y="47" width="150" height="96" rx="10" fill="var(--surface-3)" stroke="var(--line)" />

        <rect x="100" y="60" width="150" height="96" rx="10" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <rect x="114" y="74" width="52" height="6" rx="3" fill="var(--accent)" />
        <rect x="114" y="90" width="112" height="4" rx="2" fill="var(--line-strong)" />
        <rect x="114" y="102" width="94" height="4" rx="2" fill="var(--line-strong)" opacity="0.8" />
        <rect x="114" y="114" width="66" height="4" rx="2" fill="var(--line-strong)" opacity="0.6" />
        <rect x="114" y="130" width="36" height="4" rx="2" fill="var(--accent)" opacity="0.55" />
        <circle className="hf-blip" cx="240" cy="52" r="4" fill="var(--accent)" />
      </svg>
    ),
  },
  {
    id: "memory",
    to: "/knowledge",
    title: "Give it a memory",
    desc: "Memory files and a knowledge base it searches before it asks.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="Remembered notes being searched">
        <defs>
          <pattern id="hf-dots-memory" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="var(--line-strong)" />
          </pattern>
        </defs>
        <rect width="320" height="180" fill="url(#hf-dots-memory)" />

        <g fill="var(--surface-3)" stroke="var(--line)">
          <rect x="20" y="30" width="156" height="36" rx="8" />
          <rect x="20" y="74" width="156" height="36" rx="8" />
          <rect x="20" y="118" width="156" height="36" rx="8" />
        </g>
        <g fill="var(--line-strong)">
          <rect x="44" y="42" width="90" height="4" rx="2" />
          <rect x="44" y="52" width="60" height="3.4" rx="1.7" opacity="0.6" />
          <rect x="44" y="86" width="104" height="4" rx="2" />
          <rect x="44" y="96" width="52" height="3.4" rx="1.7" opacity="0.6" />
          <rect x="44" y="130" width="78" height="4" rx="2" />
          <rect x="44" y="140" width="66" height="3.4" rx="1.7" opacity="0.6" />
        </g>
        <g fill="var(--accent)">
          <circle cx="32" cy="48" r="3" />
          <circle cx="32" cy="92" r="3" opacity="0.7" />
          <circle cx="32" cy="136" r="3" opacity="0.45" />
        </g>

        <g className="hf-scan">
          <circle cx="242" cy="86" r="28" fill="var(--bg)" fillOpacity="0.7" stroke="var(--line-strong)" strokeWidth="2" />
          <line x1="262" y1="106" x2="286" y2="130" stroke="var(--accent)" strokeWidth="3.4" strokeLinecap="round" />
          <circle cx="242" cy="86" r="4.4" fill="var(--accent)" />
        </g>
      </svg>
    ),
  },
  {
    id: "sub-agents",
    to: "/sub-agents",
    title: "Fan out to sub-agents",
    desc: "Isolated runs in parallel, each with its own prompt and tools.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="One agent fanning work out to three sub-agents">
        <defs>
          <pattern id="hf-dots-subagents" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="var(--line-strong)" />
          </pattern>
        </defs>
        <rect width="320" height="180" fill="url(#hf-dots-subagents)" />

        <path className="hf-wire" d="M84 90C124 90 138 51 186 51" />
        <path className="hf-wire" d="M84 90h102" />
        <path className="hf-wire" d="M84 90C124 90 138 129 186 129" />
        <path className="hf-flow" pathLength="100" d="M84 90C124 90 138 51 186 51" />
        <path className="hf-flow hf-delay-1" pathLength="100" d="M84 90h102" />
        <path className="hf-flow hf-delay-2" pathLength="100" d="M84 90C124 90 138 129 186 129" />

        <circle cx="58" cy="90" r="26" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <g fill="var(--accent)">
          <circle cx="50" cy="82" r="2.8" />
          <circle cx="66" cy="82" r="2.8" />
          <circle cx="50" cy="98" r="2.8" />
          <circle cx="66" cy="98" r="2.8" opacity="0.6" />
        </g>

        <g fill="var(--surface-3)" stroke="var(--line)">
          <rect x="188" y="36" width="112" height="30" rx="7" />
          <rect x="188" y="75" width="112" height="30" rx="7" />
          <rect x="188" y="114" width="112" height="30" rx="7" />
        </g>
        <g fill="var(--line-strong)">
          <rect x="200" y="48" width="46" height="4" rx="2" />
          <rect x="200" y="87" width="62" height="4" rx="2" />
          <rect x="200" y="126" width="38" height="4" rx="2" />
        </g>
        <g fill="var(--ok)">
          <circle cx="286" cy="51" r="3.2" />
          <circle cx="286" cy="90" r="3.2" fill="var(--accent)" />
          <circle cx="286" cy="129" r="3.2" fill="var(--line-strong)" />
        </g>
      </svg>
    ),
  },
  {
    id: "custom-agents",
    to: "/custom-agents",
    title: "Tune your own agents",
    desc: "Your own persona, tool list and sampling, saved as an agent.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="An agent persona with adjustable settings">
        <defs>
          <pattern id="hf-dots-custom" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="var(--line-strong)" />
          </pattern>
        </defs>
        <rect width="320" height="180" fill="url(#hf-dots-custom)" />

        <circle cx="84" cy="88" r="42" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <circle cx="84" cy="78" r="11" fill="var(--fg)" opacity="0.9" />
        <path d="M62 112c5.4-11 12-16.6 22-16.6s16.6 5.6 22 16.6" fill="none" stroke="var(--fg)" strokeWidth="3.4" strokeLinecap="round" opacity="0.5" />
        <circle cx="116" cy="118" r="9" fill="var(--accent-soft)" stroke="var(--accent-line)" />
        <path d="M112 118l3 3.2 5.4-6" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

        <g stroke="var(--line-strong)" strokeWidth="3" strokeLinecap="round">
          <line x1="150" y1="60" x2="302" y2="60" />
          <line x1="150" y1="90" x2="302" y2="90" />
          <line x1="150" y1="120" x2="302" y2="120" />
        </g>
        <g stroke="var(--accent-line)" strokeWidth="3" strokeLinecap="round">
          <line x1="150" y1="60" x2="206" y2="60" />
          <line x1="150" y1="120" x2="176" y2="120" />
        </g>
        <circle cx="206" cy="60" r="7.5" fill="var(--accent)" />
        <circle className="hf-knob" cx="246" cy="90" r="7.5" fill="var(--fg)" />
        <circle cx="176" cy="120" r="7.5" fill="var(--accent)" opacity="0.65" />
      </svg>
    ),
  },
  {
    id: "artifacts",
    to: "/artifacts",
    title: "Keep every artifact",
    desc: "Files saved from a chat and previewed without leaving the app.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A grid of saved files with one highlighted">
        <defs>
          <pattern id="hf-dots-artifacts" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="var(--line-strong)" />
          </pattern>
        </defs>
        <rect width="320" height="180" fill="url(#hf-dots-artifacts)" />

        <g fill="var(--surface-3)" stroke="var(--line)">
          <rect x="28" y="28" width="120" height="54" rx="8" />
          <rect x="164" y="28" width="120" height="54" rx="8" />
          <rect x="28" y="96" width="120" height="54" rx="8" />
        </g>
        <g fill="var(--line-strong)">
          <rect x="42" y="42" width="52" height="5" rx="2.5" />
          <rect x="42" y="54" width="76" height="3.6" rx="1.8" opacity="0.65" />
          <rect x="178" y="42" width="68" height="5" rx="2.5" />
          <rect x="178" y="54" width="44" height="3.6" rx="1.8" opacity="0.65" />
          <rect x="42" y="110" width="58" height="5" rx="2.5" />
          <rect x="42" y="122" width="80" height="3.6" rx="1.8" opacity="0.65" />
        </g>

        <g className="hf-pop">
          <rect x="164" y="96" width="120" height="54" rx="8" fill="var(--accent-soft)" stroke="var(--accent-line)" />
          <rect x="178" y="110" width="62" height="5" rx="2.5" fill="var(--accent)" />
          <rect x="178" y="122" width="38" height="3.6" rx="1.8" fill="var(--accent)" opacity="0.55" />
          <path d="M258 110v16m0 0l-5-5m5 5l5-5" fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </svg>
    ),
  },
  {
    id: "slides",
    to: "/slides",
    title: "Build a deck",
    desc: "HTML slides grouped into projects, exported as PNG, JPG or PPTX.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A deck of slides advancing one by one">
        <defs>
          <pattern id="hf-dots-slides" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="var(--line-strong)" />
          </pattern>
        </defs>
        <rect width="320" height="180" fill="url(#hf-dots-slides)" />

        <g fill="var(--surface-3)" stroke="var(--line)">
          <rect x="18" y="62" width="88" height="52" rx="6" />
          <rect x="116" y="62" width="88" height="52" rx="6" />
          <rect x="214" y="62" width="88" height="52" rx="6" />
        </g>
        <g fill="var(--line-strong)">
          <rect x="30" y="76" width="40" height="5" rx="2.5" />
          <rect x="30" y="88" width="62" height="3.6" rx="1.8" opacity="0.6" />
          <rect x="30" y="98" width="48" height="3.6" rx="1.8" opacity="0.45" />
          <rect x="128" y="76" width="48" height="5" rx="2.5" />
          <rect x="128" y="88" width="58" height="3.6" rx="1.8" opacity="0.6" />
          <rect x="128" y="98" width="40" height="3.6" rx="1.8" opacity="0.45" />
          <rect x="226" y="76" width="36" height="5" rx="2.5" />
          <rect x="226" y="88" width="56" height="3.6" rx="1.8" opacity="0.6" />
          <rect x="226" y="98" width="46" height="3.6" rx="1.8" opacity="0.45" />
        </g>

        <rect className="hf-step hf-step-1" x="18" y="62" width="88" height="52" rx="6" fill="none" stroke="var(--accent)" strokeWidth="2" />
        <rect className="hf-step hf-step-2" x="116" y="62" width="88" height="52" rx="6" fill="none" stroke="var(--accent)" strokeWidth="2" />
        <rect className="hf-step hf-step-3" x="214" y="62" width="88" height="52" rx="6" fill="none" stroke="var(--accent)" strokeWidth="2" />

        <g className="hf-step hf-step-1">
          <circle cx="162" cy="132" r="3" fill="var(--accent)" />
        </g>
        <g fill="var(--line-strong)" opacity="0.5">
          <circle cx="146" cy="132" r="2.6" />
          <circle cx="178" cy="132" r="2.6" />
        </g>
      </svg>
    ),
  },
  {
    id: "design",
    to: "/designs",
    title: "Design in the open",
    desc: "Whole page designs previewed at desktop, tablet and phone widths.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A design previewed on a desktop frame and a phone frame">
        <defs>
          <pattern id="hf-dots-design" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="var(--line-strong)" />
          </pattern>
        </defs>
        <rect width="320" height="180" fill="url(#hf-dots-design)" />

        <g fill="var(--surface-3)" stroke="var(--line)">
          <rect x="24" y="26" width="168" height="112" rx="9" />
          <rect x="204" y="50" width="92" height="116" rx="11" />
        </g>
        <rect x="24" y="26" width="168" height="16" rx="8" fill="var(--bg)" stroke="var(--line)" />
        <g fill="var(--line-strong)">
          <circle cx="37" cy="34" r="2.6" />
          <circle cx="46" cy="34" r="2.6" />
          <circle cx="55" cy="34" r="2.6" />
        </g>

        <rect x="38" y="54" width="66" height="70" rx="5" fill="var(--bg)" stroke="var(--line)" />
        <rect x="114" y="54" width="66" height="70" rx="5" fill="var(--bg)" stroke="var(--line)" />
        <g fill="var(--line-strong)">
          <rect x="46" y="62" width="36" height="4" rx="2" />
          <rect x="46" y="72" width="48" height="3.2" rx="1.6" opacity="0.6" />
          <rect x="122" y="62" width="28" height="4" rx="2" />
          <rect x="122" y="72" width="44" height="3.2" rx="1.6" opacity="0.6" />
        </g>
        <rect className="hf-breathe" x="122" y="84" width="50" height="30" rx="4" fill="var(--accent-soft)" stroke="var(--accent-line)" />

        <rect x="216" y="64" width="68" height="10" rx="5" fill="var(--bg)" stroke="var(--line)" />
        <g fill="var(--line-strong)">
          <rect x="216" y="84" width="52" height="4" rx="2" />
          <rect x="216" y="94" width="38" height="3.2" rx="1.6" opacity="0.6" />
        </g>
        <rect x="216" y="106" width="52" height="34" rx="5" fill="var(--bg)" stroke="var(--accent-line)" />
        <rect x="224" y="150" width="26" height="3.4" rx="1.7" fill="var(--line-strong)" />
      </svg>
    ),
  },
  {
    id: "connectors",
    to: "/connectors",
    title: "Plug in your tools",
    desc: "Composio connectors and MCP servers add their tools to the loop.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="App tiles connected to the agent">
        <defs>
          <pattern id="hf-dots-connectors" width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1" fill="var(--line-strong)" />
          </pattern>
        </defs>
        <rect width="320" height="180" fill="url(#hf-dots-connectors)" />

        <path className="hf-wire" d="M90 50C132 50 132 76 146 84" />
        <path className="hf-wire" d="M230 50C188 50 188 76 174 84" />
        <path className="hf-wire" d="M90 130C132 130 132 104 146 96" />
        <path className="hf-wire" d="M230 130C188 130 188 104 174 96" />
        <path className="hf-flow" pathLength="100" d="M90 50C132 50 132 76 146 84" />
        <path className="hf-flow hf-delay-1" pathLength="100" d="M230 50C188 50 188 76 174 84" />
        <path className="hf-flow hf-delay-2" pathLength="100" d="M90 130C132 130 132 104 146 96" />
        <path className="hf-flow hf-delay-1" pathLength="100" d="M230 130C188 130 188 104 174 96" />

        <circle cx="160" cy="90" r="24" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <g fill="var(--accent)">
          <rect x="152" y="82" width="6" height="6" rx="1.6" />
          <rect x="162" y="82" width="6" height="6" rx="1.6" opacity="0.7" />
          <rect x="152" y="92" width="6" height="6" rx="1.6" opacity="0.7" />
          <rect x="162" y="92" width="6" height="6" rx="1.6" />
        </g>

        <g fill="var(--surface-3)" stroke="var(--line)">
          <rect x="26" y="32" width="64" height="36" rx="8" />
          <rect x="230" y="32" width="64" height="36" rx="8" />
          <rect x="26" y="112" width="64" height="36" rx="8" />
          <rect x="230" y="112" width="64" height="36" rx="8" />
        </g>
        <g fill="var(--line-strong)">
          <circle cx="44" cy="50" r="4" />
          <rect x="54" y="47" width="24" height="4" rx="2" />
          <circle cx="248" cy="50" r="4" />
          <rect x="258" y="47" width="24" height="4" rx="2" />
          <circle cx="44" cy="130" r="4" />
          <rect x="54" y="127" width="24" height="4" rx="2" />
          <circle cx="248" cy="130" r="4" />
          <rect x="258" y="127" width="24" height="4" rx="2" />
        </g>
        <circle className="hf-ping" cx="160" cy="90" r="30" fill="none" stroke="var(--accent-line)" strokeWidth="1.2" />
      </svg>
    ),
  },
];

/**
 * Twelve feature cards under the Home prompt box: two per line on a normal screen, three on a wide
 * one, one on a phone. Every card opens a real screen; the artwork is theme-token SVG with CSS
 * keyframes, so it follows all 80 palettes and freezes under `prefers-reduced-motion`.
 */
export function HomeFeatures() {
  const navigate = useNavigate();

  return (
    <section className="home-features" aria-label="What Mythopus can do">
      <p className="home-features-head">Everything Mythopus can do</p>
      <div className="home-features-grid">
        {FEATURES.map((feature) => (
          <button key={feature.id} type="button" className="feature-card" onClick={() => navigate(feature.to)}>
            <span className="feature-art">{feature.art}</span>
            <span className="feature-body">
              <span className="feature-head">
                <span className="feature-title">{feature.title}</span>
                <ArrowUpRight className="feature-arrow" size={15} aria-hidden="true" />
              </span>
              <span className="feature-desc">{feature.desc}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
