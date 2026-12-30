import { useState } from "react";
import { Link } from "react-router-dom";
import { Plug } from "lucide-react";

/**
 * Popular connectors shown as a footer under the prompt box. Slugs are Composio toolkit ids, so a
 * logo opens that app's connect dialog on /connectors instead of a generic page.
 */
const POPULAR_APPS = [
  { slug: "youtube", name: "YouTube", domain: "youtube.com" },
  { slug: "github", name: "GitHub", domain: "github.com" },
  { slug: "slack", name: "Slack", domain: "slack.com" },
  { slug: "notion", name: "Notion", domain: "notion.so" },
  { slug: "gmail", name: "Gmail", domain: "gmail.com" },
  { slug: "google_drive", name: "Google Drive", domain: "drive.google.com" },
  { slug: "linear", name: "Linear", domain: "linear.app" },
  { slug: "figma", name: "Figma", domain: "figma.com" },
];

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function AppLogo({ name, domain }: { name: string; domain: string }) {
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
      src={`https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(domain)}`}
      alt=""
      width={16}
      height={16}
      loading="lazy"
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
  return (
    <div className="prompt-apps">
      <Link className="prompt-apps-connect" to="/connectors" title="Connect apps and accounts">
        <Plug size={13} aria-hidden="true" />
        <span>Connect apps</span>
      </Link>
      <div className="prompt-apps-logos" role="group" aria-label="Popular apps">
        {POPULAR_APPS.map((app) => (
          <Link
            key={app.slug}
            className="prompt-apps-logo"
            to={`/connectors?connector=${app.slug}`}
            title={`Connect ${app.name}`}
            aria-label={`Connect ${app.name}`}
          >
            <AppLogo name={app.name} domain={app.domain} />
          </Link>
        ))}
      </div>
    </div>
  );
}
