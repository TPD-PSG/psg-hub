"use client";

// Events stage 2.2 (19 Dec 2026, mock-up "Suppliers and kit"): load-in and load-out (the production's haulage,
// booked with Night Run), kit and crew (Rentals hires and sub-hires, crew bookings, hotels), the power plan,
// accreditation and the supplier schedule.
import { useEffect, useState } from "react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { PASS_GROUPS, PASS_ISSUERS, passTotal, type Passes, type PowerPlan, type ScheduleRow } from "@/lib/eventsCore";
import { inputStyle } from "../eventUi";

type Kit = {
  kit: { id: number; number: string; title: string; status: string; items: number; clashes: string[]; link: string; pullSheet: string }[];
  subHires: { id: number; hire: string; what: string; quantity: number; from: string | null; status: string }[];
  crew: { needed: number; booked: number; plans: { id: number; name: string; status: string; link: string }[] };
  hotels: { name: string; rooms: number; from: string; to: string }[];
  haulage: { id: number; at: string; what: string | null; with: string; route: string }[];
  power: PowerPlan; passes: Passes; schedule: ScheduleRow[]; canEdit: boolean;
};

const tz = { timeZone: "Europe/London" } as const;
const whenTime = (v: string) => new Date(v).toLocaleString("en-GB", { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit", ...tz });
const dayLabel = (v: string) => new Date(v).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", ...tz });
const shortDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const muted = { color: "var(--nl-text-muted)" } as const;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-2 text-sm" style={{ borderTop: "1px solid var(--nl-border)" }}>
      <span className="nl-caps shrink-0" style={{ width: 112 }}>{label}</span>
      <span className="flex-1 min-w-0">{children}</span>
    </div>
  );
}

export default function KitPanels({ eventId, refreshKey }: { eventId: number; refreshKey: number }) {
  const url = `/api/event-records/${eventId}/kit`;
  const [d, setD] = useState<Kit | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<"power" | "passes" | null>(null);
  useEffect(() => {
    fetch(url).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setError(j.error ?? "Couldn't load kit and crew"); }).catch(() => setError("Couldn't load kit and crew"));
  }, [url, refreshKey]);
  async function save(body: unknown) {
    setError("");
    const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error ?? "That didn't save"); return false; }
    setD(j); return true;
  }
  if (error && !d) return <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>;
  if (!d) return null;
  const items = d.kit.reduce((s, h) => s + h.items, 0), clashes = d.kit.reduce((s, h) => s + h.clashes.length, 0);
  const p = d.power, hasPower = Object.values(p).some(Boolean);

  return (
    <>
      {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
      <Panel title="Load-in and load-out">
        {!d.haulage.length ? <p className="text-sm m-0" style={muted}>No haulage yet. Add the Night Run bookings in Haulage and they show here.</p> : (
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <thead><tr className="nl-caps text-left">{["When", "What", "With"].map(h => <th key={h} className="py-1 pr-2 font-normal">{h}</th>)}</tr></thead>
            <tbody>{d.haulage.map(m => (
              <tr key={m.id} style={{ borderTop: "1px solid var(--nl-border)" }}>
                <td className="py-2 pr-2 whitespace-nowrap">{whenTime(m.at)}</td>
                <td className="py-2 pr-2">{m.what || "Haulage"}<div className="text-xs" style={muted}>{m.route}</div></td>
                <td className="py-2">{m.with}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
        <div className="mt-3"><Button kind="outline" href={`/events/${eventId}?section=haulage`}>Open Haulage</Button></div>
      </Panel>

      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
        <Panel title="Kit and crew">
          <Row label="Rentals stock">
            {!d.kit.length ? <span style={muted}>No hire linked yet. In Rentals, pick this event as the hire&apos;s production.</span> : (
              <>{`${items} items`}{clashes > 0 && <> · <Chip tone="bad">{`${clashes} ${clashes === 1 ? "clash" : "clashes"}`}</Chip></>}
                {d.kit.map(h => <div key={h.id} className="text-xs" style={muted}><a className="nl-focus underline" href={h.link}>{h.number}</a> {h.title}{h.clashes.length ? ` · short: ${h.clashes.join(", ")}` : ""}</div>)}</>
            )}
          </Row>
          <Row label="Sub-hires">{!d.subHires.length ? <span style={muted}>None</span> : d.subHires.map(s => <div key={s.id}>{`${s.what} × ${s.quantity}`}{s.from && <span style={muted}>{` from ${s.from}`}</span>} <span className="text-xs" style={muted}>· {s.status}</span></div>)}</Row>
          <Row label="Crew">
            {!d.crew.needed && !d.crew.booked ? <span style={muted}>No crew booking yet</span> : `${d.crew.booked} of ${d.crew.needed} booked via crew offers`}
            {d.crew.plans.map(c => <div key={c.id} className="text-xs"><a className="nl-focus underline" href={c.link}>{c.name}</a> <span style={muted}>· {c.status}</span></div>)}
          </Row>
          <Row label="Hotels">{!d.hotels.length ? <span style={muted}>None booked</span> : d.hotels.map(h => <div key={h.name}>{`${h.name}, ${h.rooms} ${h.rooms === 1 ? "room" : "rooms"}, ${shortDay(h.from)}–${shortDay(h.to)}`}</div>)}</Row>
          {d.kit[0] && <div className="mt-3"><Button kind="outline" href={d.kit[0].pullSheet}>Open pull sheet</Button></div>}
        </Panel>

        <Panel title="Power plan">
          {!hasPower ? <p className="text-sm m-0" style={muted}>No power plan yet.</p> : (
            <>
              <Row label="Generators">{p.generators || "–"}</Row>
              <Row label="Fuel">{[p.fuel, p.refuel && `refuel ${p.refuel}`].filter(Boolean).join(" · ") || "–"}</Row>
              <Row label="Distribution">{p.distribution || "–"}</Row>
              {p.notes && <Row label="Notes"><span style={{ whiteSpace: "pre-wrap" }}>{p.notes}</span></Row>}
            </>
          )}
          {d.canEdit && <div className="mt-3"><Button kind="outline" onClick={() => setEditing("power")}>{hasPower ? "Edit power plan" : "Add power plan"}</Button></div>}
        </Panel>

        <Panel title="Accreditation and wristbands">
          {!d.passes.groups.length ? <p className="text-sm m-0" style={muted}>No passes planned yet.</p> : d.passes.groups.map(g => (
            <Row key={g.group} label={g.group}>{g.count != null ? String(g.count) : "–"}{g.access && <span style={muted}>{` · ${g.access}`}</span>}</Row>
          ))}
          <Row label="Issued with">{PASS_ISSUERS[d.passes.issuedWith]}{passTotal(d.passes) > 0 && <span style={muted}>{` · ${passTotal(d.passes)} in all`}</span>}</Row>
          {d.canEdit && <div className="mt-3"><Button kind="outline" onClick={() => setEditing("passes")}>Edit passes</Button></div>}
        </Panel>
      </div>

      <Panel title="Supplier schedule">
        {!d.schedule.length ? <p className="text-sm m-0" style={muted}>Arrival and departure times on bookings, and haulage, build the schedule.</p> : (
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <tbody>{d.schedule.map((s, i) => {
              const newDay = i === 0 || dayLabel(d.schedule[i - 1].at) !== dayLabel(s.at);
              return (
                <tr key={i} style={{ borderTop: "1px solid var(--nl-border)" }}>
                  <td className="py-1.5 pr-2 whitespace-nowrap font-semibold" style={{ width: 110 }}>{newDay ? dayLabel(s.at) : ""}</td>
                  <td className="py-1.5 pr-2 tabular-nums" style={{ width: 60 }}>{new Date(s.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", ...tz })}</td>
                  <td className="py-1.5 pr-2"><Chip tone={s.kind === "arrive" ? "good" : s.kind === "leave" ? "warn" : undefined}>{s.kind === "arrive" ? "Arrives" : s.kind === "leave" ? "Leaves" : "Haulage"}</Chip></td>
                  <td className="py-1.5 pr-2">{s.who}</td>
                  <td className="py-1.5" style={muted}>{s.what}</td>
                </tr>
              );
            })}</tbody>
          </table>
        )}
      </Panel>

      {editing === "power" && <PowerModal value={d.power} onClose={() => setEditing(null)} onSave={async v => { if (await save({ power: v })) setEditing(null); }} />}
      {editing === "passes" && <PassesModal value={d.passes} crewBooked={d.crew.booked} onClose={() => setEditing(null)} onSave={async v => { if (await save({ passes: v })) setEditing(null); }} />}
    </>
  );
}

function PowerModal({ value, onClose, onSave }: { value: PowerPlan; onClose: () => void; onSave: (v: PowerPlan) => void }) {
  const [f, setF] = useState(value);
  const field = (k: keyof PowerPlan, label: string, ph: string) => (
    <label className="flex flex-col text-xs gap-1">{label}<input style={inputStyle} value={f[k]} placeholder={ph} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>
  );
  return (
    <Modal title="Power plan" onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={e => { e.preventDefault(); onSave(f); }}>
        {field("generators", "Generators", "2 × 100 kVA + backup")}
        <div className="grid gap-2" style={{ gridTemplateColumns: "2fr 1fr" }}>{field("fuel", "Fuel", "400 litres a day")}{field("refuel", "Refuel", "07:00")}</div>
        {field("distribution", "Distribution", "Plan v1 from the power supplier")}
        <label className="flex flex-col text-xs gap-1">Notes<textarea rows={3} style={inputStyle} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Save</Button></div>
      </form>
    </Modal>
  );
}

function PassesModal({ value, crewBooked, onClose, onSave }: { value: Passes; crewBooked: number; onClose: () => void; onSave: (v: Passes) => void }) {
  const start = value.groups.length ? value.groups : [
    { group: "Crew", count: crewBooked || null, access: "All areas, backstage" }, { group: "Artists", count: null, access: "" }, { group: "Suppliers", count: null, access: "Build only" },
  ];
  const [groups, setGroups] = useState(start.map(g => ({ ...g, count: g.count == null ? "" : String(g.count) })));
  const [issuedWith, setIssuedWith] = useState(value.issuedWith);
  const set = (i: number, patch: Partial<(typeof groups)[number]>) => setGroups(gs => gs.map((g, j) => (j === i ? { ...g, ...patch } : g)));
  return (
    <Modal title="Accreditation and wristbands" onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={e => { e.preventDefault(); onSave({ groups: groups.map(g => ({ group: g.group, count: g.count === "" ? null : Number(g.count), access: g.access })), issuedWith }); }}>
        <datalist id="pass-groups">{PASS_GROUPS.map(g => <option key={g} value={g} />)}</datalist>
        {groups.map((g, i) => (
          <div key={i} className="grid gap-2 items-end" style={{ gridTemplateColumns: "minmax(0,1.2fr) minmax(0,0.6fr) minmax(0,2fr) auto" }}>
            <label className="flex flex-col text-xs gap-1">Group<input list="pass-groups" style={inputStyle} value={g.group} onChange={e => set(i, { group: e.target.value })} /></label>
            <label className="flex flex-col text-xs gap-1">How many<input type="number" min={0} style={inputStyle} value={g.count} onChange={e => set(i, { count: e.target.value })} /></label>
            <label className="flex flex-col text-xs gap-1">Where they can go<input style={inputStyle} value={g.access} onChange={e => set(i, { access: e.target.value })} /></label>
            <button type="button" aria-label={`Remove ${g.group || "this group"}`} className="nl-focus" style={{ background: "none", border: 0, color: "var(--nl-text-muted)", cursor: "pointer", padding: "8px 4px" }} onClick={() => setGroups(gs => gs.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        <div><Button kind="outline" onClick={() => setGroups(gs => [...gs, { group: "", count: "", access: "" }])}>Add a group</Button></div>
        <label className="flex flex-col text-xs gap-1">Issued with
          <select style={inputStyle} value={issuedWith} onChange={e => setIssuedWith(e.target.value as Passes["issuedWith"])}>{Object.entries(PASS_ISSUERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Save</Button></div>
      </form>
    </Modal>
  );
}
