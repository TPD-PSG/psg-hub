"use client";

// Replacing TeamTrack, stage 2b (7 Dec 2026): steps 3 and 4 of building a job. Pick people for each
// role (the picker shows who does the role, in date, can't work or is busy elsewhere: a warning, never
// a block), set their days, status and hotel, then send as a pencil or confirmed. The sent log shows
// every message; someone saying they can't do it opens their place again.
// Stage 5b: the warning also covers safe working across all their bookings; picking anyway past that
// asks for a reason, and the booking keeps a "Picked anyway" log.
import { useCallback, useEffect, useState } from "react";
import { fmtDate } from "@/lib/format";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { cellKey, type PlanContent } from "@/lib/crewPlanCore";
import { inPack, type InfoPack } from "@/lib/crewInfoPackCore";
import { ratingBadge } from "@/lib/crewRatingCore";
import { LEVELS } from "@/lib/skillsCore";
import { HOTEL, PICK_STATUS, PICK_STATUS_HELP, SETTABLE, roleDays, type Hotel, type PickStatus } from "@/lib/crewPickCore";

type Pick = {
  id: number; roleId: string; crewId: number | null; userId: number | null; name: string; type: string; phone: string | null; email: string | null;
  dayIds: string[]; status: PickStatus; hotel: Hotel; hotelNote: string | null; toldAt: string | null; answer: string | null; answeredAt: string | null; reply: string | null; token: string;
};
type People = {
  picks: Pick[]; places: { roleId: string; dayId: string; needed: number; filled: number; open: number; over: number }[];
  chief: { name: string; phone: string | null } | null;
  needsChief?: boolean;
  messages: { id: number; kind: string; channel: string; to: string | null; subject: string; sentAt: string; by: string | null; who: string | null }[];
  overrides?: { id: number; name: string; role: string; warnings: string[]; reason: string | null; by: string | null; at: string }[];
  pos?: { crewId: number; number: string; status: string; sentBack: string | null }[]; // Send for PO (8 Dec 2026)
  canEdit: boolean;
};
type Candidate = { kind: "crew" | "staff"; id: number; name: string; type: string; discipline: string | null; doesRole: boolean; expired: string[]; cantWork: string[]; busy: { date: string; label: string }[]; picked: boolean; free: boolean; rating?: { avg: number | null; count: number; noRebook?: number } | null; skill?: { level: number; ok: boolean } | null; avail?: { asked: string[]; free: string[] | null; answeredAt: string | null; note: string | null; sentAt: string } | null };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;
const inp = "min-w-0 rounded px-2 py-1 text-sm text-white border";
const CHIP: Record<PickStatus, string> = {
  quote: "bg-white/10 text-gray-200", pencil: "bg-yellow-900/50 text-yellow-300", confirmed: "bg-green-900/50 text-green-300", sheet_sent: "bg-blue-900/50 text-blue-300",
  times_confirmed: "bg-emerald-900/60 text-emerald-200", declined: "bg-red-900/40 text-red-300", released: "bg-white/5 text-gray-400",
};
const TYPE = { freelancer: "Freelancer", crew: "Crew", staff: "Staff" } as Record<string, string>;
const CHANNEL: Record<string, string> = { email: "by email", hub: "in the Hub", "email+hub": "by email and in the Hub", none: "not reached by email or the Hub: send them their link yourself" };
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

async function call(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
}

function Picker({ planId, roleId, onPicked, onClose }: { planId: number; roleId: string; onPicked: (p: People) => void; onClose: () => void }) {
  const [list, setList] = useState<{ role: string; days: string[]; people: Candidate[]; needs?: { skill: string; min: number } | null } | null>(null);
  const [q, setQ] = useState("");
  const [onlyGood, setOnlyGood] = useState(true);
  const [warn, setWarn] = useState<{ c: Candidate; text: string; safety: boolean; skill?: boolean } | null>(null);
  // Skill ratings part B: people a named person has chosen to book below the role's level in this picker
  const [skillOk, setSkillOk] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  // Availability checks (8 Dec 2026): tick people and ask if they're free on the role's days
  const [asking, setAsking] = useState<Set<number>>(new Set());
  const [askNote, setAskNote] = useState("");
  const [askBusy, setAskBusy] = useState(false);
  const [askDone, setAskDone] = useState("");
  async function askFree() {
    setAskBusy(true); setError(""); setAskDone("");
    const r = await call(`/api/crew/plans/${planId}/availability`, "POST", { roleId, crewIds: [...asking], note: askNote });
    setAskBusy(false);
    if (!r.ok) return setError(r.data.error ?? "That didn't send");
    const asked = (r.data.asked ?? []) as { name: string; channel: string }[];
    const missed = asked.filter(a => a.channel === "none").map(a => a.name);
    setAskDone(`Asked ${asked.length} ${asked.length === 1 ? "person" : "people"}${missed.length ? `. Not reached (no email or Hub login): ${missed.join(", ")}` : ""}.`);
    setAsking(new Set()); setAskNote("");
    const asks = (r.data.asks ?? {}) as Record<string, Candidate["avail"]>;
    setList(l => l && { ...l, people: l.people.map(x => (x.kind === "crew" && asks[x.id] ? { ...x, avail: asks[x.id] } : x)) });
  }
  const availBadge = (a: NonNullable<Candidate["avail"]>) => {
    if (a.free == null) return <span className="px-1.5 rounded bg-sky-900/50 text-sky-300" title={`Asked ${fmtDate(a.sentAt)}`}>Asked, no answer yet</span>;
    if (!a.free.length) return <span className="px-1.5 rounded bg-red-900/40 text-red-300" title={a.note ?? undefined}>Said they can&apos;t do any{a.note ? " ✎" : ""}</span>;
    const all = a.free.length === a.asked.length;
    return <span className="px-1.5 rounded bg-green-900/50 text-green-300" title={a.note ?? undefined}>{all ? "Said free all days" : `Said free ${a.free.map(day).join(", ")}`}{a.note ? " ✎" : ""}</span>;
  };
  useEffect(() => {
    fetch(`/api/crew/plans/${planId}/candidates?roleId=${encodeURIComponent(roleId)}`).then(r => r.json()).then(d => (d.people ? setList(d) : setError(d.error ?? "Couldn't load the list"))).catch(() => setError("Couldn't reach the Hub"));
  }, [planId, roleId]);
  async function pick(c: Candidate, confirmClash = false, overSkill = skillOk.has(`${c.kind}${c.id}`)) {
    setError("");
    const r = await call(`/api/crew/plans/${planId}/people`, "POST", { roleId, ...(c.kind === "crew" ? { crewId: c.id } : { userId: c.id }), confirmClash, overrideSkill: overSkill, reason: confirmClash || overSkill ? reason : undefined });
    if (r.data.ticketBlock) { setWarn(null); return setError(r.data.error); }
    if (r.data.skillBlock) {
      if (r.status === 409 && r.data.canOverride) { if (!overSkill) setReason(""); return setWarn({ c, text: r.data.error, safety: true, skill: true }); }
      setWarn(null);
      return setError(`${c.name}: ${r.data.error}`);
    }
    if (r.status === 409 && r.data.clash) { if (!overSkill) setReason(""); return setWarn({ c, text: r.data.error, safety: overSkill || (Array.isArray(r.data.safety) && r.data.safety.length > 0) }); }
    if (!r.ok) return setError(r.data.error ?? "That didn't work");
    setWarn(null); setReason(""); setSkillOk(new Set()); onPicked(r.data);
    setList(l => l && { ...l, people: l.people.map(x => (x.kind === c.kind && x.id === c.id ? { ...x, picked: true } : x)) });
  }
  const shown = (list?.people ?? []).filter(c => (!q || c.name.toLowerCase().includes(q.toLowerCase()) || (c.discipline ?? "").toLowerCase().includes(q.toLowerCase())) && (!onlyGood || q || ((list?.needs ? c.skill?.ok !== false : c.doesRole) && !c.picked)));
  return (
    <div className="rounded border p-3 space-y-2" style={{ ...field }}>
      <div className="flex flex-wrap items-center gap-2">
        <strong className="text-white text-sm">Pick for {list?.role ?? "…"}</strong>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search names or departments" aria-label="Search" className={`${inp} flex-1 min-w-[10rem]`} style={field} />
        <label className="text-xs flex items-center gap-1" style={muted}><input type="checkbox" checked={onlyGood} onChange={e => setOnlyGood(e.target.checked)} /> Only people who do this role</label>
        <button onClick={onClose} className="text-xs" style={muted}>Close</button>
      </div>
      {list?.needs && <p className="text-xs m-0 text-amber-300">Needs {list.needs.skill}, {LEVELS[list.needs.min]} or above. People rated lower can&apos;t be booked unless someone named on the Skills list books them anyway, with a reason.</p>}
      {list && list.days.length > 0 && <p className="text-xs m-0" style={muted}>Checked against {list.days.map(day).join(", ")}. People with no clashes who do the role come first. <strong>No clashes</strong> only means nothing in the Hub has them busy: tick people and press <strong>Ask if free</strong> to hear it from them.</p>}
      {asking.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded border p-2" style={{ borderColor: "var(--psg-card-border)" }}>
          <input value={askNote} onChange={e => setAskNote(e.target.value)} maxLength={500} placeholder="Note for them (optional)" aria-label="Note for the people asked" className={`${inp} flex-1 min-w-[10rem]`} style={field} />
          <button disabled={askBusy} onClick={askFree} className="px-3 py-1 rounded text-sm text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{askBusy ? "Asking…" : `Ask if free (${asking.size})`}</button>
          <button onClick={() => setAsking(new Set())} className="text-xs" style={muted}>Clear</button>
        </div>
      )}
      {askDone && <p role="status" className="text-xs m-0 text-green-300">{askDone}</p>}
      {error && <p role="alert" className="text-sm text-red-300 m-0">{error}</p>}
      {warn && (
        <div role="alert" className="rounded border p-2 text-sm space-y-2" style={{ borderColor: "rgba(234,179,8,0.6)", backgroundColor: "rgba(234,179,8,0.08)" }}>
          <p className="m-0 text-yellow-100"><strong>{warn.c.name}</strong>: {warn.text.replace(/^They /, "")}</p>
          {warn.safety && <label className="block text-xs" style={muted}>Why you&apos;re picking them anyway (kept on the booking)
            <input value={reason} onChange={e => setReason(e.target.value)} maxLength={300} placeholder="e.g. they asked for the extra day; short day before" className={`${inp} w-full mt-1`} style={field} /></label>}
          <div className="flex gap-3"><button disabled={warn.skill && !reason.trim()} onClick={() => {
            if (warn.skill) { const key = `${warn.c.kind}${warn.c.id}`; setSkillOk(x => new Set(x).add(key)); pick(warn.c, false, true); }
            else pick(warn.c, true);
          }} className="px-3 py-1 rounded text-sm text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{warn.skill ? "Book below level" : "Pick anyway"}</button><button onClick={() => setWarn(null)} className="text-sm" style={muted}>Don&apos;t</button></div>
        </div>
      )}
      {!list && !error && <p className="text-sm m-0" style={muted}>Loading…</p>}
      <ul className="m-0 p-0 list-none max-h-80 overflow-y-auto divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
        {shown.slice(0, 150).map(c => (
          <li key={`${c.kind}${c.id}`} className="py-2 flex flex-wrap items-center gap-2 justify-between" style={{ borderColor: "var(--psg-card-border)" }}>
            <div className="min-w-0 flex items-start gap-2">
              {c.kind === "crew" && !c.picked ? <input type="checkbox" className="mt-1" checked={asking.has(c.id)} onChange={() => setAsking(x => { const n = new Set(x); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })} aria-label={`Ask ${c.name} if they're free`} title="Tick to ask if they're free" /> : <span className="w-[13px] shrink-0" />}
              <div className="min-w-0">
              <span className="text-white text-sm font-semibold">{c.name}</span> <span className="text-xs" style={muted}>{TYPE[c.type] ?? c.type}{c.discipline ? ` · ${c.discipline}` : ""}</span>
              <div className="flex flex-wrap gap-1 mt-1 text-[11px]">
                {c.avail && availBadge(c.avail)}
                {c.free && !(c.avail?.free && !c.avail.free.length) ? <span className="px-1.5 rounded bg-green-900/50 text-green-300" title="Nothing in the Hub clashes on these days: no other booking, show or blocked-out day. It doesn't mean they've said yes; Ask if free to check.">No clashes</span> : null}
                {c.rating?.avg != null && <span className="px-1.5 rounded bg-white/10 text-yellow-300" title="Average rating">{ratingBadge(c.rating.avg, c.rating.count)}</span>}
                {!!c.rating?.noRebook && <span className="px-1.5 rounded bg-red-900/50 text-red-300" title="A show's close-down said not to book them again: see their profile">⚠ Don&apos;t book ({c.rating.noRebook})</span>}
                {c.skill && list?.needs && (c.skill.ok
                  ? <span className="px-1.5 rounded bg-green-900/50 text-green-300">{list.needs.skill}: {LEVELS[c.skill.level]}</span>
                  : <span className="px-1.5 rounded bg-red-900/50 text-red-300">Below level: {LEVELS[c.skill.level]} at {list.needs.skill}</span>)}
                {!c.doesRole && !list?.needs && <span className="px-1.5 rounded bg-white/10 text-gray-300">Not their usual role</span>}
                {c.expired.map(x => <span key={x} className="px-1.5 rounded bg-red-900/40 text-red-300">Out of date: {x}</span>)}
                {c.cantWork.length > 0 && <span className="px-1.5 rounded bg-red-900/40 text-red-300">Can&apos;t work {c.cantWork.map(day).join(", ")}</span>}
                {[...new Set(c.busy.map(b => b.label))].map(l => <span key={l} className="px-1.5 rounded bg-yellow-900/50 text-yellow-300">On {l} ({c.busy.filter(b => b.label === l).map(b => day(b.date)).join(", ")})</span>)}
              </div>
              </div>
            </div>
            {c.picked ? <span className="text-xs" style={muted}>Picked</span> : <button onClick={() => pick(c)} className="px-3 py-1 rounded text-sm text-white border" style={{ borderColor: "var(--psg-card-border)" }}>Pick</button>}
          </li>
        ))}
        {list && !shown.length && <li className="py-2 text-sm" style={muted}>No one matches{onlyGood ? ": untick “Only people who do this role” to see everyone" : ""}.</li>}
      </ul>
    </div>
  );
}

export default function PickPeople({ planId, content, dirty, cancelled }: { planId: number; content: PlanContent; dirty: boolean; cancelled: boolean }) {
  const [data, setData] = useState<People | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [ticked, setTicked] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const [packTicked, setPackTicked] = useState<number[]>([]);
  const [packBusy, setPackBusy] = useState<"" | "download" | "send">("");
  const load = useCallback(() => { fetch(`/api/crew/plans/${planId}/people`).then(r => (r.ok ? r.json() : null)).then(d => d && setData(d)).catch(() => {}); }, [planId]);
  useEffect(load, [load]);

  if (!data) return <section aria-label="Pick people" className="rounded-lg border p-4" style={card}><p className="text-sm m-0" style={muted}>Loading the people…</p></section>;
  const edit = data.canEdit;
  const keep = (d: People) => setData(prev => ({ ...d, overrides: d.overrides ?? prev?.overrides, canEdit: prev?.canEdit ?? d.canEdit }));

  async function update(k: Pick, body: Record<string, unknown>) {
    setError(""); setNote("");
    const r = await call(`/api/crew/plans/${planId}/people/${k.id}`, "PUT", body);
    if (!r.ok) return setError(r.data.error ?? "That didn't save");
    keep(r.data);
    if (body.status === "released" && k.toldAt) setNote(`${k.name} has been told they're not needed.`);
  }
  async function copyLink(k: Pick) {
    const url = `${window.location.origin}/crew-booking/${k.token}`;
    try { await navigator.clipboard.writeText(url); setCopied(k.id); setTimeout(() => setCopied(null), 2000); } catch { await alertDialog(`Their link:\n${url}`); }
  }
  async function remove(k: Pick) {
    setError("");
    const r = await call(`/api/crew/plans/${planId}/people/${k.id}`, "DELETE");
    if (!r.ok) return setError(r.data.error ?? "That didn't work");
    keep(r.data);
  }
  // Send for PO (8 Dec 2026): a freelancer's PO goes to Finance; once approved they're ready to confirm
  const poOf = (k: Pick) => (k.type === "freelancer" && k.crewId ? data?.pos?.find(x => x.crewId === k.crewId) ?? null : null);
  const poApproved = (k: Pick) => ["approved", "ordered", "delivered"].includes(poOf(k)?.status ?? "");
  function poBadge(k: Pick) {
    const po = poOf(k);
    if (!po) return null;
    if (po.status === "awaiting_approval") return <span className="px-1.5 rounded text-[11px] bg-sky-900/50 text-sky-300" title={po.number}>PO waiting for Finance</span>;
    if (po.status === "draft") return <span className="px-1.5 rounded text-[11px] bg-red-900/40 text-red-300" title={po.sentBack ?? undefined}>PO sent back{po.sentBack ? `: ${po.sentBack}` : ""}</span>;
    return <span className="px-1.5 rounded text-[11px] bg-green-900/50 text-green-300" title={po.number}>{["confirmed", "sheet_sent", "times_confirmed"].includes(k.status) ? `PO ${po.number} approved` : "PO approved: ready to confirm"}</span>;
  }
  async function sendForPo() {
    setBusy(true); setError(""); setNote("");
    const r = await call(`/api/crew/plans/${planId}/po-request`, "POST", { pickIds: ticked });
    setBusy(false);
    if (!r.ok) return setError(r.data.error ?? "That didn't send");
    keep(r.data); setTicked([]);
    setNote(`${r.data.sent} PO${r.data.sent === 1 ? "" : "s"} sent to Finance to approve.${r.data.approved ? ` ${r.data.approved} already approved.` : ""}${r.data.noRate ? ` ${r.data.noRate} couldn't be raised: no rate for their role yet (add one on Rates and IR35).` : ""}${r.data.skipped.length ? ` Not sent: ${r.data.skipped.join(", ")} (freelancers only).` : ""}`);
  }
  async function send(as: "pencil" | "confirmed") {
    if (as === "confirmed") {
      const noPo = (data?.picks ?? []).filter(k => ticked.includes(k.id) && k.type === "freelancer" && !poApproved(k)).map(k => k.name);
      if (noPo.length && !(await confirmDialog(`${noPo.join(", ")} ${noPo.length === 1 ? "has" : "have"} no approved PO yet. Confirm anyway? A PO goes to Finance to approve.`, { confirmLabel: "Confirm anyway" }))) return;
    }
    setBusy(true); setError(""); setNote("");
    const r = await call(`/api/crew/plans/${planId}/send`, "POST", { as, pickIds: ticked });
    setBusy(false);
    if (!r.ok) return setError(r.data.error ?? "That didn't send");
    keep(r.data); setTicked([]);
    const none = (r.data.sent as { channel: string }[]).filter(s => s.channel === "none").length;
    setNote(`Sent to ${r.data.sent.length} as ${as === "pencil" ? "a pencil" : "confirmed"}.${r.data.skipped.length ? ` Not sent to ${r.data.skipped.join(", ")} (already further on).` : ""}${r.data.belowLevel?.length ? ` Not sent to ${r.data.belowLevel.join(", ")}: now rated below the role's skill level.` : ""}${r.data.noTicket?.length ? ` Not sent to ${r.data.noTicket.join(", ")}: a ticket the role needs is missing or runs out before the last day.` : ""}${none ? ` ${none} couldn't be reached by email or the Hub: use Copy link to send it yourself.` : ""}`);
  }

  async function getPack(): Promise<InfoPack | null> {
    const r = await call(`/api/crew/plans/${planId}/pack`, "GET");
    if (!r.ok) { setError(r.data.error ?? "Couldn't get the info pack"); return null; }
    return r.data as InfoPack;
  }
  async function downloadPack() {
    setPackBusy("download"); setError(""); setNote("");
    try {
      const pack = await getPack();
      if (pack) await (await import("@/lib/crewInfoPackPdf")).downloadInfoPack(pack);
    } catch { setError("Couldn't make the info pack"); }
    setPackBusy("");
  }
  async function sendPack() {
    setPackBusy("send"); setError(""); setNote("");
    try {
      const pack = await getPack();
      if (!pack) return;
      const pdf = (await (await import("@/lib/crewInfoPackPdf")).makeInfoPackPDF(pack)).output("datauristring");
      const r = await call(`/api/crew/plans/${planId}/pack`, "POST", { pickIds: packTicked, pdf });
      if (!r.ok) return setError(r.data.error ?? "That didn't send");
      keep(r.data); setPackTicked([]);
      const none = (r.data.sent as { channel: string }[]).filter(s => s.channel === "none").length;
      setNote(`Info pack sent to ${r.data.sent.length}.${r.data.skipped.length ? ` Not sent to ${r.data.skipped.join(", ")} (not booked yet).` : ""}${none ? ` ${none} couldn't be reached by email or the Hub: download the pack and send it with their link yourself.` : ""}`);
    } catch { setError("Couldn't make the info pack"); }
    finally { setPackBusy(""); }
  }

  const roles = content.roles.filter(r => roleDays(content, r.id).length || data.picks.some(k => k.roleId === r.id));
  const sendable = data.picks.filter(k => ["quote", "pencil", "confirmed"].includes(k.status));
  const open = data.places.filter(p => p.open > 0);
  const packable = data.picks.filter(k => inPack(k.status));

  return (
    <>
      <section id="people" aria-label="Pick people" className="rounded-lg border p-4 space-y-3 min-w-0" style={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-white font-semibold m-0">3 · Pick people</h2>
          <p className="text-xs m-0" style={muted}>
            {data.needsChief !== false && <>Crew chief: {data.chief ? <span className="text-white">{data.chief.name}{data.chief.phone ? ` · ${data.chief.phone}` : ""}</span> : <span className="text-yellow-300">not picked yet</span>}{" · "}</>}
            {open.length ? <span className="text-yellow-300">{open.reduce((s, p) => s + p.open, 0)} places open</span> : "every place filled"}
          </p>
        </div>
        {dirty && <p className="text-xs m-0 text-yellow-300">Save the plan first: people are picked for the saved roles and days.</p>}
        {error && <p role="alert" className="text-sm text-red-300 m-0">{error}</p>}
        {roles.length === 0 && <p className="text-sm m-0" style={muted}>Add people to the plan above, then pick who fills each place.</p>}
        {roles.map(r => {
          const rDays = roleDays(content, r.id);
          const picks = data.picks.filter(k => k.roleId === r.id);
          const rp = data.places.filter(p => p.roleId === r.id);
          const openDays = rp.filter(p => p.open > 0);
          return (
            <div key={r.id} className="rounded border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm">
                  <strong className="text-white">{r.role}</strong> <span className="text-xs" style={muted}>{TYPE[r.type]}</span>
                  <span className="text-xs ml-2" style={muted}>{openDays.length ? openDays.map(p => { const d = content.days.find(x => x.id === p.dayId); return `${p.open} open ${d?.date ? day(d.date) : d?.label ?? ""}`; }).join(", ") : rDays.length ? "filled" : "no days on the plan"}</span>
                </div>
                {edit && !dirty && !cancelled && rDays.length > 0 && <button onClick={() => setPicking(picking === r.id ? null : r.id)} className="px-3 py-1 rounded text-sm text-white" style={{ backgroundColor: "var(--psg-blue)" }}>+ Pick</button>}
              </div>
              {picking === r.id && <Picker planId={planId} roleId={r.id} onPicked={keep} onClose={() => setPicking(null)} />}
              {picks.length > 0 && (
                <ul className="m-0 p-0 list-none space-y-2">
                  {picks.map(k => (
                    <li key={k.id} className={`rounded p-2 space-y-1 ${["declined", "released"].includes(k.status) ? "opacity-60" : ""}`} style={{ backgroundColor: "var(--psg-dark-bg)" }}>
                      <div className="flex flex-wrap items-center gap-2 justify-between">
                        <span className="text-sm text-white font-semibold">{k.name} <span className="text-xs font-normal" style={muted}>{TYPE[k.type]}</span></span>
                        <span className="flex flex-wrap items-center gap-2">
                          {k.answer === "accepted" && !["declined", "released"].includes(k.status) && <span className="text-xs text-green-300">✓ accepted</span>}
                          {edit ? (
                            <select aria-label={`${k.name}'s status`} value={k.status} onChange={e => update(k, { status: e.target.value })} className={`${inp} text-xs`} style={field} title={PICK_STATUS_HELP[k.status]}>
                              {SETTABLE.map(s => <option key={s} value={s}>{PICK_STATUS[s]}</option>)}
                            </select>
                          ) : <span className={`text-xs px-2 py-0.5 rounded ${CHIP[k.status]}`}>{PICK_STATUS[k.status]}</span>}
                          {edit && !k.toldAt && <button onClick={() => remove(k)} className="text-xs text-red-400">Remove</button>}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {rDays.map(id => {
                          const d = content.days.find(x => x.id === id)!;
                          const on = k.dayIds.includes(id);
                          return (
                            <button key={id} disabled={!edit} aria-pressed={on} onClick={() => update(k, { dayIds: on ? k.dayIds.filter(x => x !== id) : [...k.dayIds, id] })}
                              className={`text-[11px] px-1.5 py-0.5 rounded border ${on ? "text-white" : ""}`} style={on ? { borderColor: "#93c5fd", backgroundColor: "rgba(59,130,246,0.2)" } : { ...muted, borderColor: "var(--psg-card-border)" }}
                              title={content.cells[cellKey(r.id, id)]?.call ? `Call ${content.cells[cellKey(r.id, id)]!.call}` : undefined}>
                              {d.date ? day(d.date) : d.label || "Day"}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs" style={muted}>
                        <label className="flex items-center gap-1">Hotel
                          <select value={k.hotel} disabled={!edit} onChange={e => update(k, { hotel: e.target.value })} className={`${inp} text-xs`} style={field}>
                            {Object.entries(HOTEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                          </select>
                        </label>
                        {(k.hotel === "booked" || k.hotelNote) && <input defaultValue={k.hotelNote ?? ""} disabled={!edit} maxLength={300} placeholder="Hotel name, nights" aria-label={`${k.name}'s hotel`} onBlur={e => e.target.value !== (k.hotelNote ?? "") && update(k, { hotelNote: e.target.value })} className={`${inp} text-xs flex-1 min-w-[8rem]`} style={field} />}
                        {k.toldAt && <span>Told {fmtDate(k.toldAt)}</span>}
                        {k.toldAt && <button onClick={() => copyLink(k)} className="underline">{copied === k.id ? "Link copied" : "Copy link"}</button>}
                        {k.reply && <span className="text-yellow-200">“{k.reply}”</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
        <p className="text-xs m-0" style={muted}>Hotels start as freelancers booked, crew none, staff their own; change anyone. If someone says they can&apos;t do it, their place opens again and the PM is told.</p>
      </section>

      <section aria-label="Send" className="rounded-lg border p-4 space-y-3 min-w-0" style={card}>
        <h2 className="text-white font-semibold m-0">4 · Send</h2>
        {note && <p role="status" className="text-sm text-green-300 m-0">{note}</p>}
        {cancelled ? <p className="text-sm m-0" style={muted}>This booking is cancelled.</p> : sendable.length === 0 ? <p className="text-sm m-0" style={muted}>Pick people first. Each gets an email with their own link (and a notification if they have a Hub login) to accept or say they can&apos;t.</p> : (
          <>
            <ul className="m-0 p-0 list-none space-y-1">
              {sendable.map(k => (
                <li key={k.id}>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" disabled={!edit} checked={ticked.includes(k.id)} onChange={e => setTicked(t => (e.target.checked ? [...t, k.id] : t.filter(x => x !== k.id)))} />
                    <span className="text-white">{k.name}</span>
                    <span className="text-xs" style={muted}>{content.roles.find(r => r.id === k.roleId)?.role} · {PICK_STATUS[k.status]}{k.type === "freelancer" ? " · freelancer" : ""}{!k.email ? " · no email" : ""}</span>
                    {poBadge(k)}
                  </label>
                </li>
              ))}
            </ul>
            {edit && (
              <div className="flex flex-wrap gap-2 items-center">
                <button onClick={() => setTicked(sendable.map(k => k.id))} className="text-xs" style={muted}>Tick all</button>
                <button disabled={busy || !ticked.length || dirty} onClick={() => send("pencil")} className="px-3 py-2 rounded text-sm border text-white disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)" }}>Send as pencil (hold the dates)</button>
                <button disabled={busy || dirty || !(data?.picks ?? []).some(k => ticked.includes(k.id) && k.type === "freelancer")} onClick={sendForPo} title="Ask Finance to approve a PO for the ticked freelancers before you confirm them" className="px-3 py-2 rounded text-sm border text-white disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)" }}>Send for PO</button>
                <button disabled={busy || !ticked.length || dirty} onClick={() => send("confirmed")} className="px-3 py-2 rounded text-sm font-semibold text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Sending…" : "Send as confirmed"}</button>
              </div>
            )}
          </>
        )}
        {!cancelled && (
          <div className="space-y-2 border-t pt-3" style={{ borderColor: "var(--psg-card-border)" }}>
            <h3 className="text-sm text-white font-semibold m-0">Crew info pack</h3>
            <p className="text-xs m-0" style={muted}>One A4 PDF for the whole job: where, who to ask, the schedule, who&apos;s on it, hotels and kit. No rates, emails or crew phone numbers (only the crew chief&apos;s and the PM&apos;s). Sending it moves people from Confirmed to Sheet sent; it&apos;s also on their link once they&apos;re booked.</p>
            {packable.length > 0 && (
              <ul className="m-0 p-0 list-none space-y-1">
                {packable.map(k => (
                  <li key={k.id}>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" disabled={!edit} checked={packTicked.includes(k.id)} onChange={e => setPackTicked(t => (e.target.checked ? [...t, k.id] : t.filter(x => x !== k.id)))} />
                      <span className="text-white">{k.name}</span>
                      <span className="text-xs" style={muted}>{content.roles.find(r => r.id === k.roleId)?.role} · {PICK_STATUS[k.status]}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2 items-center">
              <button disabled={!!packBusy || dirty} onClick={downloadPack} className="px-3 py-2 rounded text-sm border text-white disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)" }}>{packBusy === "download" ? "Making it…" : "Download info pack"}</button>
              {edit && packable.length > 0 && (
                <>
                  <button onClick={() => setPackTicked(packable.map(k => k.id))} className="text-xs" style={muted}>Tick all</button>
                  <button disabled={!!packBusy || !packTicked.length || dirty} onClick={sendPack} className="px-3 py-2 rounded text-sm font-semibold text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{packBusy === "send" ? "Sending…" : "Send info pack"}</button>
                </>
              )}
            </div>
            {packable.length === 0 && <p className="text-xs m-0" style={muted}>Once people are confirmed you can send it to them.</p>}
            {dirty && <p className="text-xs m-0" style={muted}>Save your changes first, so the pack has the latest.</p>}
          </div>
        )}
        {(data.overrides?.length ?? 0) > 0 && (
          <div>
            <h3 className="text-sm text-white font-semibold m-0 mb-1">Picked anyway</h3>
            <p className="text-xs m-0 mb-1" style={muted}>People picked despite a safe-working warning, and why.</p>
            <ul className="m-0 p-0 list-none text-xs space-y-1 max-h-60 overflow-y-auto">
              {data.overrides!.map(o => (
                <li key={o.id}><span style={muted}>{new Date(o.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span> <span className="text-white">{o.name}, {o.role}</span> <span className="text-yellow-200">{o.warnings.join("; ")}</span> <span style={muted}>· {o.reason ? `“${o.reason}”` : "no reason given"}{o.by ? ` · by ${o.by}` : ""}</span></li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <h3 className="text-sm text-white font-semibold m-0 mb-1">Sent log</h3>
          {data.messages.length === 0 ? <p className="text-xs m-0" style={muted}>Nothing sent yet.</p> : (
            <ul className="m-0 p-0 list-none text-xs space-y-1 max-h-60 overflow-y-auto">
              {data.messages.map(m => (
                <li key={m.id}><span style={muted}>{new Date(m.sentAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span> <span className="text-white">{m.subject}</span> <span style={muted}>{m.kind === "accepted" || m.kind === "declined" || m.kind === "availability_answer" ? "" : `to ${m.to ?? m.who ?? "them"} ${CHANNEL[m.channel] ?? ""}`}{m.by ? ` · by ${m.by}` : ""}</span></li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
