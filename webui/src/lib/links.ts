/** The Mythopus repository issue reports and documentation links point at. */
export const REPO_URL = "https://github.com/mythgramx/mythopus";
export const NEW_ISSUE_URL = `${REPO_URL}/issues/new`;

/** Prefill a GitHub issue with the report template and the caller's runtime details. */
export function bugReportUrl(title: string, details: Record<string, string> = {}): string {
  const url = new URL(NEW_ISSUE_URL);
  url.searchParams.set("title", title);
  const version = typeof __MYTHOPUS_VERSION__ === "string" ? ` ${__MYTHOPUS_VERSION__}` : "";
  const lines = [
    "Describe the problem here.",
    "",
    "---",
    `App: Mythopus${version}`,
    ...Object.entries(details).map(([key, value]) => `${key}: ${value}`),
  ];
  url.searchParams.set("body", lines.join("\n"));
  return url.toString();
}

/** Open a prefilled issue in a new tab, naming the current page when there is one. */
export function openBugReport(title = "Problem with Mythopus", details: Record<string, string> = {}): void {
  const page = typeof window === "undefined" ? "" : window.location.href;
  const url = bugReportUrl(title, page ? { Page: page, ...details } : details);
  window.open(url, "_blank", "noopener,noreferrer");
}
