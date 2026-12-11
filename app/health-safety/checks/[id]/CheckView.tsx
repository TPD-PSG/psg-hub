"use client";

// Group H&S stage 5: one site check. Log it (laid out for a phone: big pass/fail buttons, the camera
// for photos); a fail asks what needs doing, who and by when. Its history with photos and actions.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { shrinkPhoto } from "@/lib/shrinkPhoto";
import { STATUS_LABEL } from "@/lib/hsChecksCore";
import type { CheckDetail } from "@/lib/hsChecks";
import { STATUS_TONE } from "../ChecksView";
import CheckForm from "../CheckForm";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const field = "text-sm rounded px-2 py-2 border w-full";
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const outline = { border: "1px solid #C9D2F0", color: "#C9D2F0" };
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }) : "—");
const todayYmd = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());

export default function CheckView({ data, startLogging }: { data: CheckDetail; startLogging: boolean }) {
  const router = useRouter();
  const c = data.check;
  const [logging, setLogging] = useState(startLogging && !c.archived);
  const [editing, setEditing] = useState(false);
  async function archive(v: boolean) {
    if (v && !(await confirmDialog("Take this check off the due list? Its history is kept."))) return;
    const r = await fetch(`/api/hs/checks/${c.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ archived: v }) });
    if (!r.ok) return alertDialog((await r.json().catch(() => ({}))).error ?? "That didn't work");
    router.refresh();
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="mr-auto">
          <p className="text-xs m-0" style={muted}><Link href="/health-safety/checks" className="hover:underline" style={muted}>Inspections and checks</Link> · {c.company.name}</p>
          <h2 className="text-xl font-extrabold text-white m-0 mt-1">{c.name}</h2>
          <p className="text-sm m-0 mt-1" style={muted}>{[c.place, c.often, c.doneBy && `by ${c.doneBy}`, c.owner && `down to ${c.owner}`].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="text-right">
          <span className="text-xs font-bold px-2 py-0.5" style={STATUS_TONE[c.status]}>{c.archived ? "Archived" : STATUS_LABEL[c.status]}</span>
          {c.status !== "failed" && !c.archived && <p className="text-sm m-0 mt-1 text-white">Next: {day(c.due)}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {!c.archived && !logging && <button type="button" onClick={() => setLogging(true)} className="text-sm font-bold px-4 py-2" style={primary}>Log this check</button>}
        <Link href={`/health-safety/check-labels?ids=${c.id}`} className="text-sm font-bold px-3 py-2" style={outline}>QR label</Link>
        {data.me.edit && <button type="button" onClick={() => setEditing(true)} className="text-sm font-bold px-3 py-2" style={outline}>Change</button>}
        {data.me.edit && <button type="button" onClick={() => archive(!c.archived)} className="text-sm px-3 py-2" style={muted}>{c.archived ? "Put back on the list" : "Archive"}</button>}
      </div>

      {logging && <LogForm data={data} onDone={() => { setLogging(false); router.replace(`/health-safety/checks/${c.id}`); router.refresh(); }} onCancel={() => setLogging(false)} />}

      <section className="rounded-xl border px-4 py-3" style={card} aria-label="History">
        <h3 className="text-base font-extrabold text-white m-0 mb-2">History</h3>
        {data.records.length === 0 && <p className="text-sm m-0" style={muted}>Not done yet. First due {day(c.firstDue)}.</p>}
        <ul className="list-none p-0 m-0 text-sm">
          {data.records.map(r => (
            <li key={r.id} className="py-2.5 space-y-1" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold px-2 py-0.5" style={r.passed ? STATUS_TONE.ok : STATUS_TONE.failed}>{r.passed ? "Passed" : "Failed"}</span>
                <strong className="text-white">{day(r.doneAt)}</strong><span style={muted}>by {r.byName}</span>
                <span className="ml-auto text-xs" style={muted}>next due {day(r.nextDue)}</span>
              </div>
              {r.answers.length > 0 && <ul className="list-none p-0 m-0 text-xs">{r.answers.map(a => <li key={a.item} style={{ color: a.ok ? "var(--psg-muted)" : "#FFB4A8" }}>{a.ok ? "✓" : "✗"} {a.item}{a.note ? `: ${a.note}` : ""}</li>)}</ul>}
              {r.notes && <p className="m-0 text-white whitespace-pre-wrap">{r.notes}</p>}
              {r.photos.length > 0 && <div className="flex flex-wrap gap-2">{r.photos.map(p => (
                <a key={p.id} href={`/api/hs/check-photos/${p.id}`} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/hs/check-photos/${p.id}`} alt={p.name} className="w-20 h-20 object-cover rounded border" style={{ borderColor: "var(--psg-card-border)" }} />
                </a>
              ))}</div>}
              {r.action && <ActionLine recordId={r.id} a={r.action} />}
            </li>
          ))}
        </ul>
      </section>

      {editing && (
        <Modal title="Change the check" onClose={() => setEditing(false)}>
          <CheckForm companies={[c.company]} staff={data.staff} init={{ id: c.id, name: c.name, place: c.place, every: c.every, unit: c.unit, doneBy: c.doneBy, ownerId: c.ownerId, firstDue: c.firstDue, items: c.items }}
            onDone={() => { setEditing(false); router.refresh(); }} onCancel={() => setEditing(false)} />
        </Modal>
      )}
    </div>
  );
}

function ActionLine({ recordId, a }: { recordId: number; a: NonNullable<CheckDetail["records"][number]["action"]> }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  async function done() {
    const r = await fetch(`/api/hs/checks/records/${recordId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note }) });
    if (!r.ok) return alertDialog((await r.json().catch(() => ({}))).error ?? "That didn't work");
    router.refresh();
  }
  return (
    <div className="rounded border px-3 py-2 text-sm" style={{ borderColor: a.doneAt ? "var(--psg-card-border)" : "#FFB4A8" }}>
      <p className="m-0"><strong className="text-white">Action:</strong> {a.text} <span style={muted}>· {a.owner ?? "No one"} · by {day(a.due)}</span></p>
      {a.doneAt ? <p className="m-0 text-xs text-green-300">Done {day(a.doneAt)}{a.doneBy ? ` by ${a.doneBy}` : ""}{a.note ? `: ${a.note}` : ""}</p>
        : a.canClose && (open
          ? <div className="flex gap-2 mt-2"><input value={note} onChange={e => setNote(e.target.value)} maxLength={1000} placeholder="What was done (optional)" className={field} style={fieldStyle} /><button type="button" onClick={done} className="text-sm font-bold px-3" style={primary}>Done</button></div>
          : <button type="button" onClick={() => setOpen(true)} className="text-xs font-bold text-blue-300 mt-1">Mark it done</button>)}
    </div>
  );
}

function PassFail({ value, set }: { value: boolean | null; set: (v: boolean) => void }) {
  return (
    <div className="flex gap-2 shrink-0">
      <button type="button" aria-pressed={value === true} onClick={() => set(true)} className="px-4 py-2 text-sm font-bold rounded" style={value === true ? STATUS_TONE.ok : { border: "1px solid var(--psg-card-border)", color: "var(--psg-muted)" }}>Pass</button>
      <button type="button" aria-pressed={value === false} onClick={() => set(false)} className="px-4 py-2 text-sm font-bold rounded" style={value === false ? STATUS_TONE.failed : { border: "1px solid var(--psg-card-border)", color: "var(--psg-muted)" }}>Fail</button>
    </div>
  );
}

function LogForm({ data, onDone, onCancel }: { data: CheckDetail; onDone: () => void; onCancel: () => void }) {
  const c = data.check;
  const [answers, setAnswers] = useState<Record<string, { ok: boolean | null; note: string }>>(Object.fromEntries(c.items.map(i => [i, { ok: null, note: "" }])));
  const [passed, setPassed] = useState<boolean | null>(null);
  const [doneOn, setDoneOn] = useState(todayYmd());
  const [notes, setNotes] = useState("");
  const [photos, setPhotos] = useState<{ name: string; dataUrl: string }[]>([]);
  const [actionText, setActionText] = useState(""), [actionOwnerId, setActionOwnerId] = useState(String(c.ownerId ?? "")), [actionDue, setActionDue] = useState("");
  const [busy, setBusy] = useState(false);
  const failed = c.items.length ? Object.values(answers).some(a => a.ok === false) : passed === false;
  const answered = c.items.length ? Object.values(answers).every(a => a.ok !== null) : passed !== null;

  async function addPhotos(files: FileList | null) {
    for (const f of Array.from(files ?? []).slice(0, 4 - photos.length)) {
      const small = await shrinkPhoto(f);
      const dataUrl = await new Promise<string>(res => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(small); });
      setPhotos(p => [...p, { name: small.name, dataUrl }].slice(0, 4));
    }
  }
  async function save() {
    setBusy(true);
    const body = {
      doneOn, notes, photos,
      ...(c.items.length ? { answers: c.items.map(i => ({ item: i, ok: answers[i].ok, note: answers[i].note })) } : { passed }),
      ...(failed ? { actionText, actionOwnerId: Number(actionOwnerId) || null, actionDue } : {}),
    };
    const r = await fetch(`/api/hs/checks/${c.id}/log`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return alertDialog(d.error ?? "That didn't work");
    onDone();
  }
  return (
    <section className="rounded-xl border px-4 py-3 space-y-3" style={{ ...card, borderColor: "#C9D2F0" }} aria-label="Log this check">
      <h3 className="text-base font-extrabold text-white m-0">Log this check</h3>
      {c.items.length ? (
        <ul className="list-none p-0 m-0 space-y-2">
          {c.items.map(i => (
            <li key={i} className="space-y-1">
              <div className="flex items-center gap-3"><span className="text-sm text-white mr-auto">{i}</span><PassFail value={answers[i].ok} set={v => setAnswers(a => ({ ...a, [i]: { ...a[i], ok: v } }))} /></div>
              {answers[i].ok === false && <input value={answers[i].note} onChange={e => setAnswers(a => ({ ...a, [i]: { ...a[i], note: e.target.value } }))} maxLength={300} placeholder="What's wrong?" className={field} style={fieldStyle} />}
            </li>
          ))}
        </ul>
      ) : <div className="flex items-center gap-3"><span className="text-sm text-white mr-auto">Did it pass?</span><PassFail value={passed} set={setPassed} /></div>}
      <label className="block"><span className="text-xs" style={muted}>Notes</span><textarea value={notes} onChange={e => setNotes(e.target.value)} rows={2} maxLength={2000} className={field} style={fieldStyle} /></label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block"><span className="text-xs" style={muted}>Done on</span><input type="date" value={doneOn} max={todayYmd()} onChange={e => setDoneOn(e.target.value)} className={field} style={fieldStyle} /></label>
        <label className="text-sm font-bold px-3 py-2 cursor-pointer" style={outline}>
          Add photos ({photos.length}/4)
          <input type="file" accept="image/*" capture="environment" multiple className="sr-only" disabled={photos.length >= 4} onChange={e => { addPhotos(e.target.files); e.target.value = ""; }} />
        </label>
        {photos.map((p, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <button key={i} type="button" onClick={() => setPhotos(ps => ps.filter((_, j) => j !== i))} title="Remove"><img src={p.dataUrl} alt={p.name} className="w-12 h-12 object-cover rounded" /></button>
        ))}
      </div>
      {failed && (
        <div className="rounded border px-3 py-2 space-y-2" style={{ borderColor: "#FFB4A8" }}>
          <p className="m-0 text-sm text-red-200"><strong>It failed.</strong> Say what needs doing, who&apos;s sorting it and by when. It stays open until they mark it done.</p>
          <input value={actionText} onChange={e => setActionText(e.target.value)} maxLength={500} placeholder="What needs doing" className={field} style={fieldStyle} />
          <div className="grid grid-cols-2 gap-2">
            <select value={actionOwnerId} onChange={e => setActionOwnerId(e.target.value)} aria-label="Who's sorting it" className={field} style={fieldStyle}><option value="">Who…</option>{data.staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            <input type="date" value={actionDue} min={todayYmd()} onChange={e => setActionDue(e.target.value)} aria-label="By when" className={field} style={fieldStyle} />
          </div>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="text-sm px-3 py-2" style={muted}>Cancel</button>
        <button type="button" disabled={busy || !answered || (failed && (!actionText.trim() || !actionOwnerId || !actionDue))} onClick={save} className="text-sm font-bold px-4 py-2 disabled:opacity-50" style={primary}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </section>
  );
}
