import DOMPurify from "dompurify";

/**
 * Mode icon helpers. The stored value is a tagged string so it can live in the plain JSON registry:
 * `""` (no icon), `lucide:<name>`, `svg:<markup>` or `img:<data url>`.
 */

/** Resolved colour of an adaptive icon while the dark theme is active. */
export const DEFAULT_ICON_COLOR = "#ffffff";
/** An empty colour follows the theme: white on dark, black on light. */
export const AUTO_ICON_COLOR = "";
/** The ink an adaptive icon uses per theme, kept in sync with the `--mode-icon-ink` token. */
export const AUTO_ICON_INK = { dark: "#ffffff", light: "#000000" } as const;

const AUTO_ALIASES = new Set(["", "auto", "default", "theme"]);

/** White used to be the hardcoded default, which is invisible on the light background. */
function isWhiteColor(color: string): boolean {
  const value = color.toLowerCase().replace(/\s+/g, "");
  if (value === "white" || value === "#fff" || value === "#ffffff" || value === "#ffffffff") return true;
  return /^rgba?\(255,255,255(,1(\.0+)?)?\)$/.test(value);
}

export function isAutoIconColor(color: string | null | undefined): boolean {
  const value = (color ?? "").trim();
  return AUTO_ALIASES.has(value.toLowerCase()) || isWhiteColor(value);
}

/** The colour an icon is actually drawn with, resolving the adaptive default for the given theme. */
export function resolvedIconColor(color: string | null | undefined, theme: "light" | "dark" = "dark"): string {
  if (isAutoIconColor(color)) return AUTO_ICON_INK[theme];
  return (color as string).trim();
}

export type ParsedModeIcon =
  | { kind: "lucide"; name: string }
  | { kind: "svg"; markup: string }
  | { kind: "image"; url: string }
  | null;

const LUCIDE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const IMAGE_DATA_URL = /^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,[a-z0-9+/=\s]+$/i;

export function lucideIconValue(name: string): string {
  return `lucide:${name}`;
}

export function svgIconValue(markup: string): string {
  return `svg:${markup.trim()}`;
}

export function imageIconValue(dataUrl: string): string {
  return `img:${dataUrl.replace(/\s+/g, "")}`;
}

export function parseModeIcon(value: string | null | undefined): ParsedModeIcon {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return null;
  if (raw.startsWith("lucide:")) {
    const name = raw.slice("lucide:".length);
    return LUCIDE_NAME.test(name) ? { kind: "lucide", name } : null;
  }
  if (raw.startsWith("svg:")) {
    const markup = raw.slice("svg:".length).trim();
    return /^<svg[\s>]/i.test(markup) ? { kind: "svg", markup } : null;
  }
  if (raw.startsWith("img:")) {
    const url = raw.slice("img:".length).trim();
    return IMAGE_DATA_URL.test(url) ? { kind: "image", url } : null;
  }
  return null;
}

const UNSAFE_SVG =
  /<\s*(script|style|foreignobject|iframe|object|embed|audio|video|use|image|feimage)\b|javascript:|vbscript:|expression\s*\(|\son[a-z]+\s*=/i;

const sanitizedSvgCache = new Map<string, string>();

/**
 * Sanitizes icon markup before it is rendered with `dangerouslySetInnerHTML`. The backend validates the
 * same rules on write; this pass also covers a registry file the agent edited directly.
 */
export function sanitizeModeSvg(markup: string): string {
  const raw = typeof markup === "string" ? markup.trim() : "";
  if (!/^<svg[\s>]/i.test(raw)) return "";
  const cached = sanitizedSvgCache.get(raw);
  if (cached !== undefined) return cached;
  let clean = "";
  if (typeof window === "undefined") {
    clean = UNSAFE_SVG.test(raw) ? "" : raw;
  } else {
    clean = DOMPurify.sanitize(raw, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: ["script", "style", "foreignObject", "iframe", "object", "embed", "audio", "video", "use", "image"],
      FORBID_ATTR: ["href", "xlink:href"],
    });
  }
  const result = /^<svg[\s>]/i.test(clean) ? clean : "";
  if (sanitizedSvgCache.size > 200) sanitizedSvgCache.clear();
  sanitizedSvgCache.set(raw, result);
  return result;
}

const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNCTIONAL_COLOR = /^(?:rgb|rgba|hsl|hsla)\(\s*[\d.%\s,/]+\)$/i;
const NAMED_COLOR = /^[a-z]{3,24}$/i;

export function isValidIconColor(color: string): boolean {
  const value = (color ?? "").trim();
  return HEX_COLOR.test(value) || FUNCTIONAL_COLOR.test(value) || NAMED_COLOR.test(value);
}

/** `<input type="color">` only accepts `#rrggbb`, so named and rgb() colours are resolved first. */
export function toHexColor(color: string, fallback = DEFAULT_ICON_COLOR): string {
  const value = (color ?? "").trim();
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(value)) {
    return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`.toLowerCase();
  }
  if (typeof window === "undefined" || typeof document === "undefined") return fallback;
  const probe = document.createElement("span");
  probe.style.color = "";
  probe.style.color = value;
  if (!probe.style.color) return fallback;
  probe.style.display = "none";
  document.body.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  const match = computed.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
  if (!match) return fallback;
  const hex = (part: string) => Number(part).toString(16).padStart(2, "0");
  return `#${hex(match[1])}${hex(match[2])}${hex(match[3])}`;
}
