import { useState } from "react";
import { Link } from "react-router-dom";
import { Plug } from "lucide-react";
import { useTheme } from "../lib/theme";

type PromptApp = {
  slug: string;
  name: string;
  /** The app's own mark, fetched from its own URL. */
  favicon: string;
  /** Variant for a dark band, when the brand publishes one (a near-black mark vanishes there). */
  faviconDark?: string;
};

/**
 * Popular connectors shown as a footer under the prompt box. Slugs are Composio toolkit ids, so a
 * logo opens that app's connect dialog on /connectors instead of a generic page. Each logo is the
 * app's own favicon, not a third-party resolver: `mail.google.com` and `drive.google.com` both
 * resolve to a plain Google "G" otherwise, which shows the same mark twice.
 */
const POPULAR_APPS: PromptApp[] = [
  { slug: "youtube", name: "YouTube", favicon: "https://www.youtube.com/favicon.ico" },
  {
    slug: "github",
    name: "GitHub",
    favicon: "https://github.githubassets.com/favicons/favicon.svg",
    faviconDark: "https://github.githubassets.com/favicons/favicon-dark.svg",
  },
  { slug: "slack", name: "Slack", favicon: "https://slack.com/favicon.ico" },
  { slug: "notion", name: "Notion", favicon: "https://www.notion.so/images/favicon.ico" },
  // mail.google.com redirects with `Cross-Origin-Resource-Policy: same-site`, which makes the
  // browser drop the image; point at the icon it redirects to instead.
  { slug: "gmail", name: "Gmail", favicon: "https://ssl.gstatic.com/ui/v1/icons/mail/images/favicon_gmail_2026_v2.ico" },
  { slug: "google_drive", name: "Google Drive", favicon: "https://drive.google.com/favicon.ico" },
  { slug: "figma", name: "Figma", favicon: "https://www.figma.com/favicon.ico" },
];

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function AppLogo({ name, src }: { name: string; src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="prompt-apps-fallback" aria-hidden="true">
        {initials(name)}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      width={16}
      height={16}
      loading="lazy"
      decoding="async"
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

/**
 * Footer strip of the prompt box. It sits on the `.prompt` shell — painted with the sidebar ink
 * (`--prompt-band`) — below the rounded `.prompt-card` input surface.
 */
export function PromptApps() {
  const { theme } = useTheme();
  return (
    <div className="prompt-apps">
      <Link className="prompt-apps-connect" to="/connectors" title="Connect apps and accounts">
        <Plug size={13} aria-hidden="true" />
        <span>Connect apps</span>
      </Link>
      <div className="prompt-apps-logos" role="group" aria-label="Popular apps">
        {POPULAR_APPS.map((app) => {
          const src = theme === "dark" && app.faviconDark ? app.faviconDark : app.favicon;
          return (
            <Link
              key={app.slug}
              className="prompt-apps-logo"
              to={`/connectors?connector=${app.slug}`}
              title={`Connect ${app.name}`}
              aria-label={`Connect ${app.name}`}
            >
              <AppLogo key={src} name={app.name} src={src} />
            </Link>
          );
        })}
      </div>
      <span className="prompt-apps-count" title="800+ connectors available">
        800+
        <span className="prompt-apps-count-sr"> connectors available</span>
      </span>
    </div>
  );
}
