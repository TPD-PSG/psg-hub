"use client";
// Marketing › Competitors, PR & bids: awards (stage 3d-3, 6 Dec 2026). Track the awards to enter and
// their deadlines; the bot drafts the entry from Hub facts only (the case studies chosen, our review
// and follower figures, facts typed in); the brand's approver approves it; it's made into a PDF; and
// someone enters it on the organiser's site (the Hub never submits). Reminders 14, 7 and 2 days out.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { awardStatus, deadlineLabel, words } from "@/lib/marketingAwardsCore";
import { card, inp, inpStyle, muted } from "./marketingTypes";

type Answer = { question: string; answer: string };
type Award = { id: number; brandId: number; name: string; category: string | null; organiser: string | null; url: string | null; deadline: string | null; questions: string | null; facts: string | null; caseStudyIds: number[]; entry: Answer[]; gaps: string[]; status: string; approvedAt: string | null; enteredAt: string | null; notes: string | null; brand: { name: string }; approvedBy: { name: string } | null };
type Data = { awards: Award[]; brands: { id: number; name: string; approves: boolean }[]; caseStudies: { id: number; title: string; sectors: string | null; year: number | null }[]; aiReady: boolean };
type Form = { id?: number; brandId: string; name: string; category: string; organiser: string; url: string; deadline: string; questions: string; facts: string; caseStudyIds: number[]; notes: string };

const send = (url: string, method: string, body?: unknown) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const toLocal = (s: string | null) => { if (!s) return ""; const d = new Date(s); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const btn = "px-3 py-1.5 text-white font-medium disabled:opacity-50";
const blue = { backgroundColor: "var(--psg-blue)" };
const OPEN = ["idea", "drafting", "approved"];

export default function AwardsPanel() {
  const [d, setD] = useState<Data | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [entry, setEntry] = useState<Answer[] | null>(null);
  const [showPast, setShowPast] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/marketing/awards");
    if (r.ok) setD(await r.json());
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server on open
  useEffect(() => { load(); }, [load]);

  async function call(p: Promise<Response>, fail: string): Promise<Record<string, unknown> | null> {
    setBusy(true);
    const r = await p;
    setBusy(false);
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(x.error ?? fail); return null; }
    await load();
    return x;
  }
  const body = (f: Form) => ({ brandId: Number(f.brandId), name: f.name, category: f.category, organiser: f.organiser, url: f.url || null, deadline: f.deadline ? new Date(f.deadline).toISOString() : null, questions: f.questions, facts: f.facts, caseStudyIds: f.caseStudyIds, notes: f.notes });
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const x = await call(send(form.id ? `/api/marketing/awards/${form.id}` : "/api/marketing/awards", form.id ? "PUT" : "POST", body(form)), "Couldn't save it");
    if (x) { setForm(null); setOpenId(x.id as number); setEntry(null); }
  }
  async function act(a: Award, action: string, extra: Record<string, unknown> = {}) {
    if (action === "draft" && a.entry.length && !(await confirmDialog("Redraft the whole entry? What's written now is replaced."))) return;
    if (action === "approve" && !(await confirmDialog(`Approve the entry for ${a.name}? Someone then enters it on the organiser's site.`))) return;
    if (await call(send(`/api/marketing/awards/${a.id}`, "PATCH", { action, ...extra }), "Couldn't do that")) setEntry(null);
  }
  async function saveEntry(a: Award) {
    if (!entry) return;
    const f = toForm(a);
    if (a.status === "approved" && !(await confirmDialog("It's approved: changing it sends it back to be approved again. Save?"))) return;
    if (await call(send(`/api/marketing/awards/${a.id}`, "PUT", { ...body(f), entry }), "Couldn't save the entry")) setEntry(null);
  }
  async function remove(a: Award) {
    if (!(await confirmDialog(`Remove ${a.name}?`))) return;
    if (await call(send(`/api/marketing/awards/${a.id}`, "DELETE"), "Couldn't remove it")) setOpenId(null);
  }
  const toForm = (a: Award): Form => ({ id: a.id, brandId: String(a.brandId), name: a.name, category: a.category ?? "", organiser: a.organiser ?? "", url: a.url ?? "", deadline: toLocal(a.deadline), questions: a.questions ?? "", facts: a.facts ?? "", caseStudyIds: a.caseStudyIds, notes: a.notes ?? "" });

  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm(f => (f ? { ...f, [k]: e.target.value } : f));
  const now = new Date();
  const current = d.awards.filter(a => OPEN.includes(a.status) && (!a.deadline || new Date(a.deadline) >= now));
  const past = d.awards.filter(a => !current.includes(a));
  const open = d.awards.find(a => a.id === openId) ?? null;
  const editing = open && entry ? entry : open?.entry ?? [];
  const approves = (a: Award) => d.brands.find(b => b.id === a.brandId)?.approves;

  const row = (a: Award) => {
    const st = awardStatus(a.status);
    const soon = a.deadline && OPEN.includes(a.status) && new Date(a.deadline).getTime() - now.getTime() < 7 * 86400e3;
    return (
      <tr key={a.id} className="border-t cursor-pointer hover:bg-white/5" style={{ borderColor: "var(--psg-border)" }} onClick={() => { setOpenId(a.id === openId ? null : a.id); setEntry(null); setForm(null); }}>
        <td className="p-2 text-white">{a.name}{a.category ? <span style={muted}> · {a.category}</span> : null}</td>
        <td className="p-2 text-white">{a.brand.name}</td>
        <td className="p-2"><span style={{ color: st.color }}>{st.label}</span></td>
        <td className={`p-2 ${soon ? "text-amber-400" : ""}`} style={soon ? undefined : muted}>{a.deadline ? `${day(a.deadline)} · ${OPEN.includes(a.status) ? deadlineLabel(a.deadline, now) : ""}` : "—"}</td>
      </tr>
    );
  };

  return (
    <section className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Awards</h2>
          <p style={muted}>The bot drafts each entry from Hub facts only; the brand&apos;s approver approves it; you enter it on the organiser&apos;s site. Reminders come 14, 7 and 2 days before the deadline.</p>
        </div>
        <button onClick={() => { setForm(form ? null : { brandId: d.brands.length === 1 ? String(d.brands[0].id) : "", name: "", category: "", organiser: "", url: "", deadline: "", questions: "", facts: "", caseStudyIds: [], notes: "" }); setOpenId(null); }} className={btn} style={blue}>{form ? "Close" : "+ Add an award"}</button>
      </div>

      {form && (
        <form onSubmit={save} className="border p-4 space-y-3" style={card}>
          <div className="grid md:grid-cols-3 gap-3">
            <label className="block"><span className="block text-xs mb-1" style={muted}>Brand</span>
              <select className={inp} style={inpStyle} value={form.brandId} onChange={set("brandId")} required>
                <option value="">Choose…</option>
                {d.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Award</span><input className={inp} style={inpStyle} value={form.name} onChange={set("name")} required placeholder="The Stage Awards 2027" /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Category</span><input className={inp} style={inpStyle} value={form.category} onChange={set("category")} /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Organiser</span><input className={inp} style={inpStyle} value={form.organiser} onChange={set("organiser")} /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Entry page</span><input className={inp} style={inpStyle} value={form.url} onChange={set("url")} placeholder="https://" /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Deadline</span><input type="datetime-local" className={inp} style={inpStyle} value={form.deadline} onChange={set("deadline")} /></label>
          </div>
          <label className="block"><span className="block text-xs mb-1" style={muted}>The award&apos;s questions, with any word limits (paste them from the entry form)</span><textarea rows={5} className={inp} style={inpStyle} value={form.questions} onChange={set("questions")} /></label>
          <div>
            <div className="text-xs mb-1" style={muted}>Case studies for the bot to draw on (up to 6)</div>
            <div className="max-h-40 overflow-y-auto border p-2 space-y-1" style={card}>
              {d.caseStudies.length ? d.caseStudies.map(c => (
                <label key={c.id} className="flex items-center gap-2 text-white">
                  <input type="checkbox" checked={form.caseStudyIds.includes(c.id)} disabled={!form.caseStudyIds.includes(c.id) && form.caseStudyIds.length >= 6} onChange={e => setForm(f => (f ? { ...f, caseStudyIds: e.target.checked ? [...f.caseStudyIds, c.id] : f.caseStudyIds.filter(x => x !== c.id) } : f))} />
                  {c.title}<span className="text-xs" style={muted}>{[c.year, c.sectors].filter(Boolean).join(" · ")}</span>
                </label>
              )) : <p className="text-xs" style={muted}>No case studies yet: add them in Tenders and bids › Library.</p>}
            </div>
          </div>
          <label className="block"><span className="block text-xs mb-1" style={muted}>Other facts for the bot (figures, quotes word for word with who said them)</span><textarea rows={3} className={inp} style={inpStyle} value={form.facts} onChange={set("facts")} /></label>
          <label className="block"><span className="block text-xs mb-1" style={muted}>Notes (for us)</span><input className={inp} style={inpStyle} value={form.notes} onChange={set("notes")} /></label>
          <button disabled={busy} className={btn} style={blue}>Save</button>
        </form>
      )}

      {open && (
        <div className="border p-4 space-y-3" style={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-white font-semibold">{open.name}{open.category ? ` · ${open.category}` : ""} <span className="text-xs font-normal" style={{ color: awardStatus(open.status).color }}>{awardStatus(open.status).label}</span></span>
            <div className="flex flex-wrap gap-3 text-xs">
              {open.url && <a href={open.url} target="_blank" rel="noreferrer" className="text-blue-400">Entry page ↗</a>}
              <button onClick={() => { setForm(toForm(open)); setOpenId(null); }} className="text-blue-400">Edit details</button>
              {["idea", "drafting"].includes(open.status) && d.aiReady && <button disabled={busy} onClick={() => act(open, "draft")} className="text-blue-400 disabled:opacity-50">{busy ? "Working…" : open.entry.length ? "Redraft with the bot" : "Draft with the bot"}</button>}
              {open.entry.length > 0 && <a href={`/api/marketing/awards/${open.id}/pdf`} target="_blank" rel="noreferrer" className="text-blue-400">PDF</a>}
              {open.status === "drafting" && approves(open) && <button disabled={busy || !!entry} onClick={() => act(open, "approve")} className="text-green-400 disabled:opacity-50">Approve</button>}
              {open.status === "approved" && <button disabled={busy} onClick={() => act(open, "entered")} className="text-green-400 disabled:opacity-50">Mark entered</button>}
              {["entered", "shortlisted"].includes(open.status) && (["shortlisted", "won", "not_won"] as const).filter(o => o !== open.status).map(o => <button key={o} disabled={busy} onClick={() => act(open, "result", { outcome: o })} className="text-blue-400 disabled:opacity-50">{awardStatus(o).label}</button>)}
              {OPEN.includes(open.status) && <button disabled={busy} onClick={() => act(open, "skip")} className="text-red-400 disabled:opacity-50">Not entering</button>}
              {open.status === "skipped" && <button disabled={busy} onClick={() => act(open, "reopen")} className="text-blue-400 disabled:opacity-50">Reopen</button>}
              <button disabled={busy} onClick={() => remove(open)} className="text-red-400 disabled:opacity-50">Remove</button>
            </div>
          </div>
          <div className="text-xs" style={muted}>{[open.brand.name, open.organiser, open.deadline ? `deadline ${day(open.deadline)} (${deadlineLabel(open.deadline, now).toLowerCase()})` : null, open.approvedBy ? `approved by ${open.approvedBy.name}` : null, open.enteredAt ? `entered ${day(open.enteredAt)}` : null].filter(Boolean).join(" · ")}</div>
          {open.status === "drafting" && !approves(open) && <p className="text-xs" style={muted}>{open.brand.name}&apos;s approver approves it.</p>}
          {open.gaps.length > 0 && OPEN.includes(open.status) && (
            <div className="text-xs text-amber-400"><div className="font-medium">The bot says these facts are missing:</div><ul className="list-disc pl-5">{open.gaps.map((g, i) => <li key={i}>{g}</li>)}</ul></div>
          )}
          {editing.length ? editing.map((q, i) => (
            <div key={i} className="space-y-1">
              {entry ? (
                <>
                  <input className={inp} style={inpStyle} value={q.question} onChange={e => setEntry(editing.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)))} />
                  <textarea rows={8} className={inp} style={inpStyle} value={q.answer} onChange={e => setEntry(editing.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)))} />
                </>
              ) : (
                <>
                  <div className="text-white font-medium">{q.question}</div>
                  <div className="text-white/90 whitespace-pre-wrap">{q.answer}</div>
                </>
              )}
              <div className="text-xs" style={muted}>{words(q.answer)} words</div>
            </div>
          )) : <p style={muted}>{d.aiReady ? "No entry yet: press Draft with the bot, or Write it." : "No entry yet: press Write it."}</p>}
          {OPEN.includes(open.status) && (
            <div className="flex gap-3 text-xs">
              {entry ? (
                <>
                  <button onClick={() => setEntry([...entry, { question: "", answer: "" }])} className="text-blue-400">+ Another answer</button>
                  <button disabled={busy} onClick={() => saveEntry(open)} className={btn} style={blue}>Save entry</button>
                  <button onClick={() => setEntry(null)} className="text-blue-400">Cancel</button>
                </>
              ) : <button onClick={() => setEntry(open.entry.length ? open.entry : [{ question: "", answer: "" }])} className="text-blue-400">{open.entry.length ? "Edit the entry" : "Write it"}</button>}
            </div>
          )}
        </div>
      )}

      {current.length ? (
        <div className="border overflow-x-auto" style={card}>
          <table className="w-full text-left">
            <thead><tr className="text-xs" style={muted}><th className="p-2">Award</th><th className="p-2">Brand</th><th className="p-2">Where it is</th><th className="p-2">Deadline</th></tr></thead>
            <tbody>{current.map(row)}</tbody>
          </table>
        </div>
      ) : <p style={muted}>No awards to enter at the moment.</p>}
      {past.length > 0 && (
        <div>
          <button onClick={() => setShowPast(!showPast)} className="text-xs text-blue-400">{showPast ? "Hide" : "Show"} past and entered awards ({past.length})</button>
          {showPast && (
            <div className="border overflow-x-auto mt-2" style={card}>
              <table className="w-full text-left"><tbody>{past.map(row)}</tbody></table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
