"use client";

// Group H&S stage 6 (10 Dec 2026): toolbox talks. Record one you gave (topic, when, where, the risk
// assessment it covered, who was there); staff with a login sign on their phone that they were there,
// anyone else is ticked as signed on the paper sheet.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import type { ToolboxPage } from "@/lib/hsIncidents";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const field = "text-sm rounded px-2 py-1.5 border w-full";
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const day = (s: string) => new Date(s).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const todayYmd = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());

async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "That didn't work"); return false; }
  return true;
}

export default function ToolboxView({ data, code }: { data: ToolboxPage; code: string | null }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const talks = data.talks.filter(t => !code || t.company.code === code);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm m-0 mr-auto" style={muted}>Short safety briefings on site, and who was there. People with a Hub login sign on their phone; anyone else signs the paper sheet and is ticked here.</p>
        <button type="button" onClick={() => setAdding(true)} className="text-sm font-bold px-3 py-1.5" style={primary}>Record a talk</button>
      </div>
      {talks.length === 0 && <p className="text-sm rounded-xl border px-4 py-6 text-center" style={{ ...card, ...muted }}>No toolbox talks recorded yet.</p>}
      {talks.map(t => {
        const signed = t.attendees.filter(a => a.signedAt).length;
        const mine = t.attendees.find(a => a.userId === data.me.id && !a.signedAt);
        return (
          <section key={t.id} className="rounded-xl border px-4 py-3 space-y-2" style={card} aria-label={t.topic}>
            <div className="flex flex-wrap items-start gap-2">
              <div className="mr-auto">
                <h2 className="text-base font-extrabold text-white m-0">{t.topic}</h2>
                <p className="text-xs m-0 mt-0.5" style={muted}>{[day(t.givenOn), t.place, t.company.name, `given by ${t.givenBy}`].filter(Boolean).join(" · ")}{t.ra && <> · <Link href={`/health-safety/risk-assessments/${t.ra.id}`} className="text-blue-300 hover:underline">{t.ra.ref} {t.ra.title}</Link></>}</p>
              </div>
              <span className="text-xs font-bold px-2 py-0.5" style={signed === t.attendees.length ? { background: "#123B2C", color: "#7FE0A8" } : { background: "#2A2410", color: "#F2C46B" }}>{signed} of {t.attendees.length} signed</span>
            </div>
            {t.notes && <p className="text-sm text-white m-0 whitespace-pre-wrap">{t.notes}</p>}
            {mine && <button type="button" onClick={async () => { if (await send(`/api/hs/toolbox/${t.id}/sign`, "POST")) router.refresh(); }} className="text-sm font-bold px-3 py-1.5" style={primary}>I was there: sign</button>}
            <ul className="list-none p-0 m-0 flex flex-wrap gap-1.5 text-xs">
              {t.attendees.map(a => (
                <li key={a.id} className="px-2 py-1 rounded border flex items-center gap-1.5" style={{ borderColor: "var(--psg-card-border)", color: a.signedAt ? "#7FE0A8" : "var(--psg-muted)" }}>
                  {a.signedAt ? "✓" : "○"} {a.name}{a.via === "paper" ? " (paper)" : ""}
                  {t.manage && !a.userId && <button type="button" className="text-blue-300" onClick={async () => { if (await send(`/api/hs/toolbox/${t.id}`, "PATCH", { paper: a.id })) router.refresh(); }}>{a.signedAt ? "untick" : "signed on paper"}</button>}
                  {t.manage && <button type="button" aria-label={`Take ${a.name} off`} style={muted} onClick={async () => { if (await confirmDialog(`Take ${a.name} off this talk?`) && await send(`/api/hs/toolbox/${t.id}`, "PATCH", { remove: a.id })) router.refresh(); }}>✕</button>}
                </li>
              ))}
            </ul>
            {t.manage && (
              <div className="flex gap-3 text-xs">
                <AddName onAdd={async n => { if (await send(`/api/hs/toolbox/${t.id}`, "PATCH", { addName: n })) router.refresh(); }} />
                <button type="button" style={muted} onClick={async () => { if (await confirmDialog("Delete this talk and its attendance?", { danger: true, confirmLabel: "Delete" }) && await send(`/api/hs/toolbox/${t.id}`, "DELETE")) router.refresh(); }}>Delete</button>
              </div>
            )}
          </section>
        );
      })}
      {adding && <Modal title="Record a toolbox talk" onClose={() => setAdding(false)}><TalkForm data={data} onDone={() => { setAdding(false); router.refresh(); }} /></Modal>}
    </div>
  );
}

function AddName({ onAdd }: { onAdd: (name: string) => Promise<void> }) {
  const [open, setOpen] = useState(false), [name, setName] = useState("");
  if (!open) return <button type="button" className="text-blue-300" onClick={() => setOpen(true)}>+ Add a name</button>;
  return (
    <form className="flex gap-1" onSubmit={async e => { e.preventDefault(); if (name.trim()) { await onAdd(name); setName(""); setOpen(false); } }}>
      <input autoFocus value={name} onChange={e => setName(e.target.value)} maxLength={120} placeholder="Name" aria-label="Name of someone else who was there" className="text-xs rounded px-2 py-1 border" style={fieldStyle} />
      <button type="submit" className="text-blue-300 font-bold">Add</button>
    </form>
  );
}

function TalkForm({ data, onDone }: { data: ToolboxPage; onDone: () => void }) {
  const [companyId, setCompanyId] = useState(String(data.companies[0]?.id ?? ""));
  const [topic, setTopic] = useState(""), [givenOn, setGivenOn] = useState(todayYmd()), [place, setPlace] = useState(""), [notes, setNotes] = useState("");
  const [raId, setRaId] = useState("");
  const [userIds, setUserIds] = useState<number[]>([data.me.id]);
  const [names, setNames] = useState("");
  const [busy, setBusy] = useState(false);
  const code = data.companies.find(c => String(c.id) === companyId)?.code;
  async function save() {
    setBusy(true);
    const ok = await send("/api/hs/toolbox", "POST", { companyId: Number(companyId), topic, givenOn, place, notes, raId: raId ? Number(raId) : null, userIds, names: names.split("\n").map(x => x.trim()).filter(Boolean) });
    setBusy(false);
    if (ok) onDone();
  }
  const L = (label: string, el: React.ReactNode) => <label className="block"><span className="text-xs" style={muted}>{label}</span>{el}</label>;
  return (
    <div className="space-y-3 text-sm">
      {L("Company", <select value={companyId} onChange={e => { setCompanyId(e.target.value); setRaId(""); }} className={field} style={fieldStyle}>{data.companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>)}
      {L("Topic", <input value={topic} onChange={e => setTopic(e.target.value)} maxLength={160} placeholder="e.g. Container stacking: wind limits and banksman signals" className={field} style={fieldStyle} />)}
      <div className="grid grid-cols-2 gap-2">
        {L("Given on", <input type="date" value={givenOn} max={todayYmd()} onChange={e => setGivenOn(e.target.value)} className={field} style={fieldStyle} />)}
        {L("Where", <input value={place} onChange={e => setPlace(e.target.value)} maxLength={120} placeholder="e.g. Cockshute yard" className={field} style={fieldStyle} />)}
      </div>
      {L("Risk assessment it covered (optional)", <select value={raId} onChange={e => setRaId(e.target.value)} className={field} style={fieldStyle}><option value="">None</option>{data.ras.filter(r => r.company === code).map(r => <option key={r.id} value={r.id}>{r.ref} {r.title}</option>)}</select>)}
      {L("Notes", <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} maxLength={2000} className={field} style={fieldStyle} />)}
      <div>
        <span className="text-xs" style={muted}>Staff who were there (they&apos;re asked to sign on their phone)</span>
        <div className="max-h-40 overflow-y-auto border rounded px-2 py-1 mt-1" style={{ borderColor: "var(--psg-card-border)" }}>
          {data.staff.map(s => (
            <label key={s.id} className="flex items-center gap-2 py-0.5 text-white">
              <input type="checkbox" checked={userIds.includes(s.id)} onChange={e => setUserIds(ids => e.target.checked ? [...ids, s.id] : ids.filter(x => x !== s.id))} />{s.name}{s.id === data.me.id ? " (you, signed)" : ""}
            </label>
          ))}
        </div>
      </div>
      {L("Anyone else, one a line (they sign the paper sheet)", <textarea value={names} onChange={e => setNames(e.target.value)} rows={3} className={field} style={fieldStyle} />)}
      <div className="flex justify-end"><button type="button" disabled={busy || !topic.trim() || !companyId} onClick={save} className="text-sm font-bold px-3 py-1.5 disabled:opacity-50" style={primary}>{busy ? "Saving…" : "Save"}</button></div>
    </div>
  );
}
