"use client";
// Companies House look-up (13 Dec 2026): type a company's name or number, pick it, and its registered name,
// office address and number fill the form. Hidden when the live server has no Companies House key.
import { useEffect, useRef, useState } from "react";

export type PickedCompany = { number: string; name: string; status: string; address: string };

export default function CompanyLookup({ onPick, start = "" }: { onPick: (c: PickedCompany) => void; start?: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [q, setQ] = useState(start);
  const [list, setList] = useState<PickedCompany[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Is the look-up switched on? (one quick call with no search)
  useEffect(() => {
    let live = true;
    fetch("/api/companies-house", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(j => { if (live) setOn(!!j?.on); }).catch(() => { if (live) setOn(false); });
    return () => { live = false; };
  }, []);

  function search(v: string) {
    setQ(v); setPicked(null);
    if (timer.current) clearTimeout(timer.current);
    if (v.trim().length < 2) { setList([]); setMsg(""); return; }
    timer.current = setTimeout(async () => {
      setBusy(true);
      const r = await fetch(`/api/companies-house?q=${encodeURIComponent(v.trim())}`, { cache: "no-store" }).catch(() => null);
      const j = r ? await r.json().catch(() => null) : null;
      setBusy(false);
      if (!r?.ok) { setList([]); setMsg(j?.error ?? "Couldn't reach Companies House"); return; }
      setList(j.companies ?? []); setMsg(j.companies?.length ? "" : "No companies found. A sole trader or partnership won't be on Companies House: type their details below.");
    }, 350);
  }

  if (!on) return null;
  return (
    <div className="rounded border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
      <label htmlFor="ch-lookup" className="block text-xs font-medium" style={{ color: "var(--psg-muted)" }}>Find on Companies House (fills the registered name, address and company number)</label>
      <input id="ch-lookup" value={q} onChange={e => search(e.target.value)} placeholder="Company name or number" autoComplete="off"
        className="w-full rounded px-3 py-2 text-sm text-white border" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }} />
      {busy && <p className="text-xs" style={{ color: "var(--psg-muted)" }}>Looking…</p>}
      {picked && <p className="text-xs" style={{ color: "#4ade80" }}>Filled in from Companies House: {picked}. Check it before saving.</p>}
      {msg && !busy && <p className="text-xs" style={{ color: "var(--psg-muted)" }}>{msg}</p>}
      {!picked && list.length > 0 && (
        <ul className="max-h-56 overflow-y-auto divide-y rounded border" style={{ borderColor: "var(--psg-card-border)" }}>
          {list.map(c => (
            <li key={c.number} style={{ borderColor: "var(--psg-card-border)" }}>
              <button type="button" onClick={() => { onPick(c); setPicked(c.name); setList([]); }} className="w-full text-left px-3 py-2 hover:bg-white/5">
                <span className="text-sm text-white">{c.name}</span>
                <span className="text-xs ml-2" style={{ color: c.status === "active" ? "var(--psg-muted)" : "#f87171" }}>{c.number} · {c.status ? c.status.charAt(0).toUpperCase() + c.status.slice(1).replace(/-/g, " ") : "status unknown"}</span>
                <span className="block text-xs" style={{ color: "var(--psg-muted)" }}>{c.address.replace(/\n/g, ", ")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
