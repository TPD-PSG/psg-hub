"use client";

// Assets stage 4 (15 Dec 2026): new starters and their kit, the kit lists per role, and everyone with
// company kit out (leavers must hand it all back first).
import Link from "next/link";
import { useEffect, useState } from "react";
import { fmtDate } from "@/lib/format";
import { btn, btnMain, card, inp, muted, send, typeLabel } from "../ui";

type Starter = {
  applicantId: number; name: string; jobTitle: string; startDate: string; company: string; staffUserId: number | null; role: string | null; kitList: string[]; kitTicked: boolean;
  setAside: { id: number; asset: { id: number; number: string; name: string; type: string } }[];
  issued: { id: number; number: string; name: string; signedAt: string | null }[];
};
type Data = {
  kits: { role: string; items: string[] }[];
  starters: Starter[];
  spare: { id: number; number: string; name: string; type: string }[];
  people: { name: string; userId: number | null; deactivated: boolean; kit: { id: number; number: string; name: string; signed: boolean }[] }[];
  canSeeStarters: boolean;
};

function StarterCard({ s, spare, onData }: { s: Starter; spare: Data["spare"]; onData: (d: Data) => void }) {
  const [pick, setPick] = useState("");
  async function add() { const j = await send("/api/assets/starters", "POST", { setAside: { applicantId: s.applicantId, assetId: Number(pick) } }); if (j) { onData(j); setPick(""); } }
  async function clear(id: number) { const j = await send("/api/assets/starters", "POST", { clear: id }); if (j) onData(j); }
  return (
    <section className="rounded-lg border p-4 flex flex-col gap-2" style={card}>
      <div className="flex flex-wrap justify-between gap-2">
        <div>
          <strong className="text-white">{s.name}</strong> <span style={muted}>· {s.jobTitle} · {s.company}</span>
          <p className="text-sm m-0" style={muted}>Starts {fmtDate(s.startDate)}{s.staffUserId ? " · on the Hub now" : ""}</p>
        </div>
        {s.kitTicked && <span className="text-sm" style={{ color: "#7FE0A8" }}>Kit ticked on their checklist</span>}
      </div>
      <p className="text-sm m-0" style={muted}>{s.role ? <>Kit for a {s.role}: <span className="text-white">{s.kitList.join(", ") || "nothing listed"}</span></> : "No kit list matches this role: add one below."}</p>
      {s.setAside.length > 0 && (
        <ul className="m-0 pl-4 text-sm">
          {s.setAside.map(a => (
            <li key={a.id} className="text-white">Set aside: <Link href={`/assets/${a.asset.number}`} style={{ color: "#C9D2F0" }}>{a.asset.number} {a.asset.name}</Link> <span style={muted}>({typeLabel(a.asset.type)})</span> · <Link href={`/assets/${a.asset.number}`} style={{ color: "#C9D2F0" }}>issue on the day</Link> · <button type="button" onClick={() => void clear(a.id)} className="underline" style={{ background: "none", border: 0, color: "#C9D2F0" }}>put back</button></li>
          ))}
        </ul>
      )}
      {s.issued.length > 0 && <p className="text-sm m-0" style={muted}>Has: {s.issued.map(i => `${i.number} ${i.name}${i.signedAt ? "" : " (not signed yet)"}`).join(", ")}</p>}
      <span className="flex flex-wrap gap-2 items-center">
        <select value={pick} onChange={e => setPick(e.target.value)} style={{ ...inp, width: 320 }} aria-label={`Spare kit to set aside for ${s.name}`}>
          <option value="">Spare kit to set aside…</option>
          {spare.map(a => <option key={a.id} value={a.id}>{a.number} {a.name} ({typeLabel(a.type)})</option>)}
        </select>
        <button type="button" disabled={!pick} onClick={() => void add()} style={btnMain}>Set aside</button>
      </span>
    </section>
  );
}

function KitLists({ kits, onData }: { kits: Data["kits"]; onData: (d: Data) => void }) {
  const [rows, setRows] = useState(() => kits.map(k => ({ role: k.role, items: k.items.join(", ") })));
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { const j = await send("/api/assets/starters", "PUT", { kits: rows.filter(r => r.role.trim()).map(r => ({ role: r.role, items: r.items.split(",").map(x => x.trim()).filter(Boolean) })) }); if (j) onData(j); }
    finally { setBusy(false); }
  }
  return (
    <section className="rounded-lg border p-4 flex flex-col gap-2" style={card} aria-label="Kit lists per role">
      <h2 className="text-lg font-bold text-white m-0">Kit list for each role</h2>
      <p className="text-sm m-0" style={muted}>Matched to a new starter&apos;s job title: &ldquo;Production Manager&rdquo; fits &ldquo;Senior Production Manager&rdquo;. Separate items with commas.</p>
      {rows.map((r, i) => (
        <span key={i} className="flex flex-wrap gap-2">
          <input value={r.role} onChange={e => setRows(x => x.map((y, j) => (j === i ? { ...y, role: e.target.value } : y)))} placeholder="Role, e.g. Production Manager" style={{ ...inp, width: 240 }} aria-label="Role" maxLength={80} />
          <input value={r.items} onChange={e => setRows(x => x.map((y, j) => (j === i ? { ...y, items: e.target.value } : y)))} placeholder="Laptop, phone, hi-vis, safety boots" style={{ ...inp, flex: 1, minWidth: 260 }} aria-label="Kit" />
          <button type="button" onClick={() => setRows(x => x.filter((_, j) => j !== i))} style={btn}>Remove</button>
        </span>
      ))}
      <span className="flex gap-2">
        <button type="button" onClick={() => setRows(x => [...x, { role: "", items: "" }])} style={btn}>Add a role</button>
        <button type="button" disabled={busy} onClick={() => void save()} style={btnMain}>{busy ? "Saving…" : "Save kit lists"}</button>
      </span>
    </section>
  );
}

export default function StartersView() {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [v, setV] = useState(0);
  useEffect(() => {
    fetch("/api/assets/starters").then(r => (r.ok ? r.json() : Promise.reject())).then(setData).catch(() => setFailed(true));
  }, []);
  if (failed) return <p className="text-sm" style={{ color: "#FFB4A8" }}>This didn&apos;t load. Refresh to try again.</p>;
  if (!data) return <p className="text-sm" style={muted}>Loading…</p>;
  const onData = (d: Data) => { setData(d); setV(x => x + 1); };
  return (
    <div className="flex flex-col gap-5">
      {data.canSeeStarters && (
        <div className="flex flex-col gap-3">
          <h2 className="text-lg font-bold text-white m-0">New starters</h2>
          {data.starters.length ? data.starters.map(s => <StarterCard key={s.applicantId} s={s} spare={data.spare} onData={onData} />)
            : <p className="text-sm m-0" style={muted}>No one with a signed offer is starting soon. They show here from Recruitment once they sign.</p>}
        </div>
      )}
      <section className="rounded-lg border p-4 flex flex-col gap-2" style={card} aria-label="Who has kit">
        <h2 className="text-lg font-bold text-white m-0">Who has company kit</h2>
        <p className="text-sm m-0" style={muted}>A leaver must hand all of theirs back before they can be deactivated.</p>
        {data.people.length ? (
          <ul className="m-0 pl-4 text-sm flex flex-col gap-1">
            {data.people.map(p => (
              <li key={`${p.userId ?? p.name}`} className="text-white">
                <strong>{p.name}</strong>{p.deactivated && <span style={{ color: "#FFB4A8" }}> (deactivated: get this back)</span>}: {p.kit.map((k, i) => <span key={k.id}>{i ? ", " : ""}<Link href={`/assets/${k.number}`} style={{ color: "#C9D2F0" }}>{k.number} {k.name}</Link>{!k.signed && <span style={{ color: "#F2C46B" }}> (not signed)</span>}</span>)}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm m-0" style={muted}>No kit is issued to anyone yet.</p>}
      </section>
      <KitLists key={v} kits={data.kits} onData={onData} />
    </div>
  );
}
