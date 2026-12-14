// Who gets each notification, and how (1 Dec 2026). Each person's choices are NotificationPref rows;
// without a row they get the Hub's default for that kind (Hub Settings → Notifications, starting from
// lib/notifyKinds). Changing a default first gives everyone without a row one holding the old
// default, so the change only affects people added afterwards. Delivery: in the Hub (the bell),
// by email, WhatsApp and Teams (and to Teams channels); those go in the background and never hold up the page.
import { prisma } from "@/lib/prisma";
import { NOTIFY_KINDS, CHANNELS, kindDef, builtInDefault, applyLock, isNotifyKind, type NotifyKind, type KindDefault, type Channels, type KindDef } from "@/lib/notifyKinds";
import { sendEmail, mailConfigured } from "@/lib/mail";
import { whatsappFor } from "@/lib/whatsapp";
import { teamsFor, postToChannels } from "@/lib/teams";
import { allowedPairs } from "@/lib/notifyAccess";
import { sendAppPush } from "@/lib/appPush";

const DEFAULTS_KEY = "notify_defaults";

/** The Hub's current defaults for every kind (built-in, then admins' changes). */
export async function notifyDefaults(): Promise<Record<NotifyKind, KindDefault>> {
  const rows = await prisma.setting.findMany({ where: { key: { in: [DEFAULTS_KEY, "whatsapp_kinds"] } } });
  let saved: Record<string, Partial<KindDefault>> = {};
  try { const v = JSON.parse(rows.find(r => r.key === DEFAULTS_KEY)?.value ?? "{}"); if (v && typeof v === "object") saved = v; } catch { /* built-in */ }
  // Before these settings, admins ticked "send by WhatsApp" per kind (1 Dec): those carry over
  let legacyWa: string[] = [];
  try { const v = JSON.parse(rows.find(r => r.key === "whatsapp_kinds")?.value ?? "[]"); if (Array.isArray(v)) legacyWa = v; } catch { /* none */ }
  const out = {} as Record<NotifyKind, KindDefault>;
  for (const k of NOTIFY_KINDS) {
    const d = builtInDefault(k), s = saved[k.key] ?? {};
    out[k.key] = {
      hub: typeof s.hub === "boolean" ? s.hub : d.hub,
      email: typeof s.email === "boolean" ? s.email : d.email,
      whatsapp: typeof s.whatsapp === "boolean" ? s.whatsapp : (legacyWa.includes(k.key) || d.whatsapp),
      teams: typeof s.teams === "boolean" ? s.teams : d.teams,
      locked: typeof s.locked === "boolean" ? s.locked : d.locked,
    };
  }
  return out;
}

/** Each person's choices for the given kinds: key `${userId}|${kind}`. */
export async function choicesFor(userIds: number[], kinds: NotifyKind[], defaults?: Record<NotifyKind, KindDefault>) {
  const d = defaults ?? await notifyDefaults();
  const rows = userIds.length && kinds.length ? await prisma.notificationPref.findMany({ where: { userId: { in: userIds }, kind: { in: kinds } } }) : [];
  const saved = new Map(rows.map(r => [`${r.userId}|${r.kind}`, r]));
  const out = new Map<string, Channels>();
  for (const u of userIds) for (const k of kinds) {
    const r = saved.get(`${u}|${k}`);
    out.set(`${u}|${k}`, applyLock(r ? { hub: r.hub, email: r.email, whatsapp: r.whatsapp, teams: r.teams } : d[k], d[k]));
  }
  return out;
}

/** Whether these people want the Hub's own fuller email for this kind (build confirmed, serious incident). */
export async function wantsEmail(userIds: number[], kind: NotifyKind) {
  const [c, ok] = await Promise.all([choicesFor(userIds, [kind]), allowedPairs(userIds.map(userId => ({ userId, kind })))]);
  return new Set(userIds.filter(u => ok.has(`${u}|${kind}`) && c.get(`${u}|${kind}`)?.email));
}

export type Delivery = { userId: number; title: string; body?: string | null; link?: string | null; kind?: NotifyKind | null };

const origin = () => process.env.NEXTAUTH_URL ?? "https://hub.production-solutions.group";
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function emailHtml(d: Delivery) {
  const url = d.link ? (d.link.startsWith("http") ? d.link : `${origin()}${d.link}`) : origin();
  return `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1d21;max-width:560px"><p style="font-size:17px;font-weight:bold">${esc(d.title)}</p>${d.body ? `<p>${esc(d.body).replace(/\n/g, "<br>")}</p>` : ""}<p><a href="${esc(url)}" style="display:inline-block;background:#1a1d21;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">Open in the PSG Hub</a></p><p style="color:#5f626a;font-size:12px">You get these emails because of your notification settings. Change them in the Hub under <a href="${esc(origin())}/notifications?tab=settings">My notifications → Settings</a>.</p></div>`;
}

/** Send notifications: in the Hub, by email and by WhatsApp, as each person has chosen. A kind-less
 *  notification goes in the Hub only. */
export async function deliver(items: Delivery[]) {
  const given = items.filter(i => i.userId);
  if (!given.length) return;
  // Teams channels get each notification once (not once per person), if the channel has that kind ticked
  const events = new Map<string, Delivery & { kind: NotifyKind }>();
  for (const i of given) if (i.kind && isNotifyKind(i.kind)) events.set(`${i.kind}|${i.title}|${i.link ?? ""}`, { ...i, kind: i.kind });
  void postToChannels([...events.values()]).catch(e => console.error("[notify] teams channels", e instanceof Error ? e.message : e));

  // Nobody gets a kind for a part of the Hub they can't open (lib/notifyAccess)
  const ok = await allowedPairs(given.filter(i => i.kind).map(i => ({ userId: i.userId, kind: i.kind! })));
  const list = given.filter(i => !i.kind || !isNotifyKind(i.kind) || ok.has(`${i.userId}|${i.kind}`));
  if (!list.length) return;
  const kinds = [...new Set(list.map(i => i.kind).filter((k): k is NotifyKind => !!k && isNotifyKind(k)))];
  const choices = kinds.length ? await choicesFor([...new Set(list.map(i => i.userId))], kinds) : new Map<string, Channels>();
  const pick = (i: Delivery): Channels => (i.kind && choices.get(`${i.userId}|${i.kind}`)) || { hub: true, email: false, whatsapp: false, teams: false };

  // Every one is recorded; one turned off in the Hub is hidden (and read), so the daily reminders
  // still see it was sent and never repeat its email or WhatsApp
  await prisma.notification.createMany({ data: list.map(i => { const off = !pick(i).hub; return { userId: i.userId, title: i.title.slice(0, 200), body: i.body?.slice(0, 1000) ?? null, link: i.link ?? null, kind: i.kind ?? null, hidden: off, read: off }; }) });

  // Phone apps (9 Dec 2026): what shows in the Hub also comes to their phones
  const push = list.filter(i => pick(i).hub);
  if (push.length) void sendAppPush(push).catch(e => console.error("[notify] app push", e instanceof Error ? e.message : e));

  const email = list.filter(i => pick(i).email && i.kind && !kindDef(i.kind)?.ownEmail);
  const wa = list.filter(i => pick(i).whatsapp && i.kind);
  const teams = list.filter(i => pick(i).teams && i.kind);
  if (email.length || wa.length || teams.length) void (async () => {
    if (email.length && mailConfigured()) {
      const people = new Map((await prisma.user.findMany({ where: { id: { in: email.map(i => i.userId) }, deactivatedAt: null }, select: { id: true, email: true } })).map(u => [u.id, u.email]));
      for (const i of email) {
        const to = people.get(i.userId);
        if (to) await sendEmail({ to, subject: i.title.slice(0, 150), html: emailHtml(i) }).catch(e => console.error("[notify] email", e instanceof Error ? e.message : e));
      }
    }
    for (const i of wa) await whatsappFor([i.userId], { kind: i.kind!, title: i.title, body: i.body, link: i.link });
    for (const i of teams) await teamsFor([i.userId], { kind: i.kind!, title: i.title, body: i.body, link: i.link });
  })().catch(e => console.error("[notify]", e instanceof Error ? e.message : e));
}

/** Save someone's choice for one kind (a locked kind stays on in the Hub). */
export async function setChoice(userId: number, kind: NotifyKind, c: Channels) {
  const d = (await notifyDefaults())[kind];
  const v = applyLock(c, d);
  await prisma.notificationPref.upsert({ where: { userId_kind: { userId, kind } }, create: { userId, kind, ...v }, update: v });
  return v;
}

/** Change the Hub's defaults. Everyone already in the Hub who hadn't chosen for a changed kind keeps
 *  what they had (the old default is saved as their choice); only people added later get the new one. */
export async function setDefaults(next: Partial<Record<NotifyKind, Partial<KindDefault>>>) {
  const before = await notifyDefaults();
  const after = { ...before };
  for (const [k, v] of Object.entries(next)) if (isNotifyKind(k) && v) after[k] = { ...before[k], ...pickBools(v) };
  const changed = (Object.keys(after) as NotifyKind[]).filter(k => CHANNELS.some(c => after[k][c] !== before[k][c]));
  if (changed.length) {
    const users = await prisma.user.findMany({ select: { id: true, role: true } });
    for (const k of changed) {
      const def = kindDef(k) as KindDef;
      const audience = users.filter(u => (def.audience === "client") === (u.role === "client"));
      const have = new Set((await prisma.notificationPref.findMany({ where: { kind: k }, select: { userId: true } })).map(r => r.userId));
      const keep = audience.filter(u => !have.has(u.id)).map(u => ({ userId: u.id, kind: k, hub: before[k].hub, email: before[k].email, whatsapp: before[k].whatsapp, teams: before[k].teams }));
      for (let i = 0; i < keep.length; i += 500) await prisma.notificationPref.createMany({ data: keep.slice(i, i + 500) });
    }
  }
  const value = JSON.stringify(after);
  await prisma.setting.upsert({ where: { key: DEFAULTS_KEY }, create: { key: DEFAULTS_KEY, value }, update: { value } });
  return { defaults: after, kept: changed };
}

function pickBools(v: Partial<KindDefault>) {
  const o: Partial<KindDefault> = {};
  for (const c of [...CHANNELS, "locked"] as const) if (typeof v[c] === "boolean") o[c] = v[c];
  return o;
}
