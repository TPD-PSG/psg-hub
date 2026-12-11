// What's new (Dec 2026): the rules, with no database, so they can be tested on their own.
// Release notes are grouped by area; each note says who can see it (access). The Monday email covers
// the notes shipped Monday to Sunday of the week before (UK days), for the parts of the Hub each
// person can open. TWS-only people get the TWS-branded version with TWS notes only.

export type Access = "everyone" | "staff" | "admin" | `module:${string}` | "space:workshop" | "space:rentals";

/** The areas, in the order they appear in the email and on the page, with the access a new note starts with. */
export const AREAS = [
  { key: "productions", label: "Productions", dot: "#F08A3C", access: "module:productions" },
  { key: "quotes_crew", label: "Quotes and Rentals & Crew", dot: "#C9D2F0", access: "staff" },
  { key: "tenders", label: "Tenders and bids", dot: "#F2C46B", access: "module:bd" },
  { key: "business", label: "Business and finance", dot: "#7DB4F5", access: "module:finance" },
  { key: "calendar", label: "Calendar and meetings", dot: "#B79CF2", access: "staff" },
  { key: "tws", label: "The Workshop Stoke", dot: "#C49A6C", access: "space:workshop" },
  { key: "safety", label: "Health and safety", dot: "#F28B82", access: "everyone" },
  { key: "notifications", label: "Notifications", dot: "#6EE7A0", access: "everyone" },
  { key: "hub", label: "Help and the Hub", dot: "#AEB7E0", access: "everyone" },
  { key: "admin", label: "Admin", dot: "#E2E6F5", access: "admin" },
] as const;
export type AreaKey = (typeof AREAS)[number]["key"];
export const areaOf = (k: string) => AREAS.find(a => a.key === k);
/** How long a note's summary can be (was 300 until 11 Dec 2026, which cut most notes off mid-sentence). */
export const SUMMARY_MAX = 1200;
/** The full summary to put back on a note saved cut off at 300 characters, or null to leave it (it
 *  wasn't cut, or someone has edited it since). */
export function uncut(saved: string, inFile: unknown): string | null {
  return typeof inFile === "string" && saved.length === 300 && inFile.length > 300 && inFile.startsWith(saved) ? inFile.slice(0, SUMMARY_MAX) : null;
}
export const isArea = (k: unknown): k is AreaKey => AREAS.some(a => a.key === k);
/** Other names notes have been written with in content/whats-new.json (11 Dec 2026: ~45 notes were
 *  never shown because their area wasn't one of the keys above). Matched ignoring case. */
const AREA_ALIASES: Record<string, AreaKey> = {
  finance: "business", storage: "business", "business and finance": "business",
  rentals: "quotes_crew", "rentals & crew": "quotes_crew", crew: "quotes_crew", quotes: "quotes_crew", "jobs and quotes": "quotes_crew",
  "show reports": "productions", "the workshop stoke": "tws", tasks: "hub", "help and the hub": "hub",
  "health and safety": "safety", "calendar and meetings": "calendar", "tenders and bids": "tenders",
};
/** A note's area as one of the keys, or null when it can't be placed. */
export function areaKey(k: unknown): AreaKey | null {
  if (typeof k !== "string") return null;
  const low = k.trim().toLowerCase();
  return AREAS.find(a => a.key === low)?.key ?? AREA_ALIASES[low] ?? null;
}

/** The access choices offered in Admin › What's new. */
export const ACCESS_CHOICES: { value: Access; label: string }[] = [
  { value: "everyone", label: "Everyone who uses the Hub" },
  { value: "staff", label: "PSG staff" },
  { value: "module:productions", label: "People with Productions" },
  { value: "module:bd", label: "People with Business Dev" },
  { value: "module:finance", label: "People with Finance" },
  { value: "module:venues", label: "People with Venues" },
  { value: "module:tasks", label: "People with Tasks" },
  { value: "module:property", label: "People with Property" },
  { value: "module:sales", label: "People with Sales" },
  { value: "module:marketing", label: "People with Marketing" },
  { value: "module:roadmap", label: "People with Roadmap" },
  { value: "module:fun", label: "People with Fun Corner" },
  { value: "space:workshop", label: "People with the TWS space" },
  { value: "space:rentals", label: "People with Rentals & Crew" },
  { value: "admin", label: "Admins only" },
];
export const isAccess = (v: unknown): v is Access => typeof v === "string" && ACCESS_CHOICES.some(c => c.value === v);

/** What one person can open, worked out once (see lib/whatsNew `viewerFor`). */
export type Viewer = { role: string; modules: (m: string) => boolean; spaces: Set<string>; twsOnly: boolean };

/** Can this person see a note with this access? Clients and designers never see release notes. */
export function canSeeNote(access: string, v: Viewer): boolean {
  if (v.role === "client") return false;
  if (v.role === "admin") return true;
  if (access === "admin") return false;
  if (access === "everyone") return true;
  if (access === "staff") return v.role === "member";
  if (access.startsWith("module:")) return v.modules(access.slice(7));
  if (access.startsWith("space:")) return v.spaces.has(access.slice(6));
  return false;
}

/** Which notes go to this person: TWS-only people get TWS notes only. */
export function notesForViewer<N extends { access: string; area: string }>(notes: N[], v: Viewer): N[] {
  return notes.filter(n => canSeeNote(n.access, v) && (!v.twsOnly || n.area === "tws"));
}

// ── Weeks (UK days) ─────────────────────────────────────────────────────────

const UK = "Europe/London";
export const ukDay = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: UK }).format(new Date(d));
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Monday (YYYY-MM-DD) of the UK week a moment falls in. */
export function mondayOfUk(d: Date | string): string {
  const day = ukDay(d);
  const dow = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  return addDays(day, -dow);
}
/** The moment a UK day starts. */
export function ukMidnight(day: string): Date {
  const t = Date.parse(`${day}T00:00:00Z`);
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: UK }).format(new Date(t)));
  return new Date(t - (h % 24) * 3_600_000); // BST: midnight in the UK is 23:00 UTC the day before
}
/** From and to (exclusive) moments of the week starting on that Monday. */
export const weekSpan = (monday: string) => ({ from: ukMidnight(monday), to: ukMidnight(addDays(monday, 7)) });
/** The week the Monday email covers: the one before this one. */
export const lastWeek = (now = new Date()) => addDays(mondayOfUk(now), -7);
/** The week the next Monday email will cover: last week on a Monday, otherwise this week so far. */
export const nextEmailWeek = (now = new Date()) => (isMondayUk(now) ? lastWeek(now) : mondayOfUk(now));
export const isMondayUk = (now = new Date()) => new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: UK }).format(now) === "Monday";

const short = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
/** "30 Nov – 6 Dec" */
export const weekLabel = (monday: string) => `${short(monday)} – ${short(addDays(monday, 6))}`;
/** "Monday 7 December" */
export const longDay = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: UK });

// ── The highlight ───────────────────────────────────────────────────────────

type HNote = { id: number; highlight: boolean; shippedAt: Date | string };
/** The week's highlight: the one picked in Admin, else the note that reaches the most people (then the newest). */
export function pickHighlight<N extends HNote>(notes: N[], reach: Map<number, number>): N | null {
  if (!notes.length) return null;
  const newest = (a: N, b: N) => new Date(b.shippedAt).getTime() - new Date(a.shippedAt).getTime();
  const picked = notes.filter(n => n.highlight).sort(newest);
  if (picked.length) return picked[0];
  return [...notes].sort((a, b) => (reach.get(b.id) ?? 0) - (reach.get(a.id) ?? 0) || newest(a, b))[0];
}

/** Resolve a note's link for someone: "@workshop/jobs" goes to that space's page. */
export function resolveLink(link: string | null, spaceSlugs: Record<string, string | undefined>): string {
  if (!link) return "/whats-new";
  const m = /^@(workshop|rentals)(\/.*)?$/.exec(link);
  if (!m) return link.startsWith("/") ? link : "/whats-new";
  const slug = spaceSlugs[m[1]];
  return slug ? `/spaces/${slug}${m[2] ?? ""}` : "/whats-new";
}

/** "Open Productions" style link text, from where the link goes. */
export function openLabel(href: string, area: string): string {
  const pages: [RegExp, string][] = [[/^\/productions/, "Productions"], [/^\/tasks/, "Tasks"], [/^\/bd\/quotes/, "Quotes"], [/^\/jobs/, "Jobs and quotes"], [/^\/tenders/, "Tenders and bids"], [/^\/finance/, "Finance"], [/^\/bd/, "Business Dev"],
    [/^\/meeting-polls/, "Meeting polls"], [/^\/planner/, "Resource planner"], [/^\/leave/, "Holidays and leave"], [/^\/calendar/, "Calendar"], [/^\/notifications/, "My notifications"], [/^\/helpdesk/, "Help desk"], [/^\/help/, "Guides"],
    [/^\/ask/, "Ask"], [/^\/roadmap/, "Roadmap"], [/^\/admin/, "Admin"], [/^\/health-safety/, "Health and safety"], [/^\/spaces\/[^/]+/, area === "tws" ? "TWS" : "Rentals & Crew"]];
  return `Open ${pages.find(([r]) => r.test(href))?.[1] ?? "it"}`;
}

// ── The email ───────────────────────────────────────────────────────────────

export type EmailNote = { id: number; title: string; summary: string; area: string; href: string; screenshotUrl: string | null };
export type EmailInput = {
  kind: "psg" | "tws"; firstName: string; sentOn: Date | string; week: string; origin: string;
  highlight: EmailNote | null; notes: EmailNote[]; roadmapHref?: string;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const FONT = "Montserrat,Arial,Helvetica,sans-serif";
const LABEL = "'Josefin Sans',Montserrat,Arial,Helvetica,sans-serif";

/** Sections by area, in area order; the highlight shows once, at the top. */
export function sectionsOf(notes: EmailNote[], highlightId: number | null) {
  return AREAS.map(a => ({ ...a, notes: notes.filter(n => n.area === a.key && n.id !== highlightId) })).filter(s => s.notes.length);
}
export const countsOf = (notes: EmailNote[]) => AREAS.map(a => ({ label: a.label, count: notes.filter(n => n.area === a.key).length })).filter(c => c.count);

export const emailSubject = (kind: "psg" | "tws", week: string) => `${kind === "tws" ? "What's new at TWS" : "What's new in the Hub"}: ${weekLabel(week)}`;

/** The email, as table-based HTML with inline styles (and bgcolor) so Outlook shows it as designed. */
export function whatsNewEmail(o: EmailInput): string {
  const tws = o.kind === "tws";
  const c = tws
    ? { page: "#E9E4DA", card: "#FFFFFF", border: "#E2DCD0", head: "#2F3236", intro: "#F5F2EC", ink: "#1F2226", body: "#4A4E54", muted: "#6B6F75", label: "#8A5C30", link: "#8A5C30", btn: "#C49A6C", btnInk: "#1F2226", shot: "#EDE7DC", hl: "#FFFFFF", section: "#FFFFFF", foot: "#5E6268", line: "#E2DCD0" }
    : { page: "#000C3B", card: "#070B33", border: "#22307A", head: "#070B33", intro: "#070B33", ink: "#FFFFFF", body: "#D9DEF3", muted: "#AEB7E0", label: "#F2C46B", link: "#C9D2F0", btn: "#2B3BA8", btnInk: "#FFFFFF", shot: "#131D5E", hl: "#1A2466", section: "#0E1550", foot: "#A3AED6", line: "#22307A" };
  // Outlook's dark mode (Mac, new Outlook, Outlook.com) repaints background colours, which turned the
  // PSG navy purple. It leaves background images alone, so the PSG version paints each colour as a
  // one-colour gradient too (bgcolor stays as the fallback). All PSG text is light, so it isn't touched.
  const bg = (col: string) => (tws ? `background:${col}` : `background-color:${col};background-image:linear-gradient(${col},${col})`);
  // Outlook for Mac still recoloured those, so the PSG version also says it supports dark mode and
  // repeats its own colours in a dark-mode media query: clients that honour that leave them alone.
  const used = new Set<string>();
  const k = (col: string) => { if (tws) return ""; used.add(col); return `bg${col.slice(1)}`; };
  const abs = (h: string) => (/^https?:/.test(h) ? h : `${o.origin}${h}`);
  const a = (href: string, text: string, extra = "") => `<a href="${esc(abs(href))}" style="color:${c.link};font-weight:700;${extra}">${text}</a>`;
  const hid = o.highlight?.id ?? null;
  const sections = sectionsOf(o.notes, hid);
  const counts = countsOf(o.notes);

  const header = tws
    ? `<tr><td bgcolor="${c.head}" class="${k(c.head)}" style="${bg(c.head)};padding:18px 28px;border-bottom:4px solid #C49A6C">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          <td><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#F5F2EC" style="background:#F5F2EC;padding:4px 8px"><img src="${o.origin}/email/tws-logo.png" width="98" height="40" alt="TWS – The Workshop Stoke" style="display:block;border:0"></td></tr></table></td>
          <td align="right" style="font-family:${FONT};font-size:12px;color:#D8D2C6">${esc(longDay(o.sentOn))}</td></tr></table></td></tr>`
    : `<tr><td bgcolor="${c.head}" class="${k(c.head)}" style="${bg(c.head)};padding:22px 28px;border-bottom:1px solid ${c.border}">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          <td width="62"><img src="${o.origin}/email/psg-white.png" width="48" height="30" alt="Production Solutions Group" style="display:block;border:0"></td>
          <td style="font-family:${LABEL};font-size:11px;letter-spacing:3px;color:${c.muted};font-weight:700">PSG HUB</td>
          <td align="right" style="font-family:${FONT};font-size:12px;color:${c.muted}">${esc(longDay(o.sentOn))}</td></tr></table></td></tr>`;

  const intro = `<tr><td bgcolor="${c.intro}" class="${k(c.intro)}" style="${bg(c.intro)};padding:26px 28px ${tws ? "24px" : "8px"};font-family:${FONT}">
      <h1 style="margin:0 0 8px;font-size:28px;line-height:1.2;font-weight:800;color:${c.ink}">${tws ? "What's new at TWS" : "What's new in the Hub"}</h1>
      <p style="margin:0;font-size:14px;line-height:1.6;color:${c.body}">Morning ${esc(o.firstName)}. Here's what was added ${tws ? "to the TWS space " : ""}last week (${esc(weekLabel(o.week))})${tws ? "" : ", for the parts of the Hub you use"}.</p>
      ${!tws && counts.length ? `<p style="margin:12px 0 0;font-size:0;line-height:0">${counts.map(x => `<span class="${k("#1A2466")}" style="display:inline-block;margin:0 8px 8px 0;${bg("#1A2466")};color:#C9D2F0;padding:4px 10px;font-family:${FONT};font-size:12px;line-height:18px;font-weight:700">${x.count} ${esc(x.label)}</span>`).join("")}</p>` : ""}
    </td></tr>`;

  const hl = o.highlight ? `<tr><td style="padding:0 0 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.hl}" class="${k(c.hl)}" style="${bg(c.hl)};border:1px solid ${tws ? c.border : "#22307A"}">
      ${o.highlight.screenshotUrl ? `<tr><td bgcolor="${c.shot}" class="${k(c.shot)}" style="${bg(c.shot)}"><img src="${esc(abs(o.highlight.screenshotUrl))}" width="532" alt="${esc(o.highlight.title)}" style="display:block;width:100%;max-width:532px;height:auto;border:0"></td></tr>` : ""}
      <tr><td style="padding:16px 20px;font-family:${FONT}">
        <div style="font-family:${LABEL};font-size:10px;letter-spacing:2.5px;color:${c.label};font-weight:700">HIGHLIGHT OF THE WEEK</div>
        <div style="margin-top:6px;font-size:18px;font-weight:700;color:${c.ink}">${esc(o.highlight.title)}</div>
        <div style="margin-top:6px;font-size:13px;line-height:1.55;color:${c.body}">${esc(o.highlight.summary)}</div>
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:12px"><tr><td bgcolor="${c.btn}" class="${k(c.btn)}" style="${bg(c.btn)};padding:10px 16px"><a href="${esc(abs(o.highlight.href))}" style="color:${c.btnInk};text-decoration:none;font-family:${FONT};font-weight:800;font-size:13px">Have a look</a></td></tr></table>
      </td></tr></table></td></tr>` : "";

  const secs = sections.map(s => `<tr><td style="padding:0 0 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.section}" class="${k(c.section)}" style="${bg(c.section)};border:1px solid ${c.border}">
      <tr><td style="padding:16px 20px 6px;font-family:${FONT}">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          ${tws ? "" : `<td width="20" style="font-size:16px;line-height:16px;color:${s.dot}">&#9679;</td>`}
          <td style="font-family:${LABEL};font-size:11px;letter-spacing:2.5px;color:${tws ? c.label : c.muted};font-weight:700;padding-bottom:6px">${esc((tws ? "The TWS space" : s.label).toUpperCase())}</td>
          <td align="right" style="font-size:12px;color:${c.muted};padding-bottom:6px">${s.notes.length} new</td></tr></table>
        ${s.notes.map(n => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:14px 0;border-top:1px solid ${c.line};font-family:${FONT}">
          <div style="font-size:15px;font-weight:700;color:${c.ink}">${esc(n.title)}</div>
          <div style="margin-top:4px;font-size:13px;line-height:1.55;color:${c.body}">${esc(n.summary)}</div>
          <div style="margin-top:4px;font-size:13px">${a(n.href, `${tws ? "Open it" : esc(openLabel(n.href, n.area))} &rarr;`)}</div>
        </td></tr></table>`).join("")}
      </td></tr></table></td></tr>`).join("");

  const close = tws
    ? `<tr><td style="padding:8px 28px 26px;font-family:${FONT};font-size:13px;color:${c.body}">Got an idea for the workshop? ${a(o.roadmapHref ?? "/roadmap", "Add it to the TWS roadmap")}.</td></tr>`
    : `<tr><td style="padding:8px 28px 26px;font-family:${FONT};font-size:13px;line-height:1.8;color:${c.body}">Spotted a problem or have an idea? ${a("/helpdesk", "Tell us in Help and ideas")}.<br>${a("/whats-new", "See everything new in the Hub &rarr;")}</td></tr>`;

  const foot = `<tr><td style="padding:18px 4px 0;font-family:${FONT};font-size:11px;line-height:1.6;color:${c.foot}">You get this because you use ${tws ? "the TWS space in PSG Hub" : "PSG Hub"}. Change or stop it in <a href="${o.origin}/notifications?tab=settings" style="color:${c.foot}">My notifications</a>.<br>${tws ? "The Workshop Stoke · " : ""}Production Solutions Group Limited · Unit 2, Cockshute Industrial Estate, Stoke on Trent, ST4 7AW</td></tr>`;

  const body = `<body class="${k(c.page)}" style="margin:0;padding:0;${bg(c.page)}" bgcolor="${c.page}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.page}" class="${k(c.page)}" style="${bg(c.page)}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="592" cellpadding="0" cellspacing="0" border="0" style="width:592px;max-width:100%">
<tr><td bgcolor="${c.card}" class="${k(c.card)}" style="${bg(c.card)};border:1px solid ${c.border}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${header}${intro}
<tr><td bgcolor="${c.card}" class="${k(c.card)}" style="${bg(c.card)};padding:18px 28px 4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${hl}${secs}</table></td></tr>
${close}
</table></td></tr>
${foot}
</table></td></tr></table></body></html>`;
  const scheme = tws ? "light" : "light dark";
  const pin = [...used].map(col => `.bg${col.slice(1)}{background-color:${col} !important;background-image:linear-gradient(${col},${col}) !important}`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="${scheme}"><meta name="supported-color-schemes" content="${scheme}"><style>:root{color-scheme:${scheme};supported-color-schemes:${scheme}}${tws ? "" : `${pin}@media (prefers-color-scheme: dark){${pin}}`}</style><title>${esc(emailSubject(o.kind, o.week))}</title></head>
${body}`;
}
