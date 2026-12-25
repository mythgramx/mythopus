/**
 * Mode icon + icon colour validation.
 *
 * An icon is stored as a small tagged string so the registry stays plain JSON:
 *   ""                       no icon
 *   "lucide:<name>"          a Lucide icon name (kebab-case), rendered by the UI
 *   "svg:<markup>"           inline SVG the user pasted or uploaded
 *   "img:data:image/…;base64,…"  an uploaded raster image
 *
 * The value is rendered with `dangerouslySetInnerHTML` in the UI, so the markup is validated here and
 * sanitized again in the browser. Anything that could run script, load a remote document or restyle the
 * app is rejected instead of being stripped silently.
 */

/** An empty colour means "follow the theme": white on dark, black on light. */
export const AUTO_ICON_COLOR = "";

const MAX_ICON_LENGTH = 200_000;
const MAX_SVG_LENGTH = 24_000;
const LUCIDE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Elements and attributes that must never appear in a stored icon. */
const UNSAFE_SVG =
  /<\s*(script|style|foreignobject|iframe|object|embed|audio|video|use|image|feimage)\b|javascript:|vbscript:|expression\s*\(|\son[a-z]+\s*=/i;
const IMAGE_DATA_URL = /^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,[a-z0-9+/=\s]+$/i;

export function validateModeIcon(raw: unknown): string {
  const value = typeof raw === "string" ? raw.trim() : "";
  if (!value) return "";
  if (value.length > MAX_ICON_LENGTH) {
    throw new Error("Mode icon is too large. Use an icon under 150 KB.");
  }
  if (value.startsWith("lucide:")) {
    const name = value.slice("lucide:".length);
    if (!LUCIDE_NAME.test(name) || name.length > 64) {
      throw new Error("That is not a valid Lucide icon name.");
    }
    return `lucide:${name}`;
  }
  if (value.startsWith("svg:")) {
    const markup = value.slice("svg:".length).trim();
    if (!/^<svg[\s>]/i.test(markup)) throw new Error("A pasted icon must start with an <svg> tag.");
    if (markup.length > MAX_SVG_LENGTH) {
      throw new Error("SVG icon is too large. Keep it under 24 KB.");
    }
    if (UNSAFE_SVG.test(markup)) {
      throw new Error("That SVG contains script, style, embedded objects or external references.");
    }
    return `svg:${markup}`;
  }
  if (value.startsWith("img:")) {
    const url = value.slice("img:".length).trim();
    if (!IMAGE_DATA_URL.test(url)) throw new Error("Upload a PNG, JPEG, WebP, GIF or AVIF image.");
    return `img:${url.replace(/\s+/g, "")}`;
  }
  throw new Error("Unsupported mode icon. Pick a built-in icon, paste an SVG or upload an image.");
}

const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNCTIONAL_COLOR = /^(?:rgb|rgba|hsl|hsla)\(\s*[\d.%\s,/]+\)$/i;
const NAMED_COLOR = /^[a-z]{3,24}$/i;
/** Aliases a caller may send for the adaptive default. */
const AUTO_ALIASES = new Set(["", "auto", "default", "theme"]);

/** White used to be the hardcoded default, which is invisible on the light background. */
function isWhiteColor(color: string): boolean {
  const value = color.toLowerCase().replace(/\s+/g, "");
  if (value === "white" || value === "#fff" || value === "#ffffff" || value === "#ffffffff") return true;
  return /^rgba?\(255,255,255(,1(\.0+)?)?\)$/.test(value);
}

export function validateIconColor(raw: unknown): string {
  if (raw === undefined || raw === null) return AUTO_ICON_COLOR;
  const color = String(raw).trim();
  if (AUTO_ALIASES.has(color.toLowerCase()) || isWhiteColor(color)) return AUTO_ICON_COLOR;
  if (HEX_COLOR.test(color) || FUNCTIONAL_COLOR.test(color) || NAMED_COLOR.test(color)) return color;
  throw new Error("That is not a valid icon colour. Use a hex value such as #9bd9fe, or leave it empty.");
}

/** Used when reading an existing registry: bad or missing values fall back instead of failing the boot. */
export function safeModeIcon(raw: unknown): string {
  try {
    return validateModeIcon(raw);
  } catch {
    return "";
  }
}

export function safeIconColor(raw: unknown): string {
  try {
    return validateIconColor(raw);
  } catch {
    return AUTO_ICON_COLOR;
  }
}
