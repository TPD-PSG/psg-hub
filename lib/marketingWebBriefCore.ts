// Marketing stage 2c (6 Dec 2026): website briefs for Claude Code. The rules and the brief's wording,
// kept free of imports so the tests can load them. A brief comes from an approved blog or case-study
// post, from an SEO to-do an approver turns into a brief, or is typed in; the Hub page shows the text
// below with a "Copy for Claude Code" button, to paste into the website's Claude Code session.

export type WebBriefKind = "blog" | "seo_fix" | "page";
export const WEB_BRIEF_KINDS: { key: WebBriefKind; label: string }[] = [
  { key: "blog", label: "Blog or case study" },
  { key: "seo_fix", label: "SEO fix" },
  { key: "page", label: "Page change" },
];
export const WEB_BRIEF_STATUSES = ["ready", "copied", "live", "dismissed"] as const;
export type WebBriefStatus = (typeof WEB_BRIEF_STATUSES)[number];

/** A website address: https://example.com/ (origin only). null when blank, false when it isn't one. */
export function cleanWebsite(v: unknown): string | null | false {
  const s = String(v ?? "").trim();
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return false;
    return `${u.protocol}//${u.hostname.toLowerCase()}/`;
  } catch { return false; }
}

/** The website from the brand's Search Console property, when no website is set. */
export function siteFromSearch(searchSite: string | null | undefined): string | null {
  if (!searchSite) return null;
  if (searchSite.startsWith("sc-domain:")) return `https://${searchSite.slice(10)}/`;
  return /^https?:\/\//.test(searchSite) ? searchSite : null;
}

type PostLike = { title: string; caption: string | null; link: string | null; sourceLabel?: string | null };
/** A brief from an approved blog or case-study post. */
export function briefFromPost(p: PostLike) {
  const lines = [p.caption?.trim() || "(No text on the post: write it from the title.)"];
  if (p.sourceLabel) lines.push("", `About: ${p.sourceLabel}`);
  if (p.link) lines.push("", `Link to include: ${p.link}`);
  return { kind: "blog" as const, title: p.title.slice(0, 200), details: lines.join("\n"), page: null };
}

type TaskLike = { issue: string; fix: string | null; page: string | null; keyword: string | null };
/** A brief from an SEO to-do. */
export function briefFromSeo(t: TaskLike) {
  const lines = [`Problem: ${t.issue}`];
  if (t.keyword) lines.push(`Keyword: "${t.keyword}"`);
  if (t.fix) lines.push(`Suggested fix: ${t.fix}`);
  return { kind: "seo_fix" as const, title: t.issue.slice(0, 200), details: lines.join("\n"), page: t.page };
}

export type BriefTextInput = {
  id: number;
  kind: string;
  title: string;
  details: string;
  page: string | null;
  brand: { name: string; website: string | null; voice: string | null; guidance: string | null };
  pictures: { name: string; url: string; credit?: string | null }[];
  hubUrl: string; // where to mark it live
};

const WHAT: Record<string, string> = {
  blog: "Publish this as a new post on the website's blog or case-study (work) section, whichever fits. Use the text below as written: tidy it for the web (a heading, short paragraphs, sub-headings if it's long) but don't change the facts or add claims. Give it a clear web address (slug) from the title.",
  seo_fix: "Fix this SEO issue on the website. Keep the change small and to the point: don't rewrite pages that aren't mentioned.",
  page: "Make this change to the website.",
};

/** The text the "Copy for Claude Code" button copies. Plain Markdown. */
export function briefText(b: BriefTextInput): string {
  const out: string[] = [
    `# Website brief: ${b.title}`,
    "",
    `- Brand: ${b.brand.name}`,
    `- Website: ${b.brand.website ?? "not set in the Hub: check which site this is for before starting"}`,
    `- Hub brief: #${b.id}`,
    "",
    "## What's needed",
    "",
    WHAT[b.kind] ?? WHAT.page,
    "",
  ];
  if (b.page) out.push(`Page: ${b.page}`, "");
  out.push(b.details.trim(), "");
  if (b.pictures.length) {
    out.push("## Pictures", "", "These are cleared for use. Download them from the Hub (sign-in needed), or ask me to add them to the repo:", "");
    for (const p of b.pictures) out.push(`- ${p.name}: ${p.url}${p.credit ? ` (credit: ${p.credit})` : ""}`);
    out.push("");
  }
  if (b.brand.voice || b.brand.guidance) {
    out.push("## How it should read", "");
    if (b.brand.voice) out.push(b.brand.voice.trim(), "");
    if (b.brand.guidance) out.push(b.brand.guidance.trim(), "");
  }
  out.push(
    "## Checks before you finish",
    "",
    "- Change only what this brief needs. Don't change existing web addresses; if one has to move, add a redirect.",
    "- Each page has one main heading, a meta title (under 60 characters) and a meta description (under 155 characters).",
    ...(b.kind === "blog" ? ["- The new post is linked from the blog or work list and added to the sitemap.", "- Every picture has alt text and is sized and compressed for the web."] : []),
    ...(b.kind === "seo_fix" ? ["- Say what you changed and why it should help the keyword or page."] : []),
    "- It works and reads well at phone width.",
    "- Open a pull request rather than pushing straight to the live site, and list the pages that changed.",
    "",
    `When it's live, mark brief #${b.id} as live in the Hub with its web address: ${b.hubUrl}`,
  );
  return out.join("\n");
}
