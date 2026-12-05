"use client";

// Expenses on a crew member's booking link (6 Dec 2026): once booked, they send train fares,
// mileage and other costs here, with a photo or PDF of each receipt (mileage needs none: the Hub
// works it out at the mileage rate). They see each one's status, and can take one back until it's
// approved. Made for a phone, like the rest of the page.
import { useEffect, useState } from "react";

type Claim = { id: number; kind: string; kindLabel: string; description: string; shift: string | null; date: string | null; amount: number; status: string; statusLabel: string; note: string | null; receipt: boolean; canRemove: boolean };

const money = (n: number) => "£" + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const input: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 16, border: "1px solid #c9ced6", borderRadius: 8, background: "#fff", color: "#1a1d21" };
const lbl: React.CSSProperties = { display: "block", fontSize: 13, color: "#5f626a", marginBottom: 4 };
const tone: Record<string, React.CSSProperties> = {
  submitted: { background: "#eef0f3", color: "#3f434a" }, approved: { background: "#dcfce7", color: "#14532d" },
  queried: { background: "#fef3c7", color: "#78350f" }, rejected: { background: "#fee2e2", color: "#7f1d1d" },
};

function readFile(f: File): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
}

export default function CrewExpenses({ token, accent = "#1a1d21" }: { token: string; accent?: string }) {
  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [rate, setRate] = useState(0.55);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"train" | "mileage" | "other">("train");
  const [f, setF] = useState({ description: "", amount: "", fromPlace: "", toPlace: "", miles: "", returnTrip: true, shift: "", date: "" });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/crew-offer/${token}/expenses`).then(r => r.ok ? r.json() : null).then(d => { if (d) { setClaims(d.claims); setRate(d.mileRate); } else setClaims([]); }).catch(() => setClaims([]));
  }, [token]);

  const miles = Number(f.miles);
  const mileTotal = Number.isFinite(miles) && miles > 0 ? Math.round(miles * (f.returnTrip ? 2 : 1) * rate * 100) / 100 : null;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setDone(null);
    if (kind !== "mileage" && !file) return setErr("Add a photo or PDF of the receipt");
    if (file && file.size > 8 * 1024 * 1024) return setErr("That receipt is too big (8 MB at most)");
    setBusy(true);
    let r: Response;
    try {
      const receipt = file ? { name: file.name, dataUrl: await readFile(file) } : null;
      const body = kind === "mileage"
        ? { kind, fromPlace: f.fromPlace, toPlace: f.toPlace, miles: f.miles, returnTrip: f.returnTrip, shift: f.shift, date: f.date, receipt }
        : { kind, description: f.description, amount: f.amount, shift: f.shift, date: f.date, receipt };
      r = await fetch(`/api/crew-offer/${token}/expenses`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    } catch {
      setBusy(false);
      return setErr("Couldn't reach the Hub. Check your connection and try again.");
    }
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setErr(d.error ?? "That didn't send. Try again.");
    setClaims(d.claims);
    setF(x => ({ ...x, description: "", amount: "", fromPlace: "", toPlace: "", miles: "" })); setFile(null);
    setDone("Sent. We'll check it and let you know if there's a question.");
  }

  async function remove(c: Claim) {
    setErr(null); setDone(null);
    const r = await fetch(`/api/crew-offer/${token}/expenses?id=${c.id}`, { method: "DELETE" }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.ok) setClaims(d.claims); else setErr(d?.error ?? "Couldn't take it back. Try again.");
  }

  const total = (claims ?? []).filter(c => c.status !== "rejected").reduce((s, c) => s + c.amount, 0);
  return (
    <section aria-labelledby="exp-h" style={{ borderTop: "1px solid #dfe2e7", paddingTop: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <h2 id="exp-h" style={{ fontSize: 18, margin: 0 }}>Expenses</h2>
      <p style={{ margin: 0, fontSize: 14, color: "#5f626a" }}>Send train fares, mileage and other costs for this booking here, with a photo of each receipt. You can still put them on your invoice instead if you&apos;d rather.</p>

      {claims && claims.length > 0 && (
        <ul style={{ margin: 0, padding: 0, listStyle: "none", border: "1px solid #dfe2e7", borderRadius: 8 }}>
          {claims.map((c, i) => (
            <li key={c.id} style={{ padding: "10px 12px", borderTop: i ? "1px solid #dfe2e7" : "none", display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontWeight: 600, minWidth: 0 }}>{c.kindLabel}: {c.description}</span>
                <span style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{money(c.amount)}</span>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
                <span style={{ ...tone[c.status], padding: "2px 8px", borderRadius: 999, fontWeight: 600 }}>{c.statusLabel}</span>
                {c.date && <span style={{ color: "#5f626a" }}>{new Date(`${c.date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}</span>}
                {c.receipt && <a href={`/api/crew-offer/${token}/expenses/${c.id}/receipt`} target="_blank" rel="noreferrer" style={{ color: "#1d4ed8" }}>Receipt</a>}
                {c.canRemove && <button type="button" onClick={() => remove(c)} style={{ marginLeft: "auto", background: "none", border: "none", color: "#b91c1c", cursor: "pointer", fontSize: 13, padding: 4 }}>Take back</button>}
              </div>
              {c.note && <p style={{ margin: 0, fontSize: 14, background: "#fffbeb", padding: "6px 8px", borderRadius: 6 }}>{c.note}</p>}
            </li>
          ))}
          <li style={{ padding: "10px 12px", borderTop: "1px solid #dfe2e7", display: "flex", justifyContent: "space-between", fontWeight: 700 }}><span>Total sent</span><span>{money(total)}</span></li>
        </ul>
      )}

      {!open ? (
        <button type="button" onClick={() => { setOpen(true); setDone(null); }} style={{ padding: "12px 16px", fontSize: 16, fontWeight: 700, borderRadius: 10, border: `2px solid ${accent}`, background: "#fff", color: accent, cursor: "pointer" }}>Add an expense</button>
      ) : (
        <form onSubmit={send} style={{ display: "flex", flexDirection: "column", gap: 12, background: "#f9fafb", border: "1px solid #dfe2e7", borderRadius: 10, padding: 14 }}>
          <fieldset style={{ border: "none", padding: 0, margin: 0 }}>
            <legend style={lbl}>What is it?</legend>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {([["train", "Train"], ["mileage", "Mileage"], ["other", "Other (parking, taxi…)"]] as const).map(([k, l]) => (
                <label key={k} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 12px", borderRadius: 8, border: `2px solid ${kind === k ? accent : "#c9ced6"}`, background: "#fff", cursor: "pointer", fontSize: 15 }}>
                  <input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} /> {l}
                </label>
              ))}
            </div>
          </fieldset>

          {kind === "mileage" ? (
            <>
              <div><label htmlFor="ex-from" style={lbl}>From</label><input id="ex-from" value={f.fromPlace} maxLength={120} onChange={e => setF({ ...f, fromPlace: e.target.value })} placeholder="e.g. Home (NG7)" style={input} /></div>
              <div><label htmlFor="ex-to" style={lbl}>To</label><input id="ex-to" value={f.toPlace} maxLength={120} onChange={e => setF({ ...f, toPlace: e.target.value })} placeholder="e.g. Curve, Leicester" style={input} /></div>
              <div><label htmlFor="ex-miles" style={lbl}>Miles, one way</label><input id="ex-miles" inputMode="decimal" value={f.miles} onChange={e => setF({ ...f, miles: e.target.value })} style={input} /></div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15 }}><input type="checkbox" checked={f.returnTrip} onChange={e => setF({ ...f, returnTrip: e.target.checked })} /> Return journey (there and back)</label>
              <p style={{ margin: 0, fontSize: 14 }}>{mileTotal != null ? <>At {Math.round(rate * 100)}p a mile: <strong>{money(mileTotal)}</strong></> : <>Paid at {Math.round(rate * 100)}p a mile.</>}</p>
            </>
          ) : (
            <>
              <div><label htmlFor="ex-desc" style={lbl}>{kind === "train" ? "From and to" : "What was it for?"}</label><input id="ex-desc" value={f.description} maxLength={200} onChange={e => setF({ ...f, description: e.target.value })} placeholder={kind === "train" ? "e.g. Home to Coventry return" : "e.g. Parking at the venue"} style={input} /></div>
              <div><label htmlFor="ex-amt" style={lbl}>Amount (£)</label><input id="ex-amt" inputMode="decimal" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} style={input} /></div>
            </>
          )}

          <div><label htmlFor="ex-shift" style={lbl}>Which work was it for? (optional)</label><input id="ex-shift" value={f.shift} maxLength={80} onChange={e => setF({ ...f, shift: e.target.value })} placeholder="e.g. Load in" style={input} /></div>
          <div><label htmlFor="ex-date" style={lbl}>Date (optional)</label><input id="ex-date" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} style={input} /></div>
          <div>
            <label htmlFor="ex-file" style={lbl}>Receipt{kind === "mileage" ? " (optional)" : ""}: photo or PDF</label>
            <input id="ex-file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e => setFile(e.target.files?.[0] ?? null)} style={{ fontSize: 15, maxWidth: "100%" }} />
          </div>
          {err && <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{err}</p>}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="submit" disabled={busy} style={{ flex: 1, minWidth: 140, padding: "12px 16px", fontSize: 16, fontWeight: 700, borderRadius: 10, border: "none", background: "#15803d", color: "#fff", cursor: "pointer" }}>{busy ? "Sending…" : "Send expense"}</button>
            <button type="button" onClick={() => { setOpen(false); setErr(null); }} style={{ padding: "12px 16px", fontSize: 16, borderRadius: 10, border: "1px solid #c9ced6", background: "#fff", color: "#1a1d21", cursor: "pointer" }}>Close</button>
          </div>
        </form>
      )}
      {done && <p role="status" style={{ margin: 0, color: "#14532d", fontWeight: 600 }}>{done}</p>}
    </section>
  );
}
