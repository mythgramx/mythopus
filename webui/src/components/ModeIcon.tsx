import { Sparkles } from "lucide-react";
import { DynamicIcon, type IconName } from "lucide-react/dynamic";
import type { CSSProperties, ReactNode } from "react";
import { isAutoIconColor, parseModeIcon, sanitizeModeSvg } from "../lib/modeIcon.ts";

interface Props {
  /** Tagged icon spec stored on the mode. */
  icon?: string | null;
  /** CSS colour; empty follows the theme (white on dark, black on light). */
  color?: string | null;
  size?: number;
  className?: string;
  /** Rendered when the mode has no icon. */
  fallback?: ReactNode;
}

/** Renders a mode icon: a lazy Lucide glyph, sanitized inline SVG, or an uploaded image. */
export function ModeIcon({ icon, color, size = 18, className, fallback }: Props) {
  const parsed = parseModeIcon(icon);
  const adaptive = isAutoIconColor(color);
  const classes = `mode-icon${adaptive ? " mode-icon-auto" : ""}${className ? ` ${className}` : ""}`;
  const style: CSSProperties = { width: size, height: size, color: adaptive ? undefined : (color as string).trim() };

  if (parsed?.kind === "lucide") {
    return (
      <span className={classes} style={style} aria-hidden="true">
        <DynamicIcon
          name={parsed.name as IconName}
          size={size}
          color="currentColor"
          strokeWidth={1.9}
          fallback={() => null}
        />
      </span>
    );
  }

  if (parsed?.kind === "svg") {
    const markup = sanitizeModeSvg(parsed.markup);
    if (markup) {
      return (
        <span
          className={`${classes} mode-icon-svg`}
          style={style}
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: markup }}
        />
      );
    }
  }

  if (parsed?.kind === "image") {
    return <img className={`${classes} mode-icon-image`} style={style} src={parsed.url} alt="" aria-hidden="true" />;
  }

  return (
    <span className={`${classes} mode-icon-default`} style={style} aria-hidden="true">
      {fallback ?? <Sparkles size={size} strokeWidth={1.9} />}
    </span>
  );
}
