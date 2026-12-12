"use client";

// Replacing TeamTrack, stage 4b part 2 (7 Dec 2026): Self-billing agreement on Rates and IR35. The
// accountant's wording (admins and Finance change it: everyone who signed the old wording is asked to
// sign again) and where each crew member's agreement is. Freelancers invoice us, so aren't listed.
import { useCallback, useEffect, useState } from "react";

type Person = { id: number; name: string; hasApp: boolean; state: string; canBill: boolean; label: string; due: string | null; signedAt: string | null; vatRegistered: boolean; vatNumber: string | null; vatPending?: boolean };
type Data = { canEdit: boolean; wording: string | null; version: string | null; people: Person[] };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;
const day = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const CHIP: Record<string, string> = {
  signed: "bg-emerald-900/60 text-emerald-200", review_due: "bg-yellow-900/50 text-yellow-300", new_wording: "bg-yellow-900/50 text-yellow-300",
  unsigned: "bg-red-900/40 text-red-300", no_wording: "bg-white/10 text-gray-300",
};

export default function SelfBilling() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    fetch("/api/crew/self-billing").then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setErr(j.error ?? "Couldn't load the agreement"); }).catch(() => setErr("Couldn't reach the Hub"));
  }, []);
  useEffect(load, [load]);

  async function confirmVat(crewId: number) {
    setErr(null);
    const r = await fetch("/api/crew/self-billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmVat: crewId }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) setD(j); else setErr(j.error ?? "That didn't work");
  }
  async function save() {
    if (text == null) return;
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/crew/self-billing", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ wording: text }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error ?? "That didn't save");
      else { setD(j); setText(null); }
    } catch { setErr("Couldn't reach the Hub"); }
    finally { setBusy(false); }
  }

  if (!d) return err ? <p role="alert" className="text-sm text-red-300">{err}</p> : null;
  const signed = d.people.filter(p => p.canBill).length;
  return (
    <section aria-label="Self-billing agreement" className="rounded-lg border p-4 space-y-3 min-w-0" style={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-white font-semibold m-0">Self-billing agreement</h2>
        <p className="text-xs m-0" style={muted}>{d.wording ? `${signed} of ${d.people.length} crew signed` : "No wording yet"}</p>
      </div>
      <p className="text-sm m-0" style={muted}>Crew (not freelancers) sign this in the crew app before we self-bill them. It&apos;s renewed every 12 months, and changing the wording asks everyone to sign again. Only people with a current agreement go on a self-bill run.</p>
      {err && <p role="alert" className="text-sm text-red-300 m-0">{err}</p>}
      {text != null ? (
        <div className="space-y-2">
          <textarea aria-label="Agreement wording" value={text} onChange={e => setText(e.target.value)} rows={14} maxLength={20000} className="w-full rounded px-3 py-2 text-sm text-white border" style={field} placeholder="Paste the accountant's wording here" />
          {d.wording && text.trim() !== d.wording.trim() && <p className="text-xs text-yellow-300 m-0">Saving a change asks everyone who&apos;s signed to sign again.</p>}
          <div className="flex gap-2">
            <button disabled={busy} onClick={save} className="rounded bg-emerald-700 hover:bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white">{busy ? "Saving…" : "Save the wording"}</button>
            <button onClick={() => setText(null)} className="text-sm underline" style={muted}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {d.wording ? <details><summary className="text-sm cursor-pointer text-sky-300">Read the wording</summary><div className="mt-2 text-sm whitespace-pre-wrap text-gray-200 rounded border p-3 max-h-80 overflow-y-auto" style={{ borderColor: "var(--psg-card-border)" }}>{d.wording}</div></details>
            : <p className="text-sm text-yellow-300 m-0">Waiting for the accountant&apos;s wording. Crew can&apos;t sign until it&apos;s here.</p>}
          {d.canEdit && <button onClick={() => setText(d.wording ?? "")} className="rounded border px-3 py-1.5 text-sm text-white" style={{ borderColor: "var(--psg-card-border)" }}>{d.wording ? "Change the wording" : "Add the wording"}</button>}
        </div>
      )}
      {d.people.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs" style={muted}><th className="py-1 pr-3 font-normal">Crew</th><th className="py-1 pr-3 font-normal">Agreement</th><th className="py-1 pr-3 font-normal">Signed</th><th className="py-1 pr-3 font-normal">Renew by</th><th className="py-1 font-normal">VAT</th></tr></thead>
            <tbody>
              {d.people.map(p => (
                <tr key={p.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="py-1.5 pr-3"><a href={`/crew/${p.id}`} className="text-white hover:underline">{p.name}</a>{!p.hasApp && <span className="text-xs ml-2" style={muted}>no app login</span>}</td>
                  <td className="py-1.5 pr-3"><span className={`text-xs px-2 py-0.5 rounded ${CHIP[p.state] ?? ""}`}>{p.label}</span></td>
                  <td className="py-1.5 pr-3" style={muted}>{p.signedAt ? day(p.signedAt) : "–"}</td>
                  <td className="py-1.5 pr-3" style={muted}>{p.due ? day(p.due) : "–"}</td>
                  <td className="py-1.5" style={muted}>{p.vatRegistered ? p.vatNumber : "No"}{p.vatPending && <> · <span className="text-yellow-300">not confirmed, so no VAT yet</span>{d.canEdit && <button onClick={() => void confirmVat(p.id)} className="ml-2 text-xs text-sky-300 hover:underline">Checked with HMRC: confirm</button>}</>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
