"use client";

// Crew app (stage 3c, 7 Dec 2026): Expenses. Add a train fare, mileage (worked out at the Hub's rate)
// or another cost against one of their booked jobs, with a photo or PDF of the receipt; see each one's
// status (and why, if it's queried); take one back until it's approved. ?pick= opens with that job.
import { useCallback, useEffect, useState } from "react";
import { crewUi } from "../CrewAppShell";
import { londonToday } from "@/lib/today";

type Claim = { id: number; kindLabel: string; description: string; shift: string | null; date: string | null; amount: number; status: string; statusLabel: string; note: string | null; receipt: boolean; canRemove: boolean; job: string | null };
type Shift = { pickId: number; job: string; role: string; dates: string[] };
type Data = { claims: Claim[]; shifts: Shift[]; mileRate: number };

const money = (n: number) => "£" + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const input: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 16, border: "1px solid #c9cdd4", borderRadius: 8, background: "#fff", color: "#1a1d21", minHeight: 44 };
const lbl: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 14, color: "#3f434a" };
const tone: Record<string, React.CSSProperties> = {
  submitted: { background: "#eef0f3", color: "#3f434a" }, approved: { background: "#dcfce7", color: "#14532d" },
  queried: { background: "#fef3c7", color: "#78350f" }, rejected: { background: "#fee2e2", color: "#7f1d1d" },
};
const readFile = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
const today = () => londonToday();

export default function ExpensesPage() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pickId, setPickId] = useState<number | null>(null);
  const [kind, setKind] = useState<"train" | "mileage" | "other">("train");
  const [f, setF] = useState({ description: "", amount: "", fromPlace: "", toPlace: "", miles: "", returnTrip: true, date: "" });
  const [file, setFile] = useState<File | null>(null);

  const load = useCallback(() => {
    fetch("/api/crew-app/expenses").then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setErr(j.error ?? "Couldn't load your expenses"); }).catch(() => setErr("Couldn't reach the Hub. Check your connection."));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    if (!d || pickId) return;
    const want = Number(new URLSearchParams(window.location.search).get("pick"));
    const s = d.shifts.find(x => x.pickId === want) ?? d.shifts[0];
    if (s) { setPickId(s.pickId); setF(x => ({ ...x, date: s.dates.filter(dt => dt <= today()).pop() ?? "" })); }
  }, [d, pickId]);

  if (err && !d) return <div role="alert" style={{ ...crewUi.card, color: "#b91c1c" }}>{err}</div>;
  if (!d) return <p style={crewUi.muted}>Loading your expenses…</p>;
  const shift = d.shifts.find(s => s.pickId === pickId) ?? null;
  const miles = Number(f.miles);
  const mileTotal = Number.isFinite(miles) && miles > 0 ? Math.round(miles * (f.returnTrip ? 2 : 1) * d.mileRate * 100) / 100 : null;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF(x => ({ ...x, [k]: e.target.value }));

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setDone(null);
    if (!pickId) return setErr("Choose the job it was for");
    if (kind !== "mileage" && !file) return setErr("Add a photo or PDF of the receipt");
    if (file && file.size > 8 * 1024 * 1024) return setErr("That receipt is too big (8 MB at most)");
    setBusy(true);
    try {
      const receipt = file ? { name: file.name, dataUrl: await readFile(file) } : null;
      const body = kind === "mileage"
        ? { pickId, kind, fromPlace: f.fromPlace, toPlace: f.toPlace, miles: f.miles, returnTrip: f.returnTrip, date: f.date, receipt }
        : { pickId, kind, description: f.description, amount: f.amount, date: f.date, receipt };
      const r = await fetch("/api/crew-app/expenses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't send. Try again.");
      else { setD(j); setF(x => ({ ...x, description: "", amount: "", fromPlace: "", toPlace: "", miles: "" })); setFile(null); setDone("Sent. We'll check it and tell you if there's a question."); }
    } catch { setErr("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  async function remove(c: Claim) {
    setErr(null); setDone(null);
    const r = await fetch(`/api/crew-app/expenses?id=${c.id}`, { method: "DELETE" }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    if (r?.ok) setD(j); else setErr(j?.error ?? "Couldn't take it back. Try again.");
  }

  const tabBtn = (k: typeof kind, label: string) => (
    <button type="button" key={k} onClick={() => setKind(k)} aria-pressed={kind === k} style={{ flex: 1, minHeight: 44, borderRadius: 8, border: `2px solid ${kind === k ? crewUi.navy : "#c9cdd4"}`, background: kind === k ? crewUi.navy : "#fff", color: kind === k ? "#fff" : "#1a1d21", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>{label}</button>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <h1 style={{ fontSize: 24, margin: 0 }}>Expenses</h1>
      {d.shifts.length === 0 ? (
        <p style={{ ...crewUi.card, margin: 0, ...crewUi.muted }}>Once you&apos;re booked on a job, you can send train fares, mileage and other costs for it here.</p>
      ) : (
        <form onSubmit={send} style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 12 }} aria-label="Add an expense">
          <p style={crewUi.label}>Add an expense</p>
          <label style={lbl}>Which job
            <select value={pickId ?? ""} onChange={e => { const s = d.shifts.find(x => x.pickId === Number(e.target.value)); setPickId(s?.pickId ?? null); setF(x => ({ ...x, date: s?.dates.filter(dt => dt <= today()).pop() ?? "" })); }} style={input}>
              {d.shifts.map(s => <option key={s.pickId} value={s.pickId}>{s.job} · {s.role} · {day(s.dates[0])}</option>)}
            </select>
          </label>
          {shift && (
            <label style={lbl}>Which day
              <select value={f.date} onChange={set("date")} style={input}>
                <option value="">Not one day</option>
                {shift.dates.filter(dt => dt <= today()).map(dt => <option key={dt} value={dt}>{day(dt)}</option>)}
              </select>
            </label>
          )}
          <div style={{ display: "flex", gap: 8 }} role="group" aria-label="Kind of expense">{tabBtn("train", "Train")}{tabBtn("mileage", "Mileage")}{tabBtn("other", "Other")}</div>
          {kind === "mileage" ? (
            <>
              <label style={lbl}>From<input value={f.fromPlace} onChange={set("fromPlace")} style={input} autoComplete="off" /></label>
              <label style={lbl}>To<input value={f.toPlace} onChange={set("toPlace")} style={input} autoComplete="off" /></label>
              <label style={lbl}>Miles, one way<input value={f.miles} onChange={set("miles")} inputMode="decimal" style={input} /></label>
              <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 15 }}><input type="checkbox" checked={f.returnTrip} onChange={e => setF(x => ({ ...x, returnTrip: e.target.checked }))} style={{ width: 22, height: 22 }} /> There and back</label>
              <p style={{ margin: 0, fontSize: 14, ...crewUi.muted }}>At {Math.round(d.mileRate * 100)}p a mile{mileTotal != null ? `: ${money(mileTotal)}` : ""}. No receipt needed.</p>
            </>
          ) : (
            <>
              <label style={lbl}>{kind === "train" ? "From and to" : "What it was for"}<input value={f.description} onChange={set("description")} style={input} autoComplete="off" /></label>
              <label style={lbl}>Amount (£)<input value={f.amount} onChange={set("amount")} inputMode="decimal" style={input} /></label>
            </>
          )}
          <label style={lbl}>Receipt (photo or PDF){kind === "mileage" ? " – optional" : ""}
            <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e => setFile(e.target.files?.[0] ?? null)} style={{ fontSize: 15 }} />
          </label>
          {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
          {done && <p role="status" style={{ margin: 0, color: "#15803d" }}>{done}</p>}
          <button disabled={busy} style={{ minHeight: 48, borderRadius: 8, border: "none", background: "#15803d", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer" }}>{busy ? "Sending…" : "Send it"}</button>
        </form>
      )}

      <section aria-label="Sent" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <p style={crewUi.label}>Sent</p>
        {d.claims.length === 0 ? <p style={{ ...crewUi.card, margin: 0, ...crewUi.muted }}>Nothing sent yet.</p> : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {d.claims.map(c => (
              <li key={c.id} style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontWeight: 700 }}>{c.kindLabel} · {money(c.amount)}</span>
                  <span style={{ ...(tone[c.status] ?? tone.submitted), fontSize: 12, fontWeight: 700, padding: "3px 8px", borderRadius: 999, whiteSpace: "nowrap" }}>{c.statusLabel}</span>
                </div>
                <span style={{ fontSize: 14 }}>{c.description}</span>
                <span style={{ fontSize: 13, ...crewUi.muted }}>{[c.job, c.date ? day(c.date) : null, c.receipt ? "receipt sent" : null].filter(Boolean).join(" · ")}</span>
                {c.note && <span style={{ fontSize: 14, color: "#78350f" }}>{c.note}</span>}
                {c.canRemove && <button onClick={() => remove(c)} style={{ alignSelf: "flex-start", minHeight: 40, background: "none", border: "none", color: "#b91c1c", fontWeight: 600, padding: 0, cursor: "pointer" }}>Take it back</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
