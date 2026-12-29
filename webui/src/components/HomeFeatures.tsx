import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { REPO_URL } from "../lib/links";
import { Logo } from "./Logo";

/**
 * Home gallery. Every card is one capability of the app and links to the screen that owns it.
 *
 * The artwork shares one drawing language: a 320x180 frame with a dot grid, `--surface-3` shapes
 * outlined with `--line`, `--line-strong` content bars and `--accent` for whatever moves. Nothing is
 * hardcoded to a palette, so the gallery follows all 80 themes.
 */

type BarItem = [number, number, number, number?];

function Dots({ id }: { id: string }) {
  return (
    <>
      <defs>
        <pattern id={`hf-dots-${id}`} width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="1" fill="var(--line-strong)" />
        </pattern>
      </defs>
      <rect width="320" height="180" fill={`url(#hf-dots-${id})`} />
    </>
  );
}

function Bars({ items, fill = "var(--line-strong)" }: { items: BarItem[]; fill?: string }) {
  return (
    <g fill={fill}>
      {items.map(([x, y, w, h = 4], index) => (
        <rect key={index} x={x} y={y} width={w} height={h} rx={h / 2} />
      ))}
    </g>
  );
}

function Person({ cx, cy, r, ink = "var(--fg)" }: { cx: number; cy: number; r: number; ink?: string }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="var(--surface-3)" stroke="var(--line-strong)" />
      <circle cx={cx} cy={cy - r * 0.2} r={r * 0.26} fill={ink} opacity="0.92" />
      <path
        d={`M${cx - r * 0.56} ${cy + r * 0.48}a${r * 0.56} ${r * 0.56} 0 0 1 ${r * 1.12} 0`}
        fill="none"
        stroke={ink}
        strokeWidth={r * 0.17}
        strokeLinecap="round"
        opacity="0.5"
      />
    </g>
  );
}

function Panel({ x, y, w, h, r = 8 }: { x: number; y: number; w: number; h: number; r?: number }) {
  return <rect x={x} y={y} width={w} height={h} rx={r} fill="var(--surface-3)" stroke="var(--line)" />;
}

function Window({ x, y, w, h, r = 8 }: { x: number; y: number; w: number; h: number; r?: number }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={r} fill="var(--surface-3)" stroke="var(--line)" />
      <line x1={x} y1={y + 15} x2={x + w} y2={y + 15} stroke="var(--line)" />
      <g fill="var(--line-strong)">
        <circle cx={x + 11} cy={y + 7.5} r={2.4} />
        <circle cx={x + 20} cy={y + 7.5} r={2.4} />
        <circle cx={x + 29} cy={y + 7.5} r={2.4} />
      </g>
    </g>
  );
}

const favicon = (domain: string) => `https://www.google.com/s2/favicons?sz=128&domain=${domain}`;

/** Brand marks come from the same sources the app itself uses: the server-side channel logo cache
 *  for chat platforms, the favicon service for providers, apps and agents. */
const channelLogo = (kind: string) => `/api/channels/logos/${kind}`;

function Brand({ x, y, size, src }: { x: number; y: number; size: number; src: string }) {
  return (
    <image
      href={src}
      x={x}
      y={y}
      width={size}
      height={size}
      preserveAspectRatio="xMidYMid meet"
      style={{ pointerEvents: "none" }}
    />
  );
}

function McpMark({ x, y, size, color = "var(--fg)" }: { x: number; y: number; size: number; color?: string }) {
  return (
    <g
      transform={`translate(${x} ${y}) scale(${size / 180})`}
      fill="none"
      stroke={color}
      strokeWidth="15"
      strokeLinecap="round"
    >
      <path d="M23.5996 85.2532L86.2021 22.6507C94.8457 14.0071 108.86 14.0071 117.503 22.6507C126.147 31.2942 126.147 45.3083 117.503 53.9519L70.2254 101.23" />
      <path d="M70.8789 100.578L117.504 53.952C126.148 45.3083 140.163 45.3083 148.806 53.952L149.132 54.278C157.776 62.9216 157.776 76.9357 149.132 85.5792L92.5139 142.198C89.6327 145.079 89.6327 149.75 92.5139 152.631L104.14 164.257" />
      <path d="M101.853 38.3013L55.553 84.6011C46.9094 93.2447 46.9094 107.258 55.553 115.902C64.1966 124.546 78.2106 124.546 86.8543 115.902L133.154 69.6025" />
    </g>
  );
}

interface Feature {
  id: string;
  title: string;
  desc: string;
  to?: string;
  href?: string;
  art: ReactNode;
}

interface Group {
  id: string;
  label: string;
  items: Feature[];
}

const AGENTS: Feature[] = [
  {
    id: "teams",
    to: "/multi-agent",
    title: "Run a team of agents",
    desc: "A CEO or leader splits the work, delegates to specialists and reports back.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A leader agent delegating to two members">
        <Dots id="teams" />
        <circle cx="160" cy="86" r="80" fill="none" stroke="var(--line)" opacity="0.75" />

        <path className="hf-wire" d="M160 90C160 118 122 120 100 136" />
        <path className="hf-wire" d="M160 90C160 118 198 120 220 136" />
        <path className="hf-flow" pathLength="100" d="M160 90C160 118 122 120 100 136" />
        <path className="hf-flow hf-delay-1" pathLength="100" d="M160 90C160 118 198 120 220 136" />

        <circle className="hf-halo" cx="160" cy="58" r="32" fill="none" stroke="var(--accent-line)" strokeWidth="1.4" />
        <Person cx={160} cy={58} r={32} />
        <Person cx={100} cy={136} r={24} ink="var(--muted)" />
        <Person cx={220} cy={136} r={24} ink="var(--muted)" />

        <circle className="hf-blip" cx="117" cy="153" r="4.2" fill="var(--accent)" stroke="var(--bg)" strokeWidth="2" />
        <circle className="hf-blip hf-delay-2" cx="237" cy="153" r="4.2" fill="var(--accent)" stroke="var(--bg)" strokeWidth="2" />
      </svg>
    ),
  },
  {
    id: "sub-agents",
    to: "/sub-agents",
    title: "Fan out to sub-agents",
    desc: "Isolated runs in parallel, each with its own prompt and tool list.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="One agent fanning work out to three sub-agents">
        <Dots id="sub-agents" />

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

        <Panel x={188} y={36} w={112} h={30} r={7} />
        <Panel x={188} y={75} w={112} h={30} r={7} />
        <Panel x={188} y={114} w={112} h={30} r={7} />
        <Bars items={[[200, 48, 46], [200, 87, 62], [200, 126, 38]]} />
        <g>
          <circle cx="286" cy="51" r="3.2" fill="var(--ok)" />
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
    desc: "Your own persona, tool list and sampling, saved as a reusable agent.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="An agent persona with adjustable settings">
        <Dots id="custom-agents" />

        <Person cx={84} cy={88} r={42} />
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
    id: "modes",
    to: "/settings?tab=modes",
    title: "Pick a mode, or write one",
    desc: "Eleven built-in modes plus Plan first, Ask and Swarm task modes.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="Task mode pills above a grid of modes">
        <Dots id="modes" />

        <Panel x={22} y={22} w={88} h={24} r={12} />
        <Panel x={118} y={22} w={88} h={24} r={12} />
        <Panel x={214} y={22} w={88} h={24} r={12} />
        <Bars items={[[36, 32, 44], [132, 32, 44], [228, 32, 44]]} />
        <rect className="hf-step hf-step-1" x="22" y="22" width="88" height="24" rx="12" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="1.6" />
        <rect className="hf-step hf-step-2" x="118" y="22" width="88" height="24" rx="12" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="1.6" />
        <rect className="hf-step hf-step-3" x="214" y="22" width="88" height="24" rx="12" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="1.6" />

        <Panel x={22} y={62} w={88} h={48} r={9} />
        <Panel x={118} y={62} w={88} h={48} r={9} />
        <Panel x={214} y={62} w={88} h={48} r={9} />
        <Panel x={22} y={118} w={88} h={48} r={9} />
        <Panel x={118} y={118} w={88} h={48} r={9} />
        <Panel x={214} y={118} w={88} h={48} r={9} />

        <rect x="34" y="72" width="22" height="22" rx="7" fill="var(--accent-soft)" stroke="var(--accent-line)" />
        <rect x="130" y="72" width="22" height="22" rx="7" fill="var(--bg)" stroke="var(--line-strong)" />
        <rect x="226" y="72" width="22" height="22" rx="7" fill="var(--bg)" stroke="var(--line-strong)" />
        <rect x="34" y="128" width="22" height="22" rx="7" fill="var(--bg)" stroke="var(--line-strong)" />
        <rect x="130" y="128" width="22" height="22" rx="7" fill="var(--bg)" stroke="var(--line-strong)" />
        <rect x="226" y="128" width="22" height="22" rx="7" fill="var(--bg)" stroke="var(--line-strong)" />

        <circle cx="45" cy="83" r="5.4" fill="var(--accent)" />
        <rect x="137" y="77" width="10" height="10" rx="2.6" fill="var(--muted)" />
        <path d="M232 90l6-11 6 11z" fill="var(--muted)" />
        <rect x="40" y="134" width="10" height="10" rx="2.6" fill="var(--muted)" />
        <path d="M136 139l5-4.5 5 4.5-5 4.5z" fill="var(--muted)" />
        <g fill="var(--muted)">
          <rect x="232" y="132" width="10" height="3.4" rx="1.7" />
          <rect x="232" y="139" width="14" height="3.4" rx="1.7" />
        </g>

        <Bars
          items={[
            [34, 101, 32, 4],
            [130, 101, 40, 4],
            [226, 101, 28, 4],
            [34, 157, 38, 4],
            [130, 157, 26, 4],
            [226, 157, 34, 4],
          ]}
        />
      </svg>
    ),
  },
  {
    id: "side-by-side",
    to: "/side-by-side",
    title: "Two chats side by side",
    desc: "Run one prompt against two models and compare the answers.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="Two chat panes answering the same prompt">
        <Dots id="side-by-side" />

        <Panel x={14} y={18} w={140} h={144} r={10} />
        <Panel x={166} y={18} w={140} h={144} r={10} />

        <rect x="26" y="32" width="96" height="22" rx="8" fill="var(--bg)" stroke="var(--line-strong)" />
        <rect x="26" y="62" width="64" height="18" rx="7" fill="var(--bg)" stroke="var(--line-strong)" />
        <rect className="hf-bubble" x="26" y="94" width="108" height="24" rx="9" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <rect className="hf-bubble hf-delay-1" x="26" y="124" width="80" height="18" rx="7" fill="var(--surface-3)" stroke="var(--line-strong)" />

        <rect x="178" y="32" width="96" height="22" rx="8" fill="var(--bg)" stroke="var(--line-strong)" />
        <rect className="hf-bubble hf-delay-1" x="178" y="62" width="112" height="24" rx="9" fill="var(--accent-soft)" stroke="var(--accent-line)" />
        <rect className="hf-bubble hf-delay-2" x="210" y="92" width="80" height="18" rx="7" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <rect className="hf-bubble hf-delay-2" x="178" y="116" width="64" height="18" rx="7" fill="var(--surface-3)" stroke="var(--line-strong)" />

        <Bars items={[[38, 40, 60, 5], [38, 69, 40, 4], [178, 40, 60, 5], [190, 100, 32, 4]]} fill="var(--muted)" />
      </svg>
    ),
  },
  {
    id: "profiles",
    to: "/profile",
    title: "Keep profiles apart",
    desc: "Separate databases, keys, memory and drafts for each line of work.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="Four profile tiles, one selected">
        <Dots id="profiles" />

        <g>
          <Panel x={36} y={38} w={54} h={54} r={12} />
          <Panel x={102} y={38} w={54} h={54} r={12} />
          <Panel x={168} y={38} w={54} h={54} r={12} />
          <Panel x={234} y={38} w={54} h={54} r={12} />
        </g>

        <g fill="var(--fg)" opacity="0.78">
          <rect x="47" y="49" width="9" height="9" rx="2.2" />
          <rect x="60" y="49" width="9" height="9" rx="2.2" />
          <rect x="47" y="62" width="9" height="9" rx="2.2" />
          <rect x="73" y="62" width="9" height="9" rx="2.2" />
          <rect x="60" y="75" width="9" height="9" rx="2.2" />

          <rect x="126" y="49" width="9" height="9" rx="2.2" />
          <rect x="113" y="62" width="9" height="9" rx="2.2" />
          <rect x="126" y="62" width="9" height="9" rx="2.2" />
          <rect x="139" y="75" width="9" height="9" rx="2.2" />

          <rect x="179" y="49" width="9" height="9" rx="2.2" />
          <rect x="205" y="49" width="9" height="9" rx="2.2" />
          <rect x="192" y="62" width="9" height="9" rx="2.2" />
          <rect x="179" y="75" width="9" height="9" rx="2.2" />
          <rect x="205" y="75" width="9" height="9" rx="2.2" />
        </g>
        <rect className="hf-breathe" x="102" y="38" width="54" height="54" rx="12" fill="none" stroke="var(--accent)" strokeWidth="2" />
        <g stroke="var(--accent)" strokeWidth="2" strokeLinecap="round">
          <line x1="255" y1="65" x2="267" y2="65" />
          <line x1="261" y1="59" x2="261" y2="71" />
        </g>

        <Bars items={[[44, 104, 38, 4], [110, 104, 38, 4], [176, 104, 38, 4]]} />
        <Bars items={[[44, 116, 24, 3], [110, 116, 26, 3], [176, 116, 20, 3]]} fill="var(--line)" />
      </svg>
    ),
  },
];

const WORK: Feature[] = [
  {
    id: "board",
    to: "/kanban",
    title: "See the work on a board",
    desc: "Columns, WIP limits and cards the agent moves while it works.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A board with a card moving between columns">
        <Dots id="board" />

        <Panel x={20} y={16} w={86} h={148} r={8} />
        <Panel x={117} y={16} w={86} h={148} r={8} />
        <Panel x={214} y={16} w={86} h={148} r={8} />
        <Bars items={[[32, 28, 28], [129, 28, 28], [226, 28, 28]]} />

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
        <Dots id="automations" />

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

        <rect className="hf-run" x="162" y="44" width="140" height="26" rx="7" fill="var(--surface-3)" stroke="var(--line)" />
        <rect className="hf-run hf-run-2" x="162" y="77" width="140" height="26" rx="7" fill="var(--surface-3)" stroke="var(--line)" />
        <rect className="hf-run hf-run-3" x="162" y="110" width="140" height="26" rx="7" fill="var(--surface-3)" stroke="var(--line)" />
        <circle cx="176" cy="57" r="3.4" fill="var(--ok)" />
        <circle cx="176" cy="90" r="3.4" fill="var(--accent)" />
        <circle cx="176" cy="123" r="3.4" fill="var(--line-strong)" />
        <Bars items={[[188, 55, 56], [188, 88, 76], [188, 121, 46]]} />
      </svg>
    ),
  },
  {
    id: "memory",
    to: "/memory",
    title: "Give it a memory",
    desc: "Memory files a background agent keeps current between chats.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="Remembered notes being searched">
        <Dots id="memory" />

        <Panel x={20} y={30} w={156} h={36} r={8} />
        <Panel x={20} y={74} w={156} h={36} r={8} />
        <Panel x={20} y={118} w={156} h={36} r={8} />
        <Bars
          items={[[44, 42, 90], [44, 52, 60, 3.4], [44, 86, 104], [44, 96, 52, 3.4], [44, 130, 78], [44, 140, 66, 3.4]]}
        />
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
    id: "knowledge",
    to: "/knowledge",
    title: "Keep the source material",
    desc: "A knowledge base of docs, pages and notes it can search first.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="An open book of reference material">
        <Dots id="knowledge" />

        <path
          d="M160 134V44c-26 10-58 12-84 10v70c26 2 58 8 84 10z"
          fill="var(--surface-3)"
          stroke="var(--line-strong)"
        />
        <path
          d="M160 134V44c26 10 58 12 84 10v70c-26 2-58 8-84 10z"
          fill="var(--surface-3)"
          stroke="var(--line-strong)"
        />
        <line x1="160" y1="44" x2="160" y2="134" stroke="var(--line)" />

        <Bars
          items={[
            [90, 66, 50, 4],
            [90, 78, 58, 3.4],
            [90, 90, 44, 3.4],
            [90, 102, 54, 3.4],
            [172, 66, 58, 4],
            [172, 78, 46, 3.4],
            [172, 90, 60, 3.4],
            [172, 102, 40, 3.4],
          ]}
        />
        <Bars items={[[90, 116, 34, 3.4], [172, 116, 40, 3.4]]} fill="var(--line)" />

        <path className="hf-sway" d="M154 24h12v32l-6-7-6 7z" fill="var(--accent)" />
      </svg>
    ),
  },
  {
    id: "skills",
    to: "/skills",
    title: "Teach it your skills",
    desc: "Skill folders the agent reads on demand, written in plain Markdown.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A stack of skill pages">
        <Dots id="skills" />

        <rect className="hf-deck hf-deck-1" x="64" y="34" width="150" height="96" rx="10" fill="var(--surface-3)" stroke="var(--line)" />
        <rect className="hf-deck hf-deck-2" x="82" y="47" width="150" height="96" rx="10" fill="var(--surface-3)" stroke="var(--line)" />

        <rect x="100" y="60" width="150" height="96" rx="10" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <rect x="114" y="74" width="52" height="6" rx="3" fill="var(--accent)" />
        <Bars items={[[114, 90, 112], [114, 102, 94], [114, 114, 66]]} />
        <rect x="114" y="130" width="36" height="4" rx="2" fill="var(--accent)" opacity="0.55" />
        <circle className="hf-blip" cx="240" cy="52" r="4" fill="var(--accent)" />
      </svg>
    ),
  },
  {
    id: "attachments",
    to: "/settings?tab=instructions",
    title: "Attach context per message",
    desc: "Type / for skills, memory and docs, @ for any file in the workspace.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A prompt with attached context chips and a palette">
        <Dots id="attachments" />

        <rect x="18" y="24" width="284" height="62" rx="12" fill="var(--bg)" stroke="var(--line-strong)" />
        <g fill="var(--accent-soft)" stroke="var(--accent-line)">
          <rect x="30" y="38" width="58" height="22" rx="11" />
          <rect x="96" y="38" width="52" height="22" rx="11" />
          <rect x="156" y="38" width="58" height="22" rx="11" />
        </g>
        <Bars items={[[42, 47, 34, 4], [108, 47, 28, 4], [168, 47, 34, 4]]} fill="var(--accent)" />
        <line className="hf-caret" x1="232" y1="40" x2="232" y2="58" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />

        <rect x="120" y="96" width="182" height="70" rx="10" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <g fill="var(--bg)" stroke="var(--line)">
          <rect x="132" y="106" width="158" height="16" rx="6" />
          <rect x="132" y="126" width="158" height="16" rx="6" />
          <rect x="132" y="146" width="158" height="16" rx="6" />
        </g>
        <circle cx="142" cy="114" r="3" fill="var(--line-strong)" />
        <circle cx="142" cy="134" r="3" fill="var(--line-strong)" />
        <circle cx="142" cy="154" r="3" fill="var(--line-strong)" />
        <Bars items={[[152, 112, 84, 4], [152, 132, 104, 4], [152, 152, 70, 4]]} />
        <rect className="hf-step hf-step-1" x="132" y="106" width="158" height="16" rx="6" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="1.4" />
        <rect className="hf-step hf-step-2" x="132" y="126" width="158" height="16" rx="6" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="1.4" />
        <rect className="hf-step hf-step-3" x="132" y="146" width="158" height="16" rx="6" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="1.4" />
      </svg>
    ),
  },
];

const CREATE: Feature[] = [
  {
    id: "slides",
    to: "/slides",
    title: "Build a deck",
    desc: "HTML slides grouped into projects, exported as PNG, JPG or PPTX.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A deck of slides advancing one by one">
        <Dots id="slides" />

        <Panel x={18} y={62} w={88} h={52} r={6} />
        <Panel x={116} y={62} w={88} h={52} r={6} />
        <Panel x={214} y={62} w={88} h={52} r={6} />
        <Bars
          items={[
            [30, 76, 40, 5],
            [30, 88, 62, 3.6],
            [30, 98, 48, 3.6],
            [128, 76, 48, 5],
            [128, 88, 58, 3.6],
            [128, 98, 40, 3.6],
            [226, 76, 36, 5],
            [226, 88, 56, 3.6],
            [226, 98, 46, 3.6],
          ]}
        />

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
        <Dots id="design" />

        <Window x={24} y={26} w={168} h={112} r={9} />
        <Panel x={204} y={50} w={92} h={116} r={11} />

        <rect x="38" y="54" width="66" height="70" rx="5" fill="var(--bg)" stroke="var(--line)" />
        <rect x="114" y="54" width="66" height="70" rx="5" fill="var(--bg)" stroke="var(--line)" />
        <Bars items={[[46, 62, 36], [46, 72, 48, 3.2], [122, 62, 28], [122, 72, 44, 3.2]]} />
        <rect className="hf-breathe" x="122" y="84" width="50" height="30" rx="4" fill="var(--accent-soft)" stroke="var(--accent-line)" />

        <rect x="216" y="64" width="68" height="10" rx="5" fill="var(--bg)" stroke="var(--line)" />
        <Bars items={[[216, 84, 52], [216, 94, 38, 3.2]]} />
        <rect x="216" y="106" width="52" height="34" rx="5" fill="var(--bg)" stroke="var(--accent-line)" />
        <rect x="224" y="150" width="26" height="3.4" rx="1.7" fill="var(--line-strong)" />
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
        <Dots id="artifacts" />

        <Panel x={28} y={28} w={120} h={54} r={8} />
        <Panel x={164} y={28} w={120} h={54} r={8} />
        <Panel x={28} y={96} w={120} h={54} r={8} />
        <Bars
          items={[
            [42, 42, 52, 5],
            [42, 54, 76, 3.6],
            [178, 42, 68, 5],
            [178, 54, 44, 3.6],
            [42, 110, 58, 5],
            [42, 122, 80, 3.6],
          ]}
        />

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
    id: "generative-ui",
    to: "/settings?tab=preferences",
    title: "Answers that are interfaces",
    desc: "The agent renders live forms, charts and tables inside the reply.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A generated dashboard with tiles and a chart">
        <Dots id="generative-ui" />

        <Panel x={18} y={18} w={284} h={144} r={10} />
        <rect x="32" y="32" width="72" height="6" rx="3" fill="var(--muted)" />

        <g fill="var(--bg)" stroke="var(--line)">
          <rect x="32" y="50" width="74" height="34" rx="6" />
          <rect x="116" y="50" width="74" height="34" rx="6" />
          <rect x="200" y="50" width="74" height="34" rx="6" />
        </g>
        <Bars items={[[42, 60, 30, 4], [126, 60, 30, 4], [210, 60, 30, 4]]} fill="var(--accent)" />
        <Bars items={[[42, 70, 46, 3], [126, 70, 38, 3], [210, 70, 42, 3]]} />

        <line x1="32" y1="150" x2="288" y2="150" stroke="var(--line)" />
        <g className="hf-grow">
          <rect x="36" y="128" width="13" height="22" rx="3" fill="var(--line-strong)" />
          <rect x="58" y="116" width="13" height="34" rx="3" fill="var(--line-strong)" />
          <rect x="80" y="122" width="13" height="28" rx="3" fill="var(--line-strong)" />
          <rect x="102" y="104" width="13" height="46" rx="3" fill="var(--accent)" />
          <rect x="124" y="112" width="13" height="38" rx="3" fill="var(--line-strong)" />
          <rect x="146" y="96" width="13" height="54" rx="3" fill="var(--line-strong)" />
          <rect x="168" y="108" width="13" height="42" rx="3" fill="var(--line-strong)" />
          <rect x="190" y="88" width="13" height="62" rx="3" fill="var(--accent)" />
          <rect x="212" y="100" width="13" height="50" rx="3" fill="var(--line-strong)" />
          <rect x="234" y="120" width="13" height="30" rx="3" fill="var(--line-strong)" />
          <rect x="256" y="112" width="13" height="38" rx="3" fill="var(--line-strong)" />
        </g>
      </svg>
    ),
  },
  {
    id: "voice",
    to: "/settings?tab=voice",
    title: "Read answers aloud",
    desc: "Local speech with Piper: no key, and no audio leaves the machine.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A player with a waveform and speaker arcs">
        <Dots id="voice" />

        <circle cx="48" cy="90" r="22" fill="var(--accent-soft)" stroke="var(--accent-line)" />
        <path d="M43 79l16 11-16 11z" fill="var(--accent)" />

        <g fill="var(--line-strong)">
          <rect className="hf-bars" x="86" y="82" width="5" height="16" rx="2.5" />
          <rect className="hf-bars hf-delay-1" x="98" y="72" width="5" height="36" rx="2.5" />
          <rect className="hf-bars hf-delay-2" x="110" y="60" width="5" height="60" rx="2.5" />
          <rect className="hf-bars hf-delay-1" x="122" y="74" width="5" height="32" rx="2.5" />
          <rect className="hf-bars" x="134" y="66" width="5" height="48" rx="2.5" />
          <rect className="hf-bars hf-delay-2" x="146" y="78" width="5" height="24" rx="2.5" />
          <rect className="hf-bars hf-delay-1" x="158" y="62" width="5" height="56" rx="2.5" />
          <rect className="hf-bars" x="170" y="76" width="5" height="28" rx="2.5" />
          <rect className="hf-bars hf-delay-2" x="182" y="84" width="5" height="12" rx="2.5" />
        </g>

        <g fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round">
          <path className="hf-ping" d="M244 74a22 22 0 0 1 0 32" />
          <path className="hf-ping hf-delay-1" d="M258 62a38 38 0 0 1 0 56" />
        </g>
      </svg>
    ),
  },
  {
    id: "web-search",
    to: "/settings?tab=search",
    title: "Reach the live web",
    desc: "Search, page scraping and GitHub lookup, keyless or with a key.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A search box with results next to a scraped page">
        <Dots id="web-search" />

        <rect x="18" y="20" width="190" height="28" rx="14" fill="var(--bg)" stroke="var(--line-strong)" />
        <circle cx="38" cy="34" r="6" fill="none" stroke="var(--accent)" strokeWidth="2" />
        <line x1="42" y1="39" x2="47" y2="44" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
        <Bars items={[[54, 32, 92, 4]]} />

        <Panel x={18} y={58} w={190} h={26} r={8} />
        <Panel x={18} y={92} w={190} h={26} r={8} />
        <Panel x={18} y={126} w={190} h={26} r={8} />
        <Bars items={[[30, 65, 84, 4], [30, 74, 54, 3.2], [30, 99, 70, 4], [30, 108, 48, 3.2], [30, 133, 92, 4], [30, 142, 60, 3.2]]} />
        <rect className="hf-step hf-step-1" x="18" y="58" width="190" height="26" rx="8" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="1.4" />

        <Panel x={222} y={44} w={80} h={112} r={8} />
        <rect x="234" y="54" width="42" height="5" rx="2.5" fill="var(--accent)" />
        <Bars items={[[234, 68, 56, 3.6], [234, 78, 48, 3.6], [234, 88, 58, 3.6], [234, 98, 40, 3.6], [234, 108, 52, 3.6]]} />
        <rect className="hf-breathe" x="234" y="122" width="56" height="24" rx="4" fill="var(--accent-soft)" stroke="var(--accent-line)" />
      </svg>
    ),
  },
];

const CONNECT: Feature[] = [
  {
    id: "providers",
    to: "/settings?tab=models",
    title: "Choose any model",
    desc: "OpenAI-compatible providers, Ollama and LM Studio, with your own keys.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A provider list with one model selected">
        <Dots id="providers" />

        <Panel x={18} y={18} w={284} h={144} r={10} />
        <g fill="var(--bg)" stroke="var(--line)">
          <rect x="30" y="30" width="260" height="26" rx="8" />
          <rect x="30" y="62" width="260" height="26" rx="8" />
          <rect x="30" y="94" width="260" height="26" rx="8" />
          <rect x="30" y="126" width="260" height="26" rx="8" />
        </g>
        <Brand x={38} y={35} size={16} src={favicon("openai.com")} />
        <Brand x={38} y={67} size={16} src={favicon("anthropic.com")} />
        <Brand x={38} y={99} size={16} src={favicon("google.com")} />
        <Brand x={38} y={131} size={16} src={favicon("ollama.com")} />
        <Bars items={[[62, 40, 70, 5], [62, 72, 92, 5], [62, 104, 58, 5], [62, 136, 84, 5]]} />
        <g fill="var(--line-strong)">
          <circle cx="276" cy="43" r="3.4" />
          <circle cx="276" cy="75" r="3.4" opacity="0.45" />
          <circle cx="276" cy="107" r="3.4" opacity="0.45" />
          <circle cx="276" cy="139" r="3.4" opacity="0.45" />
        </g>
        <rect className="hf-step hf-step-1" x="30" y="30" width="260" height="26" rx="8" fill="none" stroke="var(--accent)" strokeWidth="1.6" />
        <rect className="hf-step hf-step-2" x="30" y="62" width="260" height="26" rx="8" fill="none" stroke="var(--accent)" strokeWidth="1.6" />
        <rect className="hf-step hf-step-3" x="30" y="94" width="260" height="26" rx="8" fill="none" stroke="var(--accent)" strokeWidth="1.6" />
        <circle cx="276" cy="75" r="3.4" fill="var(--ok)" />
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
        <Dots id="channels" />

        <Panel x={16} y={14} w={64} h={40} r={10} />
        <Panel x={88} y={14} w={64} h={40} r={10} />
        <Panel x={160} y={14} w={64} h={40} r={10} />
        <Panel x={232} y={14} w={64} h={40} r={10} />
        <Brand x={36} y={27} size={24} src={channelLogo("telegram")} />
        <Brand x={108} y={27} size={24} src={channelLogo("whatsapp")} />
        <Brand x={180} y={27} size={24} src={channelLogo("discord")} />
        <Brand x={252} y={27} size={24} src={channelLogo("slack")} />

        <g className="hf-bubble hf-bubble-1">
          <rect x="16" y="68" width="164" height="34" rx="11" fill="var(--surface-3)" stroke="var(--line-strong)" />
          <Bars items={[[32, 79, 100, 4.2], [32, 89, 64, 4.2]]} fill="var(--muted)" />
        </g>

        <g className="hf-bubble hf-bubble-2">
          <rect x="140" y="114" width="164" height="34" rx="11" fill="var(--accent-soft)" stroke="var(--accent-line)" />
          <Bars items={[[156, 125, 86, 4.2], [156, 135, 52, 4.2]]} fill="var(--accent)" />
          <path d="M286 126l3.4 3.8 6.2-7" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </g>

        <circle className="hf-ping" cx="300" cy="70" r="4" fill="var(--ok)" />
        <circle className="hf-ping hf-delay-1" cx="12" cy="116" r="4" fill="var(--accent)" />
      </svg>
    ),
  },
  {
    id: "connectors",
    to: "/connectors",
    title: "Plug in your tools",
    desc: "OAuth connectors for the apps you already use, backed by Composio.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="App tiles connected to the agent">
        <Dots id="connectors" />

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

        <Panel x={26} y={32} w={64} h={36} r={8} />
        <Panel x={230} y={32} w={64} h={36} r={8} />
        <Panel x={26} y={112} w={64} h={36} r={8} />
        <Panel x={230} y={112} w={64} h={36} r={8} />
        <Brand x={47} y={39} size={22} src={favicon("gmail.com")} />
        <Brand x={251} y={39} size={22} src={favicon("notion.so")} />
        <Brand x={47} y={119} size={22} src={favicon("github.com")} />
        <Brand x={251} y={119} size={22} src={favicon("slack.com")} />
        <circle className="hf-ping" cx="160" cy="90" r="30" fill="none" stroke="var(--accent-line)" strokeWidth="1.2" />
      </svg>
    ),
  },
  {
    id: "mcp",
    to: "/mcp",
    title: "Add MCP servers",
    desc: "Local or remote Model Context Protocol servers and their tools.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="An MCP server exposing three tools">
        <Dots id="mcp" />

        <Panel x={24} y={52} w={86} h={76} r={10} />
        <McpMark x={42} y={62} size={36} />
        <Bars items={[[38, 106, 58, 4]]} />

        <Panel x={176} y={42} w={116} h={28} r={8} />
        <Panel x={176} y={80} w={116} h={28} r={8} />
        <Panel x={176} y={118} w={116} h={28} r={8} />
        <Bars items={[[200, 54, 60, 4], [200, 92, 44, 4], [200, 130, 72, 4]]} />
        <g fill="var(--accent)">
          <circle cx="190" cy="56" r="3.2" />
          <circle cx="190" cy="94" r="3.2" opacity="0.75" />
          <circle cx="190" cy="132" r="3.2" opacity="0.55" />
        </g>

        <path className="hf-wire" d="M110 66C142 66 148 56 174 56" />
        <path className="hf-wire" d="M110 90h64" />
        <path className="hf-wire" d="M110 114C142 114 148 132 174 132" />
        <path className="hf-flow" pathLength="100" d="M110 66C142 66 148 56 174 56" />
        <path className="hf-flow hf-delay-1" pathLength="100" d="M110 90h64" />
        <path className="hf-flow hf-delay-2" pathLength="100" d="M110 114C142 114 148 132 174 132" />
      </svg>
    ),
  },
  {
    id: "acp-agents",
    to: "/settings?tab=acp-agents",
    title: "Call Claude Code and Codex",
    desc: "Any ACP agent on your machine, as a tool the agent can call.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="Mythopus calling two external coding agents">
        <Dots id="acp-agents" />

        <Panel x={24} y={64} w={62} h={52} r={12} />
        <g transform="translate(39 74)" style={{ color: "var(--accent)" }}>
          <Logo size={32} />
        </g>

        <path className="hf-wire" d="M88 90C122 90 138 64 192 64" />
        <path className="hf-wire" d="M88 90C122 90 138 116 192 116" />
        <path className="hf-flow" pathLength="100" d="M88 90C122 90 138 64 192 64" />
        <path className="hf-flow hf-delay-2" pathLength="100" d="M88 90C122 90 138 116 192 116" />

        <Panel x={194} y={42} w={102} h={44} r={10} />
        <Panel x={194} y={94} w={102} h={44} r={10} />
        <Brand x={206} y={54} size={20} src={favicon("claude.ai")} />
        <Brand x={206} y={106} size={20} src={favicon("openai.com")} />
        <Bars items={[[234, 56, 44, 4], [234, 66, 26, 3.2], [234, 108, 44, 4], [234, 118, 28, 3.2]]} />
        <g fill="var(--accent)">
          <circle cx={286} cy={58} r={3} />
          <circle cx={286} cy={110} r={3} opacity="0.7" />
        </g>
      </svg>
    ),
  },
  {
    id: "editor",
    to: "/settings?tab=acp",
    title: "Use it inside your editor",
    desc: "Zed and any ACP client run this same agent over stdio.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="The agent running in an editor beside a chat panel">
        <Dots id="editor" />

        <Window x={16} y={20} w={186} h={140} r={10} />
        <Bars
          items={[
            [34, 50, 88],
            [34, 62, 122, 3.6],
            [48, 74, 60],
            [48, 86, 92],
            [34, 98, 108],
            [48, 110, 66],
            [34, 122, 96],
          ]}
        />
        <g fill="var(--accent)">
          <rect x="34" y="62" width="20" height="3.6" rx="1.8" />
          <rect x="34" y="122" width="16" height="3.6" rx="1.8" opacity="0.6" />
        </g>
        <line className="hf-caret" x1="134" y1="118" x2="134" y2="130" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
        <Brand x={174} y={42} size={18} src={favicon("zed.dev")} />
        <Brand x={174} y={138} size={18} src={favicon("jetbrains.com")} />

        <Panel x={212} y={20} w={92} h={140} r={10} />
        <rect x="222" y="32" width="72" height="22" rx="8" fill="var(--accent-soft)" stroke="var(--accent-line)" />
        <rect x="234" y="60" width="60" height="18" rx="7" fill="var(--bg)" stroke="var(--line-strong)" />
        <rect className="hf-bubble" x="222" y="112" width="72" height="24" rx="8" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <rect className="hf-bubble hf-delay-1" x="240" y="142" width="54" height="10" rx="5" fill="var(--surface-3)" stroke="var(--line-strong)" />
      </svg>
    ),
  },
];

const RUN: Feature[] = [
  {
    id: "context",
    to: "/settings?tab=context",
    title: "Never overflow the context",
    desc: "Compaction and sliding keep long runs inside the model window.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="An old transcript folded into a summary next to a usage gauge">
        <Dots id="context" />

        <g fill="var(--bg)" stroke="var(--line)">
          <rect x="20" y="20" width="140" height="14" rx="5" />
          <rect x="20" y="40" width="140" height="14" rx="5" />
          <rect x="20" y="60" width="140" height="14" rx="5" />
          <rect x="20" y="80" width="140" height="14" rx="5" />
          <rect x="20" y="100" width="140" height="14" rx="5" />
        </g>
        <Bars items={[[32, 25, 92, 4], [32, 45, 108, 4], [32, 65, 76, 4], [32, 85, 96, 4], [32, 105, 64, 4]]} />
        <path className="hf-arrow" d="M90 120v12" fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M86 128l4 4 4-4" fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />

        <rect x="20" y="138" width="140" height="22" rx="8" fill="var(--accent-soft)" stroke="var(--accent-line)" />
        <Bars items={[[32, 146, 84, 4], [32, 154, 52, 3]]} fill="var(--accent)" />

        <circle cx="252" cy="90" r="36" fill="none" stroke="var(--line)" strokeWidth="6" />
        <circle
          className="hf-arc"
          cx="252"
          cy="90"
          r="36"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray="150 226"
          transform="rotate(-90 252 90)"
        />
        <circle cx="252" cy="90" r="3.4" fill="var(--line-strong)" />
      </svg>
    ),
  },
  {
    id: "failover",
    to: "/settings?tab=failover",
    title: "Survive a dead provider",
    desc: "Retries on a schedule, then a fallback chain quietly takes over.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A failed provider with the next one taking over">
        <Dots id="failover" />

        <Panel x={18} y={66} w={80} h={48} r={10} />
        <Panel x={120} y={66} w={80} h={48} r={10} />
        <Panel x={222} y={66} w={80} h={48} r={10} />
        <g fill="var(--surface-3)" stroke="var(--line-strong)">
          <circle cx="36" cy="84" r="6" />
          <circle cx="138" cy="84" r="6" />
          <circle cx="240" cy="84" r="6" />
        </g>
        <Bars items={[[50, 80, 34, 4], [50, 94, 44, 3.2], [152, 80, 34, 4], [152, 94, 30, 3.2], [254, 80, 34, 4], [254, 94, 38, 3.2]]} />

        <g stroke="var(--danger)" strokeWidth="2.4" strokeLinecap="round">
          <line x1="152" y1="92" x2="168" y2="108" />
          <line x1="168" y1="92" x2="152" y2="108" />
        </g>

        <path d="M100 90h14" stroke="var(--line-strong)" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M110 86l5 4-5 4" fill="none" stroke="var(--line-strong)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M202 90h14" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M212 86l5 4-5 4" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />

        <rect className="hf-step hf-step-1" x="18" y="66" width="80" height="48" rx="10" fill="none" stroke="var(--line-strong)" strokeWidth="1.6" />
        <rect className="hf-step hf-step-2" x="120" y="66" width="80" height="48" rx="10" fill="var(--danger-soft)" stroke="var(--danger)" strokeWidth="1.6" />
        <rect className="hf-step hf-step-3" x="222" y="66" width="80" height="48" rx="10" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="1.8" />
      </svg>
    ),
  },
  {
    id: "storage",
    to: "/settings?tab=storage",
    title: "Own the data",
    desc: "Storage overview, cleanup, full backups and a complete wipe.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="Stored data being packed into a backup archive">
        <Dots id="storage" />

        <Panel x={24} y={54} w={122} h={20} r={7} />
        <Panel x={24} y={80} w={122} h={20} r={7} />
        <Panel x={24} y={106} w={122} h={20} r={7} />
        <g fill="var(--accent)">
          <circle cx="36" cy="64" r="2.8" />
          <circle cx="36" cy="90" r="2.8" opacity="0.75" />
          <circle cx="36" cy="116" r="2.8" opacity="0.5" />
        </g>
        <Bars items={[[48, 62, 62, 4], [48, 88, 74, 4], [48, 114, 50, 4]]} />
        <Bars items={[[116, 62, 20, 4], [128, 88, 8, 4], [104, 114, 32, 4]]} fill="var(--line)" />

        <rect x="196" y="44" width="90" height="84" rx="10" fill="var(--bg)" stroke="var(--line-strong)" />
        <line x1="196" y1="66" x2="286" y2="66" stroke="var(--line)" />
        <rect x="228" y="53" width="26" height="5" rx="2.5" fill="var(--line-strong)" />
        <g className="hf-arrow">
          <path d="M241 80v28" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M235 102l6 6 6-6" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </svg>
    ),
  },
  {
    id: "data",
    to: "/settings?tab=data",
    title: "Move chats in and out",
    desc: "Export a whole conversation as JSON, import it back, or fork it.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A chat exported as a file and imported into a new one">
        <Dots id="data" />

        <Panel x={34} y={46} w={94} h={108} r={9} />
        <Panel x={192} y={46} w={94} h={108} r={9} />
        <Bars
          items={[
            [48, 62, 52, 5],
            [48, 80, 66, 3.6],
            [48, 92, 48, 3.6],
            [48, 104, 60, 3.6],
            [206, 62, 52, 5],
            [206, 80, 66, 3.6],
            [206, 92, 48, 3.6],
            [206, 104, 60, 3.6],
          ]}
        />
        <rect x="48" y="126" width="30" height="12" rx="4" fill="var(--accent)" opacity="0.7" />
        <rect x="206" y="126" width="30" height="12" rx="4" fill="var(--line)" />

        <g className="hf-arrow-up">
          <path d="M81 34V14" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M75 20l6-6 6 6" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <g className="hf-arrow-down">
          <path d="M239 14v20" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M233 28l6 6 6-6" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </svg>
    ),
  },
  {
    id: "archive",
    to: "/archive",
    title: "File the finished work",
    desc: "Archive, pin, search, rename and fork any chat from one list.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A chat row being filed into the archive">
        <Dots id="archive" />

        <g fill="var(--bg)" stroke="var(--line)">
          <rect x="20" y="24" width="152" height="22" rx="6" />
          <rect x="20" y="54" width="152" height="22" rx="6" />
          <rect x="20" y="84" width="152" height="22" rx="6" />
          <rect x="20" y="144" width="152" height="22" rx="6" />
        </g>
        <Bars items={[[34, 31, 84, 4], [34, 61, 108, 4], [34, 91, 62, 4], [34, 151, 74, 4]]} />

        <rect x="206" y="50" width="92" height="88" rx="10" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <line x1="206" y1="72" x2="298" y2="72" stroke="var(--line-strong)" />
        <rect x="238" y="60" width="28" height="5" rx="2.5" fill="var(--line-strong)" />
        <rect x="220" y="86" width="64" height="5" rx="2.5" fill="var(--line-strong)" opacity="0.7" />
        <rect x="220" y="100" width="48" height="5" rx="2.5" fill="var(--line-strong)" opacity="0.5" />

        <g className="hf-file">
          <rect x="20" y="114" width="152" height="22" rx="6" fill="var(--accent-soft)" stroke="var(--accent-line)" />
          <rect x="34" y="121" width="96" height="4" rx="2" fill="var(--accent)" />
        </g>
      </svg>
    ),
  },
  {
    id: "daemon",
    href: REPO_URL,
    title: "Run it as a daemon",
    desc: "A supervisor with a boot service keeps the agent alive 24/7.",
    art: (
      <svg viewBox="0 0 320 180" role="img" aria-label="A supervised server kept running in a loop">
        <Dots id="daemon" />

        <circle
          className="hf-spin-slow"
          cx="160"
          cy="90"
          r="58"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="34 24"
          opacity="0.75"
        />
        <Panel x={112} y={52} w={96} h={76} r={10} />
        <g fill="var(--bg)" stroke="var(--line)">
          <rect x="124" y="64" width="72" height="14" rx="4" />
          <rect x="124" y="83" width="72" height="14" rx="4" />
          <rect x="124" y="102" width="72" height="14" rx="4" />
        </g>
        <g fill="var(--accent)">
          <rect x="132" y="69" width="26" height="4" rx="2" />
          <rect x="132" y="88" width="34" height="4" rx="2" opacity="0.75" />
          <rect x="132" y="107" width="22" height="4" rx="2" opacity="0.55" />
        </g>
        <circle cx="188" cy="71" r="2.6" fill="var(--ok)" />
        <circle cx="188" cy="90" r="2.6" fill="var(--ok)" opacity="0.7" />
        <circle cx="188" cy="109" r="2.6" fill="var(--line-strong)" />
      </svg>
    ),
  },
];

const GROUPS: Group[] = [
  { id: "agents", label: "Agents", items: AGENTS },
  { id: "work", label: "Work", items: WORK },
  { id: "create", label: "Create", items: CREATE },
  { id: "connect", label: "Connect", items: CONNECT },
  { id: "run", label: "Run it", items: RUN },
];

/**
 * Every capability of the app, grouped, two or three cards per line depending on the width the
 * Home column actually gets.
 */
export function HomeFeatures() {
  const navigate = useNavigate();

  const open = (feature: Feature) => {
    if (feature.href) window.open(feature.href, "_blank", "noopener,noreferrer");
    else if (feature.to) navigate(feature.to);
  };

  return (
    <section className="home-features" aria-label="What Mythopus can do">
      <header className="home-features-top">
        <span className="home-features-mark" aria-hidden="true">
          <Logo size={13} />
        </span>
        <h2 className="home-features-title">Explore Mythopus</h2>
        <span className="home-features-rule" aria-hidden="true" />
      </header>

      {GROUPS.map((group) => (
        <section key={group.id} className="home-feature-group" aria-label={group.label}>
          <h3 className="home-feature-group-title">{group.label}</h3>
          <div className="home-features-grid">
            {group.items.map((feature) => {
              const body = (
                <>
                  <span className="feature-art">{feature.art}</span>
                  <span className="feature-body">
                    <span className="feature-head">
                      <span className="feature-title">{feature.title}</span>
                      <ArrowUpRight className="feature-arrow" size={15} aria-hidden="true" />
                    </span>
                    <span className="feature-desc">{feature.desc}</span>
                  </span>
                </>
              );

              return feature.href ? (
                <a
                  key={feature.id}
                  className="feature-card"
                  href={feature.href}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {body}
                </a>
              ) : (
                <button key={feature.id} type="button" className="feature-card" onClick={() => open(feature)}>
                  {body}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </section>
  );
}
