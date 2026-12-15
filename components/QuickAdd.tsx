"use client";

// Add a client or a venue without leaving a quote (15 Dec 2026, Toby). The type-in box offers
// "+ Add “…” as a new client/venue"; this asks for the few details a quote needs, saves it to Clients or
// Venues (the same records as adding it there), and hands it back so the quote can pick it at once.
import { useEffect, useRef, useState } from "react";

export type NewClient = { id: number; name: string; billingEmail: string | null; billingAddress: string | null; address: string | null; creditTerms?: string | null };
export type NewVenue = { id: number; name: string; city: string | null; address: string | null; postcode: string | null };
type Kind = "client" | "venue";
type Req = { kind: Kind; name: string; resolve: (v: NewClient | NewVenue | null) => void };

let show: ((r: Req) => void) | null = null;
const ask = (kind: Kind, name: string) => new Promise<NewClient | NewVenue | null>(resolve => { if (show) show({ kind, name, resolve }); else resolve(null); });

/** Ask for a new client's details and save it; null if cancelled. */
export const addClient = (name: string) => ask("client", name) as Promise<NewClient | null>;
/** Ask for a new venue's details and save it to Venues; null if cancelled. */
export const addVenue = (name: string) => ask("venue", name) as Promise<NewVenue | null>;

const FIELDS: Record<Kind, { key: string; label: string; area?: boolean; type?: string; required?: boolean }[]> = {
  client: [
    { key: "name", label: "Company or client name", required: true },
    { key: "billingEmail", label: "Billing email (for invoices)", type: "email" },
    { key: "billingAddress", label: "Billing address", area: true },
  ],
  venue: [
    { key: "name", label: "Venue name", required: true },
    { key: "city", label: "Town or city" },
    { key: "address", label: "Address", area: true },
    { key: "postcode", label: "Postcode" },
  ],
};

export function QuickAddHost() {
  const [req, setReq] = useState<Req | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => { show = r => { setReq(r); setVals({ name: r.name }); setErr(""); }; return () => { show = null; }; }, []);
  useEffect(() => { if (req) setTimeout(() => first.current?.focus(), 30); }, [req]);
  if (!req) return null;

  const done = (v: NewClient | NewVenue | null) => { req.resolve(v); setReq(null); setBusy(false); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vals.name?.trim()) { setErr("Add a name"); return; }
    setBusy(true); setErr("");
    const body = Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    const r = await fetch(req.kind === "client" ? "/api/clients" : "/api/venues", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || !j?.id) { setBusy(false); setErr(j?.error ?? "That didn't save. Try again."); return; }
    done(j);
  };
  const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", background: "var(--psg-dark-bg, #070b33)", color: "#fff", border: "1px solid var(--psg-card-border, #2a3270)", borderRadius: 4, padding: "8px 10px", fontSize: 14, fontFamily: "inherit" };

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,.55)" }} onMouseDown={e => { if (e.target === e.currentTarget && !busy) done(null); }}>
      <form onSubmit={save} role="dialog" aria-modal aria-label={req.kind === "client" ? "Add a new client" : "Add a new venue"} className="w-full max-w-md flex flex-col gap-3 p-5 rounded-lg shadow-2xl"
        style={{ background: "var(--psg-card-bg, #0d1450)", color: "#fff", border: "1px solid var(--psg-card-border, #2a3270)" }}
        onKeyDown={e => { if (e.key === "Escape" && !busy) done(null); }}>
        <h2 className="m-0 text-lg font-bold">{req.kind === "client" ? "Add a new client" : "Add a new venue"}</h2>
        <p className="m-0 text-xs" style={{ color: "var(--psg-muted, #aab)" }}>{req.kind === "client" ? "Saved to Clients, so it's there for invoices and the next quote. Add the rest of their details in Clients later." : "Saved to Venues for everyone. Add the get-in, stage and contacts in Venues later."}</p>
        {FIELDS[req.kind].map((f, i) => (
          <label key={f.key} className="flex flex-col gap-1 text-xs" style={{ color: "var(--psg-muted, #aab)" }}>{f.label}{f.required ? " *" : ""}
            {f.area ? <textarea rows={3} style={field} value={vals[f.key] ?? ""} maxLength={500} onChange={e => setVals(v => ({ ...v, [f.key]: e.target.value }))} />
              : <input ref={i === 0 ? first : undefined} type={f.type ?? "text"} required={f.required} style={field} value={vals[f.key] ?? ""} maxLength={200} onChange={e => setVals(v => ({ ...v, [f.key]: e.target.value }))} />}
          </label>
        ))}
        {err && <p role="alert" className="m-0 text-sm" style={{ color: "#ff9b9b" }}>{err}</p>}
        <div className="flex gap-3 justify-end">
          <button type="button" disabled={busy} onClick={() => done(null)} className="px-3 py-2 text-sm underline">Cancel</button>
          <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-bold rounded" style={{ background: "#C9D2F0", color: "#000C3B" }}>{busy ? "Saving…" : req.kind === "client" ? "Add client" : "Add venue"}</button>
        </div>
      </form>
    </div>
  );
}
