// Meeting polls stage 5 (Dec 2026): Teams and Zoom links made for you when a poll's time is picked.
// No Hub imports, so the requests and replies can be tested with a stand-in fetch.
//
// Teams: through the Hub's Microsoft 365 app (the same one that sends email). The Hub makes a Teams
// meeting in the organiser's own Outlook calendar (they host it) and uses its join link. Needs the
// app permission Calendars.ReadWrite, then MEETING_LINKS_TEAMS=on in Railway.
// Zoom: a Server-to-Server OAuth app in PSG's Zoom account (ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID,
// ZOOM_CLIENT_SECRET). The organiser hosts if they're a user on the account; otherwise ZOOM_HOST_EMAIL
// (or the account owner).

export type Provider = "teams" | "zoom";
type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;
export type Made = { ok: true; joinUrl: string; id: string; host: string } | { ok: false; error: string };
export type Done = { ok: true } | { ok: false; error: string };
export type MeetingIn = { title: string; start: Date | string; lengthMins: number; note?: string | null; hostEmail: string | null };

const GRAPH = "https://graph.microsoft.com/v1.0";

export function linksReady(env: Env = process.env): Record<Provider, boolean> {
  return {
    teams: !!(env.AZURE_TENANT_ID && env.AZURE_CLIENT_ID && env.AZURE_CLIENT_SECRET) && env.MEETING_LINKS_TEAMS === "on",
    zoom: !!(env.ZOOM_ACCOUNT_ID && env.ZOOM_CLIENT_ID && env.ZOOM_CLIENT_SECRET),
  };
}

const iso = (d: Date | string) => new Date(d).toISOString();
const graphTime = (d: Date | string) => ({ dateTime: iso(d).slice(0, 19), timeZone: "UTC" });
const endOf = (m: MeetingIn) => new Date(new Date(m.start).getTime() + m.lengthMins * 60_000);
const errText = async (r: Response) => { const t = await r.text().catch(() => ""); try { const j = JSON.parse(t); return j.error?.message ?? j.message ?? t.slice(0, 200); } catch { return t.slice(0, 200); } };

// ── Tokens (kept until a minute before they run out) ────────────────────────

const tokens = new Map<string, { value: string; until: number }>();
export const clearTokens = () => tokens.clear();

async function msToken(env: Env, f: Fetch): Promise<string> {
  const hit = tokens.get("ms");
  if (hit && hit.until > Date.now()) return hit.value;
  const r = await f(`https://login.microsoftonline.com/${env.AZURE_TENANT_ID}/oauth2/v2.0/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.AZURE_CLIENT_ID!, client_secret: env.AZURE_CLIENT_SECRET!, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }) });
  if (!r.ok) throw new Error(`Microsoft sign-in failed: ${await errText(r)}`);
  const j = await r.json();
  tokens.set("ms", { value: j.access_token, until: Date.now() + ((j.expires_in ?? 3600) - 60) * 1000 });
  return j.access_token;
}

async function zoomToken(env: Env, f: Fetch): Promise<string> {
  const hit = tokens.get("zoom");
  if (hit && hit.until > Date.now()) return hit.value;
  const basic = Buffer.from(`${env.ZOOM_CLIENT_ID}:${env.ZOOM_CLIENT_SECRET}`).toString("base64");
  const r = await f(`https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(env.ZOOM_ACCOUNT_ID!)}`, { method: "POST", headers: { Authorization: `Basic ${basic}` } });
  if (!r.ok) throw new Error(`Zoom sign-in failed: ${await errText(r)}`);
  const j = await r.json();
  tokens.set("zoom", { value: j.access_token, until: Date.now() + ((j.expires_in ?? 3600) - 60) * 1000 });
  return j.access_token;
}

// ── Teams ───────────────────────────────────────────────────────────────────

export function teamsEventBody(m: MeetingIn) {
  return {
    subject: m.title,
    body: { contentType: "Text", content: `${m.note ? `${m.note}\n\n` : ""}Set up from a PSG Hub meeting poll. Everyone invited gets the Hub's invite with this link.` },
    start: graphTime(m.start), end: graphTime(endOf(m)),
    isOnlineMeeting: true, onlineMeetingProvider: "teamsForBusiness", allowNewTimeProposals: false, showAs: "busy",
  };
}

async function teamsCreate(m: MeetingIn, env: Env, f: Fetch): Promise<Made> {
  const token = await msToken(env, f);
  const hosts = [...new Set([m.hostEmail, env.TEAMS_HOST_EMAIL].filter((x): x is string => !!x))];
  if (!hosts.length) return { ok: false, error: "No Microsoft 365 mailbox to host the meeting" };
  let last = "";
  for (const host of hosts) {
    const r = await f(`${GRAPH}/users/${encodeURIComponent(host)}/events`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(teamsEventBody(m)) });
    if (r.status === 404) { last = await errText(r); continue; } // not a mailbox here: try the next host
    if (!r.ok) return { ok: false, error: r.status === 403 ? "The Hub isn't allowed to make Teams meetings yet (Calendars.ReadWrite)" : await errText(r) };
    const j = await r.json();
    let joinUrl: string | undefined = j.onlineMeeting?.joinUrl;
    if (!joinUrl) { // Occasionally the link comes a moment after the meeting
      const g = await f(`${GRAPH}/users/${encodeURIComponent(host)}/events/${encodeURIComponent(j.id)}?$select=onlineMeeting`, { headers: { Authorization: `Bearer ${token}` } });
      joinUrl = g.ok ? (await g.json()).onlineMeeting?.joinUrl : undefined;
    }
    if (!joinUrl) return { ok: false, error: "Teams made the meeting but didn't give a link" };
    return { ok: true, joinUrl, id: j.id, host };
  }
  return { ok: false, error: `The organiser has no Microsoft 365 mailbox here${last ? ` (${last})` : ""}` };
}

// ── Zoom ────────────────────────────────────────────────────────────────────

export function zoomMeetingBody(m: MeetingIn) {
  return {
    topic: m.title.slice(0, 200), type: 2, start_time: iso(m.start).replace(/\.\d{3}Z$/, "Z"), duration: m.lengthMins, timezone: "Europe/London",
    agenda: (m.note ?? "").slice(0, 2000),
    settings: { join_before_host: false, waiting_room: true, mute_upon_entry: true },
  };
}

async function zoomCreate(m: MeetingIn, env: Env, f: Fetch): Promise<Made> {
  const token = await zoomToken(env, f);
  const hosts = [...new Set([m.hostEmail, env.ZOOM_HOST_EMAIL, "me"].filter((x): x is string => !!x))];
  let last = "";
  for (const host of hosts) {
    const r = await f(`https://api.zoom.us/v2/users/${encodeURIComponent(host)}/meetings`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(zoomMeetingBody(m)) });
    if (r.status === 404) { last = await errText(r); continue; } // not a user on the account: try the next host
    if (!r.ok) return { ok: false, error: r.status === 401 || r.status === 403 ? "The Hub isn't allowed to make Zoom meetings (check the app's scopes)" : await errText(r) };
    const j = await r.json();
    if (!j.join_url) return { ok: false, error: "Zoom made the meeting but didn't give a link" };
    return { ok: true, joinUrl: j.join_url, id: String(j.id), host };
  }
  return { ok: false, error: `Zoom wouldn't make the meeting${last ? ` (${last})` : ""}` };
}

// ── Make, move, delete ──────────────────────────────────────────────────────

export async function makeOnline(provider: Provider, m: MeetingIn, env: Env = process.env, f: Fetch = fetch): Promise<Made> {
  if (!linksReady(env)[provider]) return { ok: false, error: `${provider === "teams" ? "Teams" : "Zoom"} links aren't set up` };
  try { return provider === "teams" ? await teamsCreate(m, env, f) : await zoomCreate(m, env, f); }
  catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

export async function moveOnline(provider: Provider, id: string, host: string, m: MeetingIn, env: Env = process.env, f: Fetch = fetch): Promise<Done> {
  if (!linksReady(env)[provider]) return { ok: false, error: `${provider === "teams" ? "Teams" : "Zoom"} links aren't set up any more` };
  try {
    const r = provider === "teams"
      ? await f(`${GRAPH}/users/${encodeURIComponent(host)}/events/${encodeURIComponent(id)}`, { method: "PATCH", headers: { Authorization: `Bearer ${await msToken(env, f)}`, "Content-Type": "application/json" }, body: JSON.stringify({ subject: m.title, start: graphTime(m.start), end: graphTime(endOf(m)) }) })
      : await f(`https://api.zoom.us/v2/meetings/${encodeURIComponent(id)}`, { method: "PATCH", headers: { Authorization: `Bearer ${await zoomToken(env, f)}`, "Content-Type": "application/json" }, body: JSON.stringify({ topic: m.title.slice(0, 200), start_time: iso(m.start).replace(/\.\d{3}Z$/, "Z"), duration: m.lengthMins, timezone: "Europe/London" }) });
    return r.ok ? { ok: true } : { ok: false, error: await errText(r) };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

export async function deleteOnline(provider: Provider, id: string, host: string, env: Env = process.env, f: Fetch = fetch): Promise<Done> {
  if (!linksReady(env)[provider]) return { ok: false, error: `${provider === "teams" ? "Teams" : "Zoom"} links aren't set up any more` };
  try {
    const r = provider === "teams"
      ? await f(`${GRAPH}/users/${encodeURIComponent(host)}/events/${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${await msToken(env, f)}` } })
      : await f(`https://api.zoom.us/v2/meetings/${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${await zoomToken(env, f)}` } });
    return r.ok || r.status === 404 ? { ok: true } : { ok: false, error: await errText(r) }; // already gone is fine
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

/** Admin › Hub settings: check a connection without making a meeting (reads, nothing changes). */
export async function checkOnline(provider: Provider, adminEmail: string | null, env: Env = process.env, f: Fetch = fetch): Promise<Done> {
  if (!linksReady(env)[provider]) return { ok: false, error: "Not set up" };
  try {
    if (provider === "zoom") {
      const r = await f("https://api.zoom.us/v2/users/me", { headers: { Authorization: `Bearer ${await zoomToken(env, f)}` } });
      return r.ok ? { ok: true } : { ok: false, error: await errText(r) };
    }
    const host = adminEmail ?? env.TEAMS_HOST_EMAIL;
    if (!host) return { ok: false, error: "No mailbox to check with" };
    const r = await f(`${GRAPH}/users/${encodeURIComponent(host)}/calendar?$select=id`, { headers: { Authorization: `Bearer ${await msToken(env, f)}` } });
    return r.ok ? { ok: true } : { ok: false, error: r.status === 403 ? "The app hasn't been given Calendars.ReadWrite yet" : await errText(r) };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}
