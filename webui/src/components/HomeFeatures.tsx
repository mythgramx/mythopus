import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { REPO_URL } from "../lib/links";
import { Logo } from "./Logo";

/**
 * Home gallery: one static plate per capability, all drawn in the same language.
 *
 * Every plate is a 320x180 frame on the card's own background, built from a hairline stage
 * (`--surface-3` fills, `--line` outlines, `--line-strong` content bars) with a single `--accent`
 * focal element. Nothing moves: no keyframes, no transitions, no filters, no gradients, no pattern
 * fills, and roughly a dozen nodes per plate, so the gallery stays cheap on a long Home page.
 * Colours are theme tokens only, so the set reads correctly on all 80 palettes.
 */

type BarItem = [number, number, number, number?];

function Plate({ label, children }: { label: string; children: ReactNode }) {
  return (
    <svg className="hf-plate" viewBox="0 0 320 180" role="img" aria-label={label}>
      {children}
      <path className="hf-tick" d="M12 22v-8h8M308 158v8h-8" />
    </svg>
  );
}

interface FrameProps {
  x: number;
  y: number;
  w: number;
  h: number;
  r?: number;
  accent?: boolean;
  sunken?: boolean;
}

function Frame({ x, y, w, h, r = 9, accent = false, sunken = false }: FrameProps) {
  return (
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      rx={r}
      fill={sunken ? "var(--surface)" : "var(--surface-3)"}
      stroke={accent ? "var(--accent-line)" : "var(--line-strong)"}
      strokeWidth={accent ? 1.4 : 1}
    />
  );
}

function Bars({ items, fill = "var(--line-strong)" }: { items: BarItem[]; fill?: string }) {
  return (
    <g fill={fill}>
      {items.map(([x, y, w, h = 4], index) => (
        <rect key={index} x={x} y={y} width={w} height={h} rx={Math.min(h / 2, 3)} />
      ))}
    </g>
  );
}

function Dots({ items, fill = "var(--line-strong)" }: { items: [number, number, number?, number?][]; fill?: string }) {
  return (
    <g fill={fill}>
      {items.map(([cx, cy, r = 2.8, opacity = 1], index) => (
        <circle key={index} cx={cx} cy={cy} r={r} opacity={opacity} />
      ))}
    </g>
  );
}

function Person({ cx, cy, r, ring = "var(--line)", ink = "var(--muted)" }: { cx: number; cy: number; r: number; ring?: string; ink?: string }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="var(--surface-3)" stroke={ring} />
      <circle cx={cx} cy={cy - r * 0.24} r={r * 0.22} fill={ink} />
      <path
        d={`M${cx - r * 0.44} ${cy + r * 0.42}a${r * 0.44} ${r * 0.44} 0 0 1 ${r * 0.88} 0`}
        fill="none"
        stroke={ink}
        strokeWidth={r * 0.14}
        strokeLinecap="round"
      />
    </g>
  );
}

const favicon = (domain: string) => `https://www.google.com/s2/favicons?sz=128&domain=${domain}`;

/** Brand marks come from the same sources the app uses: the server-side channel logo cache for chat
 *  platforms, the favicon service for providers, apps and agents. */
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
    <g transform={`translate(${x} ${y}) scale(${size / 180})`} fill="none" stroke={color} strokeWidth="15" strokeLinecap="round">
      <path d="M23.6 85.3L86.2 22.7c8.6-8.7 22.7-8.7 31.3 0s8.6 22.6 0 31.3L70.2 101.2" />
      <path d="M70.9 100.6l46.6-46.6c8.7-8.7 22.7-8.7 31.3 0s8.6 22.6 0 31.3l-56.6 56.6c-2.9 2.9-2.9 7.6 0 10.4l11.6 11.6" />
      <path d="M101.9 38.3L55.6 84.6c-8.7 8.6-8.7 22.7 0 31.3s22.6 8.6 31.3 0l46.3-46.3" />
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
      <Plate label="A leader agent handing work to two members">
        <path className="hf-wire" d="M160 90C160 110 118 106 96 121" />
        <path className="hf-wire" d="M160 90C160 110 202 106 224 121" />
        <Dots items={[[118, 108, 3.2], [202, 108, 3.2, 0.5]]} fill="var(--accent)" />
        <circle cx="160" cy="62" r="27" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <circle cx="160" cy="55" r="5.5" fill="var(--accent)" />
        <path d="M147 73a13 13 0 0 1 26 0" fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
        <Person cx={96} cy={140} r={19} />
        <Person cx={224} cy={140} r={19} />
      </Plate>
    ),
  },
  {
    id: "sub-agents",
    to: "/sub-agents",
    title: "Fan out to sub-agents",
    desc: "Isolated runs in parallel, each with its own prompt and tool list.",
    art: (
      <Plate label="One agent fanning work out to three sub-agents">
        <path className="hf-wire" d="M88 90C128 90 134 48 176 48" />
        <path className="hf-wire" d="M88 90h88" />
        <path className="hf-wire" d="M88 90C128 90 134 132 176 132" />
        <rect x="50" y="66" width="38" height="48" rx="10" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <Dots items={[[62, 82, 2.6], [76, 82, 2.6, 0.5], [62, 98, 2.6, 0.5], [76, 98, 2.6]]} fill="var(--accent)" />
        <rect x="176" y="34" width="126" height="28" rx="8" fill="var(--surface-3)" stroke="var(--line)" />
        <rect x="176" y="76" width="126" height="28" rx="8" fill="var(--surface-3)" stroke="var(--line)" />
        <rect x="176" y="118" width="126" height="28" rx="8" fill="var(--surface-3)" stroke="var(--line)" />
        <Bars items={[[190, 46, 62], [190, 88, 78], [190, 130, 48]]} />
        <Dots items={[[288, 48, 3.2], [288, 90, 3.2], [288, 132, 3.2, 0.4]]} fill="var(--accent)" />
      </Plate>
    ),
  },
  {
    id: "custom-agents",
    to: "/custom-agents",
    title: "Tune your own agents",
    desc: "Your own persona, tool list and sampling, saved as a reusable agent.",
    art: (
      <Plate label="An agent persona beside three adjustable settings">
        <circle cx="78" cy="90" r="36" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <circle cx="78" cy="79" r="9.5" fill="var(--accent)" />
        <path d="M58 110a20 20 0 0 1 40 0" fill="none" stroke="var(--accent)" strokeWidth="3.4" strokeLinecap="round" />
        <g stroke="var(--line-strong)" strokeWidth="3" strokeLinecap="round" opacity="0.55">
          <path d="M136 56h162" />
          <path d="M136 90h162" />
          <path d="M136 124h162" />
        </g>
        <g stroke="var(--accent)" strokeWidth="3" strokeLinecap="round">
          <path d="M136 56h44" />
          <path d="M136 124h26" />
        </g>
        <circle cx="180" cy="56" r="7" fill="var(--accent)" />
        <circle cx="230" cy="90" r="7" fill="var(--fg)" />
        <circle cx="162" cy="124" r="7" fill="var(--accent)" opacity="0.5" />
      </Plate>
    ),
  },
  {
    id: "modes",
    to: "/settings?tab=modes",
    title: "Pick a mode, or write one",
    desc: "Eleven built-in modes plus Plan first, Ask and Swarm task modes.",
    art: (
      <Plate label="Task mode pills above a grid of saved modes">
        <Frame x={18} y={20} w={88} h={22} r={11} />
        <Frame x={116} y={20} w={88} h={22} r={11} accent />
        <Frame x={214} y={20} w={88} h={22} r={11} />
        <Bars items={[[32, 29, 44, 4], [130, 29, 40, 4], [228, 29, 46, 4]]} />
        <Frame x={18} y={54} w={88} h={52} />
        <Frame x={116} y={54} w={88} h={52} />
        <Frame x={214} y={54} w={88} h={52} />
        <Frame x={18} y={116} w={88} h={52} />
        <Frame x={116} y={116} w={88} h={52} />
        <Frame x={214} y={116} w={88} h={52} />
        <circle cx="62" cy="74" r="7" fill="var(--accent)" />
        <rect x="153" y="67" width="14" height="14" rx="3.6" fill="var(--muted)" />
        <path d="M255 81l8-14 8 14z" fill="var(--muted)" />
        <path d="M52 134l5-6 5 6z" fill="var(--muted)" />
        <path d="M148 136l10-9 10 9z" fill="none" stroke="var(--muted)" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M247 132h16M247 138h10" stroke="var(--muted)" strokeWidth="2.6" strokeLinecap="round" />
        <Bars items={[[32, 88, 40, 3.4], [130, 88, 34, 3.4], [228, 88, 44, 3.4]]} fill="var(--line)" />
        <Bars items={[[32, 150, 40, 3.4], [130, 150, 34, 3.4], [228, 150, 44, 3.4]]} fill="var(--line)" />
      </Plate>
    ),
  },
  {
    id: "side-by-side",
    to: "/side-by-side",
    title: "Two chats side by side",
    desc: "Run one prompt against two models and compare the answers.",
    art: (
      <Plate label="One prompt answered in two panes">
        <Frame x={16} y={22} w={140} h={136} />
        <Frame x={164} y={22} w={140} h={136} />
        <Frame x={28} y={36} w={92} h={20} r={7} sunken />
        <Frame x={176} y={36} w={92} h={20} r={7} sunken />
        <Frame x={28} y={70} w={112} h={24} r={8} />
        <Frame x={176} y={70} w={112} h={24} r={8} accent />
        <Bars items={[[38, 79, 72, 4], [186, 79, 78, 4]]} fill="var(--accent)" />
        <Bars items={[[38, 45, 58, 4], [186, 45, 58, 4]]} />
        <Frame x={28} y={104} w={116} h={18} r={7} sunken />
        <Frame x={176} y={104} w={104} h={18} r={7} sunken />
        <Bars items={[[38, 110, 92, 3.4], [186, 110, 78, 3.4]]} fill="var(--line)" />
        <Bars items={[[38, 132, 64, 3.4], [186, 132, 60, 3.4]]} fill="var(--line)" />
        <Bars items={[[38, 142, 96, 3.4], [186, 142, 82, 3.4]]} fill="var(--line)" />
      </Plate>
    ),
  },
  {
    id: "profiles",
    to: "/profile",
    title: "Keep profiles apart",
    desc: "Separate databases, keys, memory and drafts for each line of work.",
    art: (
      <Plate label="Four profile tiles, one of them active">
        <Frame x={22} y={34} w={62} h={62} r={14} />
        <Frame x={96} y={34} w={62} h={62} r={14} accent />
        <Frame x={170} y={34} w={62} h={62} r={14} />
        <Frame x={244} y={34} w={62} h={62} r={14} />
        <Bars
          items={[
            [34, 48, 8, 8],
            [46, 48, 8, 8],
            [34, 60, 8, 8],
            [58, 60, 8, 8],
            [108, 48, 8, 8],
            [120, 48, 8, 8],
            [120, 60, 8, 8],
            [132, 72, 8, 8],
            [182, 48, 8, 8],
            [206, 48, 8, 8],
            [182, 72, 8, 8],
            [256, 60, 8, 8],
            [268, 48, 8, 8],
            [280, 72, 8, 8],
          ]}
          fill="var(--fg)"
        />
        <Bars items={[[30, 110, 56, 5], [104, 110, 56, 5], [178, 110, 56, 5], [252, 110, 56, 5]]} />
        <Bars items={[[30, 122, 38, 3.4], [104, 122, 44, 3.4], [178, 122, 34, 3.4], [252, 122, 40, 3.4]]} fill="var(--line)" />
      </Plate>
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
      <Plate label="A board with one card in flight between columns">
        <Frame x={18} y={18} w={88} h={144} />
        <Frame x={116} y={18} w={88} h={144} />
        <Frame x={214} y={18} w={88} h={144} />
        <Bars items={[[30, 30, 30, 3.4], [128, 30, 30, 3.4], [226, 30, 30, 3.4]]} fill="var(--muted)" />
        <Frame x={30} y={48} w={64} h={16} r={4} sunken />
        <Frame x={30} y={96} w={64} h={16} r={4} sunken />
        <Frame x={128} y={48} w={64} h={16} r={4} sunken />
        <Frame x={226} y={96} w={64} h={16} r={4} sunken />
        <Frame x={128} y={96} w={64} h={26} r={5} accent />
        <Bars items={[[138, 103, 34, 4], [138, 111, 20, 3]]} fill="var(--accent)" />
        <Frame x={226} y={48} w={64} h={16} r={4} sunken />
        <Bars
          items={[
            [38, 53, 38, 3.4],
            [38, 101, 26, 3.4],
            [136, 53, 34, 3.4],
            [234, 53, 30, 3.4],
          ]}
        />
        <path d="M280 52l2.6 3 4.4-5" fill="none" stroke="var(--ok)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </Plate>
    ),
  },
  {
    id: "automations",
    to: "/automations",
    title: "Put it on a schedule",
    desc: "Cron, intervals and signed webhooks that start a real chat.",
    art: (
      <Plate label="A schedule dial beside three upcoming runs">
        <circle cx="72" cy="90" r="48" fill="var(--surface-3)" stroke="var(--line)" />
        <path d="M72 46v8M116 90h-8M72 134v-8M28 90h8" stroke="var(--line-strong)" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M72 90V58" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
        <path d="M72 90l22 14" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" opacity="0.55" />
        <circle cx="72" cy="90" r="4.6" fill="var(--accent)" />
        <Frame x={150} y={38} w={152} h={28} />
        <Frame x={150} y={76} w={152} h={28} />
        <Frame x={150} y={114} w={152} h={28} />
        <Bars items={[[176, 50, 62], [176, 88, 88], [176, 126, 48]]} />
        <Dots items={[[162, 52, 3.4], [162, 90, 3.4], [162, 128, 3.4, 0.45]]} fill="var(--accent)" />
        <Dots items={[[162, 52, 3.4]]} fill="var(--ok)" />
      </Plate>
    ),
  },
  {
    id: "memory",
    to: "/memory",
    title: "Give it a memory",
    desc: "Memory files a background agent keeps current between chats.",
    art: (
      <Plate label="Saved notes being searched">
        <Frame x={18} y={30} w={168} h={36} />
        <Frame x={18} y={74} w={168} h={36} />
        <Frame x={18} y={118} w={168} h={36} />
        <Bars items={[[50, 42, 96], [50, 52, 62, 3], [50, 86, 112], [50, 96, 54, 3], [50, 130, 84], [50, 140, 70, 3]]} />
        <Dots items={[[34, 48, 3.2], [34, 92, 3.2, 0.65], [34, 136, 3.2, 0.4]]} fill="var(--accent)" />
        <circle cx="238" cy="84" r="30" fill="var(--bg)" fillOpacity="0.65" stroke="var(--line-strong)" strokeWidth="2" />
        <path d="M260 106l22 22" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round" />
        <circle cx="238" cy="84" r="4.4" fill="var(--accent)" />
        <Bars items={[[224, 74, 30, 3.4], [224, 86, 22, 3.4]]} fill="var(--line-strong)" />
      </Plate>
    ),
  },
  {
    id: "knowledge",
    to: "/knowledge",
    title: "Keep the source material",
    desc: "A knowledge base of docs, pages and notes it can search first.",
    art: (
      <Plate label="An open reference book">
        <path d="M160 140V46c-28 10-60 12-88 9v76c28 3 60 5 88 9z" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <path d="M160 140V46c28 10 60 12 88 9v76c-28 3-60 5-88 9z" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <path d="M160 46v94" stroke="var(--line)" />
        <Bars
          items={[
            [88, 70, 52, 4],
            [88, 82, 60, 3.2],
            [88, 94, 46, 3.2],
            [88, 106, 54, 3.2],
            [172, 70, 60, 4],
            [172, 82, 48, 3.2],
            [172, 94, 62, 3.2],
            [172, 106, 40, 3.2],
          ]}
        />
        <path d="M222 52h16v27l-8-7-8 7z" fill="var(--accent)" />
      </Plate>
    ),
  },
  {
    id: "skills",
    to: "/skills",
    title: "Teach it your skills",
    desc: "Skill folders the agent reads on demand, written in plain Markdown.",
    art: (
      <Plate label="A stack of skill pages, the top one open">
        <Frame x={62} y={26} w={176} h={104} r={11} />
        <Frame x={82} y={40} w={176} h={104} r={11} />
        <Frame x={102} y={54} w={176} h={104} r={11} accent />
        <Bars items={[[118, 72, 62, 6], [118, 90, 128], [118, 102, 108, 3.2], [118, 114, 84, 3.2]]} />
        <Bars items={[[118, 136, 40, 4]]} fill="var(--accent)" />
        <Dots items={[[254, 72, 3.6]]} fill="var(--accent)" />
        <Dots items={[[46, 140, 3.2, 0.6], [36, 130, 2.4, 0.4], [56, 130, 2.4, 0.4]]} fill="var(--line-strong)" />
      </Plate>
    ),
  },
  {
    id: "attachments",
    to: "/settings?tab=instructions",
    title: "Attach context per message",
    desc: "Type / for skills, memory and docs, @ for any file in the workspace.",
    art: (
      <Plate label="A prompt carrying attached context chips and the palette below it">
        <Frame x={16} y={20} w={288} h={56} r={12} sunken />
        <Frame x={28} y={32} w={64} h={24} r={12} accent />
        <Frame x={100} y={32} w={58} h={24} r={12} accent />
        <Frame x={166} y={32} w={64} h={24} r={12} accent />
        <Bars items={[[40, 42, 40, 4], [112, 42, 34, 4], [178, 42, 40, 4]]} fill="var(--accent)" />
        <path d="M248 36v12" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" />
        <Frame x={16} y={90} w={186} h={76} r={10} />
        <Frame x={26} y={102} w={166} h={18} r={6} accent />
        <Frame x={26} y={126} w={166} h={18} r={6} sunken />
        <Frame x={26} y={150} w={166} h={18} r={6} sunken />
        <Dots items={[[38, 111, 2.6], [38, 135, 2.6, 0.7], [38, 159, 2.6, 0.7]]} fill="var(--line-strong)" />
        <Bars items={[[50, 109, 112, 3.4], [50, 133, 86, 3.4], [50, 157, 98, 3.4]]} />
        <Bars items={[[50, 109, 112, 3.4]]} fill="var(--accent)" />
        <Frame x={216} y={110} w={88} h={40} r={10} />
        <path d="M232 120h10l6 6v10h-16z" fill="none" stroke="var(--muted)" strokeWidth="1.8" strokeLinejoin="round" />
        <Bars items={[[254, 122, 38, 4], [254, 132, 24, 3]]} />
      </Plate>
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
      <Plate label="A deck of three slides">
        <Frame x={14} y={44} w={92} h={56} r={6} />
        <Frame x={114} y={44} w={92} h={56} r={6} accent />
        <Frame x={214} y={44} w={92} h={56} r={6} />
        <Bars
          items={[
            [26, 56, 44, 5],
            [26, 70, 66, 3.2],
            [26, 80, 52, 3.2],
            [126, 56, 50, 5],
            [126, 70, 62, 3.2],
            [126, 80, 40, 3.2],
            [226, 56, 40, 5],
            [226, 70, 60, 3.2],
            [226, 80, 48, 3.2],
          ]}
        />
        <Bars items={[[126, 90, 34, 3.2]]} fill="var(--accent)" />
        <Dots items={[[142, 128, 3.2], [160, 128, 3.2], [178, 128, 3.2, 0.4]]} fill="var(--accent)" />
      </Plate>
    ),
  },
  {
    id: "design",
    to: "/designs",
    title: "Design in the open",
    desc: "Whole page designs previewed at desktop, tablet and phone widths.",
    art: (
      <Plate label="One design on a desktop frame and a phone frame">
        <Frame x={16} y={24} w={186} h={116} r={10} />
        <path d="M16 42h186" stroke="var(--line)" />
        <Dots items={[[29, 33, 2.2], [37, 33, 2.2]]} fill="var(--line-strong)" />
        <Frame x={30} y={54} w={76} h={72} r={5} sunken />
        <Frame x={116} y={54} w={72} h={72} r={5} sunken />
        <Frame x={124} y={88} w={56} h={32} r={4} accent />
        <Bars items={[[40, 64, 46, 5], [40, 78, 58, 3], [40, 88, 40, 3], [40, 98, 52, 3], [126, 64, 30, 4]]} />
        <Frame x={214} y={40} w={90} h={116} r={13} />
        <Frame x={226} y={54} w={66} h={12} r={6} sunken />
        <Frame x={226} y={74} w={66} h={34} r={5} accent />
        <Bars items={[[226, 118, 54, 3.2], [226, 128, 38, 3.2], [226, 142, 44, 3.2]]} />
        <Bars items={[[248, 154, 22, 3]]} fill="var(--line-strong)" />
      </Plate>
    ),
  },
  {
    id: "artifacts",
    to: "/artifacts",
    title: "Keep every artifact",
    desc: "Files saved from a chat and previewed without leaving the app.",
    art: (
      <Plate label="A grid of saved files with the newest one highlighted">
        <Frame x={22} y={24} w={130} h={58} />
        <Frame x={166} y={24} w={130} h={58} />
        <Frame x={22} y={96} w={130} h={58} />
        <Frame x={166} y={96} w={130} h={58} accent />
        <Bars
          items={[
            [36, 40, 56, 5],
            [36, 52, 80, 3.2],
            [180, 40, 68, 5],
            [180, 52, 48, 3.2],
            [36, 112, 60, 5],
            [36, 124, 74, 3.2],
          ]}
        />
        <Bars items={[[182, 114, 62, 5], [182, 126, 40, 3.2]]} fill="var(--accent)" />
        <path d="M262 120v20m0 0l-7-7m7 7l7-7" fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </Plate>
    ),
  },
  {
    id: "generative-ui",
    to: "/settings?tab=preferences",
    title: "Answers that are interfaces",
    desc: "The agent renders live forms, charts and tables inside the reply.",
    art: (
      <Plate label="A generated dashboard with three values and a bar chart">
        <Frame x={16} y={18} w={288} h={146} r={10} />
        <Bars items={[[32, 32, 62, 5]]} fill="var(--muted)" />
        <Frame x={32} y={50} w={80} h={38} r={6} sunken />
        <Frame x={120} y={50} w={80} h={38} r={6} sunken />
        <Frame x={208} y={50} w={80} h={38} r={6} sunken />
        <Bars items={[[44, 60, 34, 4], [132, 60, 34, 4], [220, 60, 34, 4]]} fill="var(--accent)" />
        <Bars items={[[44, 72, 50, 3], [132, 72, 40, 3], [220, 72, 46, 3]]} fill="var(--line-strong)" />
        <path d="M32 148h256" stroke="var(--line)" />
        <Bars
          items={[
            [40, 130, 16, 18],
            [64, 118, 16, 30],
            [88, 126, 16, 22],
            [112, 104, 16, 44],
            [136, 116, 16, 32],
            [160, 112, 16, 36],
            [184, 92, 16, 56],
            [208, 108, 16, 40],
            [232, 120, 16, 28],
            [256, 100, 16, 48],
          ]}
        />
        <Bars items={[[184, 92, 16, 56], [256, 100, 16, 48]]} fill="var(--accent)" />
      </Plate>
    ),
  },
  {
    id: "voice",
    to: "/settings?tab=voice",
    title: "Read answers aloud",
    desc: "Local speech with Piper: no key, and no audio leaves the machine.",
    art: (
      <Plate label="A player with a waveform and speaker arcs">
        <circle cx="52" cy="90" r="26" fill="var(--accent-soft)" stroke="var(--accent-line)" />
        <path d="M46 78l18 12-18 12z" fill="var(--accent)" />
        <g stroke="var(--line-strong)" strokeWidth="5" strokeLinecap="round" opacity="0.75">
          <path d="M99 80v20" />
          <path d="M113 72v36" />
          <path d="M141 76v28" />
          <path d="M169 78v24" />
          <path d="M183 70v40" />
          <path d="M197 84v14" />
        </g>
        <g stroke="var(--accent)" strokeWidth="5" strokeLinecap="round">
          <path d="M127 58v64" />
          <path d="M155 66v48" />
        </g>
        <path d="M246 74a22 22 0 0 1 0 32" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M262 60a40 40 0 0 1 0 60" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" opacity="0.55" />
      </Plate>
    ),
  },
  {
    id: "web-search",
    to: "/settings?tab=search",
    title: "Reach the live web",
    desc: "Search, page scraping and GitHub lookup, keyless or with a key.",
    art: (
      <Plate label="A search field with results beside a scraped page">
        <Frame x={16} y={20} w={186} h={30} r={15} sunken />
        <circle cx="36" cy="35" r="6.5" fill="none" stroke="var(--accent)" strokeWidth="2.2" />
        <path d="M41 40l6 6" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" />
        <Bars items={[[56, 33, 96, 4]]} />
        <Frame x={16} y={62} w={186} h={28} accent />
        <Frame x={16} y={98} w={186} h={28} />
        <Frame x={16} y={134} w={186} h={28} />
        <Bars items={[[30, 70, 88, 4], [30, 106, 70, 4], [30, 142, 96, 4]]} />
        <Bars items={[[30, 80, 58, 3], [30, 116, 48, 3], [30, 152, 62, 3]]} fill="var(--line)" />
        <Frame x={216} y={44} w={88} h={112} r={9} />
        <Bars items={[[230, 56, 44, 5], [230, 72, 60, 3.2], [230, 82, 52, 3.2], [230, 92, 58, 3.2], [230, 102, 42, 3.2]]} />
        <Frame x={230} y={118} w={60} h={26} r={4} accent />
      </Plate>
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
      <Plate label="A provider list with the first model selected">
        <Frame x={16} y={18} w={288} h={26} r={8} accent />
        <Frame x={16} y={50} w={288} h={26} r={8} />
        <Frame x={16} y={82} w={288} h={26} r={8} />
        <Frame x={16} y={114} w={288} h={26} r={8} />
        <Brand x={24} y={23} size={16} src={favicon("openai.com")} />
        <Brand x={24} y={55} size={16} src={favicon("anthropic.com")} />
        <Brand x={24} y={87} size={16} src={favicon("google.com")} />
        <Brand x={24} y={119} size={16} src={favicon("ollama.com")} />
        <Bars items={[[48, 30, 74], [48, 62, 96], [48, 94, 58], [48, 126, 88]]} />
        <Dots items={[[288, 31, 3.4], [288, 63, 3.4, 0.4], [288, 95, 3.4, 0.4], [288, 127, 3.4, 0.4]]} fill="var(--accent)" />
        <Dots items={[[288, 31, 3.4]]} fill="var(--ok)" />
      </Plate>
    ),
  },
  {
    id: "channels",
    to: "/channels",
    title: "Talk to it from anywhere",
    desc: "Telegram, WhatsApp, Discord, Slack and a drop-in webchat widget.",
    art: (
      <Plate label="Messages arriving from chat apps and the answer going back">
        <Frame x={16} y={16} w={66} h={44} r={12} />
        <Frame x={90} y={16} w={66} h={44} r={12} />
        <Frame x={164} y={16} w={66} h={44} r={12} />
        <Frame x={238} y={16} w={66} h={44} r={12} />
        <Brand x={37} y={26} size={24} src={channelLogo("telegram")} />
        <Brand x={111} y={26} size={24} src={channelLogo("whatsapp")} />
        <Brand x={185} y={26} size={24} src={channelLogo("discord")} />
        <Brand x={259} y={26} size={24} src={channelLogo("slack")} />
        <Frame x={16} y={76} w={180} h={40} r={13} />
        <Bars items={[[32, 86, 108, 4], [32, 96, 68, 4]]} fill="var(--muted)" />
        <Frame x={124} y={124} w={180} h={40} r={13} accent />
        <Bars items={[[140, 134, 92, 4], [140, 144, 54, 4]]} fill="var(--accent)" />
        <path d="M282 136l4 4.4 7-8" fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <Dots items={[[300, 72, 3.6]]} fill="var(--ok)" />
      </Plate>
    ),
  },
  {
    id: "connectors",
    to: "/connectors",
    title: "Plug in your tools",
    desc: "OAuth connectors for the apps you already use, backed by Composio.",
    art: (
      <Plate label="Four apps wired into the agent">
        <path className="hf-wire" d="M92 44C130 44 130 70 143 80" />
        <path className="hf-wire" d="M228 44C190 44 190 70 177 80" />
        <path className="hf-wire" d="M92 136C130 136 130 110 143 100" />
        <path className="hf-wire" d="M228 136C190 136 190 110 177 100" />
        <circle cx="160" cy="90" r="30" fill="none" stroke="var(--accent-line)" />
        <circle cx="160" cy="90" r="24" fill="var(--surface-3)" stroke="var(--line-strong)" />
        <Bars items={[[150, 80, 8, 8], [162, 80, 8, 8], [150, 92, 8, 8], [162, 92, 8, 8]]} fill="var(--accent)" />
        <Frame x={22} y={26} w={70} h={40} r={9} />
        <Frame x={228} y={26} w={70} h={40} r={9} />
        <Frame x={22} y={116} w={70} h={40} r={9} />
        <Frame x={228} y={116} w={70} h={40} r={9} />
        <Brand x={46} y={35} size={22} src={favicon("gmail.com")} />
        <Brand x={252} y={35} size={22} src={favicon("notion.so")} />
        <Brand x={46} y={125} size={22} src={favicon("github.com")} />
        <Brand x={252} y={125} size={22} src={favicon("slack.com")} />
      </Plate>
    ),
  },
  {
    id: "mcp",
    to: "/mcp",
    title: "Add MCP servers",
    desc: "Local or remote Model Context Protocol servers and their tools.",
    art: (
      <Plate label="An MCP server exposing three tools">
        <Frame x={18} y={52} w={90} h={78} r={10} />
        <McpMark x={40} y={64} size={34} />
        <Bars items={[[36, 110, 54, 4]]} fill="var(--line-strong)" />
        <path className="hf-wire" d="M110 66C140 66 146 57 170 57" />
        <path className="hf-wire" d="M110 90h60" />
        <path className="hf-wire" d="M110 114C140 114 146 129 170 129" />
        <Frame x={172} y={42} w={128} h={30} r={8} />
        <Frame x={172} y={75} w={128} h={30} r={8} />
        <Frame x={172} y={114} w={128} h={30} r={8} />
        <Bars items={[[194, 54, 62], [194, 87, 46], [194, 126, 76]]} />
        <Dots items={[[184, 57, 3.2], [184, 90, 3.2, 0.7], [184, 129, 3.2, 0.45]]} fill="var(--accent)" />
      </Plate>
    ),
  },
  {
    id: "acp-agents",
    to: "/settings?tab=acp-agents",
    title: "Call Claude Code and Codex",
    desc: "Any ACP agent on your machine, as a tool the agent can call.",
    art: (
      <Plate label="Mythopus calling two external coding agents">
        <Frame x={16} y={62} w={72} h={56} r={13} />
        <g transform="translate(35 74)" style={{ color: "var(--accent)" }}>
          <Logo size={34} />
        </g>
        <path className="hf-wire" d="M90 90C124 90 140 64 186 64" />
        <path className="hf-wire" d="M90 90C124 90 140 116 186 116" />
        <Dots items={[[140, 74, 3.2], [140, 104, 3.2, 0.5]]} fill="var(--accent)" />
        <Frame x={188} y={42} w={114} h={44} r={10} />
        <Frame x={188} y={94} w={114} h={44} r={10} accent />
        <Brand x={200} y={54} size={20} src={favicon("claude.ai")} />
        <Brand x={200} y={106} size={20} src={favicon("openai.com")} />
        <Bars items={[[230, 55, 46, 4], [230, 65, 28, 3], [230, 107, 46, 4], [230, 117, 30, 3]]} />
      </Plate>
    ),
  },
  {
    id: "editor",
    to: "/settings?tab=acp",
    title: "Use it inside your editor",
    desc: "Zed and any ACP client run this same agent over stdio.",
    art: (
      <Plate label="The agent running in an editor beside its chat panel">
        <Frame x={14} y={20} w={182} h={140} r={10} />
        <path d="M14 38h182" stroke="var(--line)" />
        <Dots items={[[26, 29, 2.2], [34, 29, 2.2]]} fill="var(--line-strong)" />
        <Bars
          items={[
            [30, 52, 82],
            [30, 64, 118, 3.4],
            [44, 76, 56],
            [44, 88, 96, 3.4],
            [30, 100, 104],
            [44, 112, 64],
            [30, 124, 92],
          ]}
        />
        <Bars items={[[30, 64, 22, 3.4], [44, 112, 18, 3.4]]} fill="var(--accent)" />
        <Brand x={166} y={24} size={16} src={favicon("zed.dev")} />
        <Frame x={206} y={20} w={98} h={140} r={10} />
        <Frame x={216} y={32} w={78} h={22} r={8} accent />
        <Frame x={228} y={62} w={66} h={18} r={7} sunken />
        <Frame x={216} y={112} w={78} h={26} r={8} />
        <Bars items={[[226, 40, 52, 4]]} fill="var(--accent)" />
        <Bars items={[[236, 69, 40, 3.4], [226, 120, 56, 3.4]]} />
      </Plate>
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
      <Plate label="An old transcript folded into a summary beside a usage gauge">
        <Frame x={16} y={22} w={152} h={15} r={5} sunken />
        <Frame x={16} y={43} w={152} h={15} r={5} sunken />
        <Frame x={16} y={64} w={152} h={15} r={5} sunken />
        <Frame x={16} y={85} w={152} h={15} r={5} sunken />
        <Bars items={[[28, 28, 96, 4], [28, 49, 116, 4], [28, 70, 78, 4], [28, 91, 100, 4]]} />
        <path d="M92 108v14m0 0l-6-6m6 6l6-6" fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <Frame x={16} y={130} w={152} h={26} r={8} accent />
        <Bars items={[[30, 138, 88, 4], [30, 147, 54, 3]]} fill="var(--accent)" />
        <circle cx="252" cy="88" r="38" fill="none" stroke="var(--line)" strokeWidth="7" />
        <circle
          cx="252"
          cy="88"
          r="38"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray="158 239"
          transform="rotate(-90 252 88)"
        />
        <Dots items={[[252, 88, 3.4]]} fill="var(--line-strong)" />
      </Plate>
    ),
  },
  {
    id: "failover",
    to: "/settings?tab=failover",
    title: "Survive a dead provider",
    desc: "Retries on a schedule, then a fallback chain quietly takes over.",
    art: (
      <Plate label="A failed provider with the next one taking over">
        <Frame x={16} y={62} w={86} h={56} r={10} />
        <Frame x={116} y={62} w={86} h={56} r={10} />
        <Frame x={216} y={62} w={86} h={56} r={10} accent />
        <Dots items={[[34, 80, 6], [134, 80, 6], [234, 80, 6]]} fill="var(--surface-3)" />
        <Bars items={[[50, 74, 36, 4], [50, 90, 46, 3], [150, 74, 36, 4], [150, 90, 30, 3], [250, 74, 36, 4], [250, 90, 40, 3]]} />
        <path d="M106 90h6l4 4-4 4h-6" fill="none" stroke="var(--line-strong)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M206 90h10m0 0l-5-4m5 4l-5 4" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M152 74l16 16M168 74l-16 16" stroke="var(--danger)" strokeWidth="2.6" strokeLinecap="round" />
        <Dots items={[[288, 70, 3.2]]} fill="var(--ok)" />
      </Plate>
    ),
  },
  {
    id: "storage",
    to: "/settings?tab=storage",
    title: "Own the data",
    desc: "Storage overview, cleanup, full backups and a complete wipe.",
    art: (
      <Plate label="Stored data packed into a backup archive">
        <Frame x={16} y={44} w={142} h={24} r={8} />
        <Frame x={16} y={76} w={142} h={24} r={8} />
        <Frame x={16} y={108} w={142} h={24} r={8} />
        <Dots items={[[30, 56, 3], [30, 88, 3, 0.7], [30, 120, 3, 0.45]]} fill="var(--accent)" />
        <Bars items={[[44, 54, 66, 4], [44, 86, 80, 4], [44, 118, 54, 4]]} />
        <Bars items={[[122, 54, 22, 4], [136, 86, 8, 4], [112, 118, 32, 4]]} fill="var(--line)" />
        <path d="M168 90h18m0 0l-6-5m6 5l-6 5" fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <Frame x={196} y={40} w={104} h={98} r={11} sunken />
        <path d="M196 64h104" stroke="var(--line-strong)" />
        <Bars items={[[234, 52, 28, 5], [246, 78, 24, 4]]} />
        <Bars items={[[212, 96, 72, 3.2], [212, 108, 52, 3.2]]} fill="var(--line)" />
      </Plate>
    ),
  },
  {
    id: "data",
    to: "/settings?tab=data",
    title: "Move chats in and out",
    desc: "Export a whole conversation as JSON, import it back, or fork it.",
    art: (
      <Plate label="A chat exported as a file and imported as a new one">
        <Frame x={28} y={46} w={98} h={110} r={9} />
        <Frame x={194} y={46} w={98} h={110} r={9} />
        <Bars items={[[42, 62, 56, 5], [42, 80, 70, 3.2], [42, 92, 50, 3.2], [42, 104, 62, 3.2]]} />
        <Bars items={[[208, 62, 56, 5], [208, 80, 70, 3.2], [208, 92, 50, 3.2], [208, 104, 62, 3.2]]} />
        <Frame x={42} y={126} w={34} h={14} r={4} accent />
        <Frame x={208} y={126} w={34} h={14} r={4} />
        <path d="M77 40V26m0 0l-5 5m5-5l5 5" fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M243 26v14m0 0l-5-5m5 5l5-5" fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.6" />
      </Plate>
    ),
  },
  {
    id: "archive",
    to: "/archive",
    title: "File the finished work",
    desc: "Archive, pin, search, rename and fork any chat from one list.",
    art: (
      <Plate label="A chat row moving into the archive">
        <Frame x={18} y={24} w={156} h={22} r={6} sunken />
        <Frame x={18} y={54} w={156} h={22} r={6} sunken />
        <Frame x={18} y={84} w={156} h={22} r={6} sunken />
        <Frame x={18} y={140} w={156} h={22} r={6} sunken />
        <Bars items={[[32, 31, 88, 4], [32, 61, 110, 4], [32, 91, 64, 4], [32, 147, 78, 4]]} />
        <Frame x={18} y={112} w={156} h={22} r={6} accent />
        <Bars items={[[32, 119, 100, 4]]} fill="var(--accent)" />
        <Frame x={204} y={48} w={100} h={96} r={10} />
        <path d="M204 72h100" stroke="var(--line-strong)" />
        <Bars items={[[240, 58, 28, 5], [218, 86, 72, 4], [218, 100, 54, 3.2], [218, 114, 62, 3.2]]} />
      </Plate>
    ),
  },
  {
    id: "daemon",
    href: REPO_URL,
    title: "Run it as a daemon",
    desc: "A supervisor with a boot service keeps the agent alive 24/7.",
    art: (
      <Plate label="A supervised server kept alive in a loop">
        <circle cx="160" cy="90" r="58" fill="none" stroke="var(--line)" strokeWidth="1.4" />
        <path d="M160 32a58 58 0 0 1 50 29" fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" opacity="0.85" />
        <path d="M203 55l13 4-9 9z" fill="var(--accent)" />
        <Frame x={110} y={50} w={100} h={80} r={11} />
        <Frame x={122} y={62} w={76} h={16} r={4} sunken />
        <Frame x={122} y={82} w={76} h={16} r={4} sunken />
        <Frame x={122} y={102} w={76} h={16} r={4} sunken />
        <Bars items={[[132, 68, 30, 4], [132, 88, 40, 4], [132, 108, 24, 4]]} />
        <Dots items={[[186, 70, 2.6], [186, 90, 2.6], [186, 110, 2.6, 0.45]]} fill="var(--ok)" />
      </Plate>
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
 * Every capability of the app, grouped: three plates per line when the Home column is wide enough,
 * two below that and one on a phone.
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
                <a key={feature.id} className="feature-card" href={feature.href} target="_blank" rel="noreferrer noopener">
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
