"use client";

// Storage, stage 4 (9 Dec 2026): check in a booking's items. One at a time (photos, details,
// condition, space and position, OK for a high unit; save and print its label), or faster from an
// Excel/CSV load list, a TWS build's pieces or Rentals barcodes. Then finish the check-in with the
// staff and hours, and send the client their inventory.
import Link from "next/link";
import { useMemo, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { CONDITIONS, ITEM_KINDS, MAX_ITEM_PHOTOS, type ItemIn } from "@/lib/storageItemsCore";
import { card, inp, lbl, muted, send } from "../../BookingForm";
import StorageTabs from "../../../StorageTabs";
import { btn, btnMain, CondBadge, fileAsDataUrl, kindLabel, photosFor, type ItemRow, type MoveRow, type RequestRow, type SpaceOpt } from "../../../items/ui";

export type ItemsData = {
  booking: { id: number; number: string; status: string; client: { name: string } | null; contactName: string | null; contactEmail: string | null; production: { name: string } | null; spaces: { space: SpaceOpt }[] };
  block: string | null; canEdit: boolean; items: ItemRow[]; moves: MoveRow[]; requests: RequestRow[];
};

type Form = Record<"name" | "kind" | "quantity" | "lengthMm" | "widthMm" | "heightMm" | "weightKg" | "clientRef" | "value" | "condition" | "conditionNote" | "position", string> & { highUnitOk: boolean; spaceId: string };

export default function CheckIn({ initial }: { initial: ItemsData }) {
  const b = initial.booking;
  const spaces = b.spaces.map(s => s.space);
  const blank = (keep?: Form): Form => ({ name: "", kind: keep?.kind ?? "scenery", quantity: "1", lengthMm: "", widthMm: "", heightMm: "", weightKg: "", clientRef: "", value: "", condition: "good", conditionNote: "", position: "", highUnitOk: false, spaceId: keep?.spaceId ?? (spaces.length === 1 ? String(spaces[0].id) : "") });
  const [data, setData] = useState(initial);
  const [f, setF] = useState<Form>(blank());
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof Form, v: string | boolean) => setF(x => ({ ...x, [k]: v }));
  const open = data.moves.find(m => m.direction === "in" && !m.finishedAt) ?? null;
  const thisTime = useMemo(() => (open ? data.items.filter(i => open.items.some(x => x.itemId === i.id)) : []), [data, open]);
  const space = spaces.find(s => String(s.id) === f.spaceId);
  const who = b.client?.name ?? b.contactName ?? "No client";

  async function save(print: boolean) {
    setErr(null);
    if (!f.name.trim()) { setErr("Give the item a name"); return; }
    setBusy(true);
    try {
      const photos = files.length ? await photosFor(files) : [];
      const res = await fetch(`/api/storage/bookings/${b.id}/items`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, spaceId: f.spaceId || null, photos }) }).catch(() => null);
      const j = res ? await res.json().catch(() => ({})) : {};
      if (!res?.ok) { setErr(j.error ?? "That didn't save. Check your connection and try again."); return; }
      setData(d => ({ ...d, items: j.items, moves: j.moves, requests: j.requests, block: null }));
      setF(blank(f)); setFiles([]);
      if (print && j.made?.[0]) window.open(`/storage/labels?items=${j.made[0].id}&size=small`, "_blank");
    } finally { setBusy(false); }
  }

  if (data.block) return (
    <div className="flex flex-col gap-5">
      <Head b={b} who={who} />
      <div role="status" className="text-sm p-3 rounded" style={{ background: "rgba(242,196,107,0.12)", border: "1px solid #F2C46B", color: "#F2C46B" }}>{data.block}</div>
      <Link href={`/storage/bookings/${b.id}`} style={{ color: "#C9D2F0" }}>Back to {b.number}</Link>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <Head b={b} who={who} />
      <div className="grid gap-4 items-start" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
        <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Check in an item">
          <h2 className="text-base font-bold text-white m-0">Item {thisTime.length + 1}{open ? " on this check-in" : ""}</h2>
          <label className={lbl} style={muted}>Photos (up to {MAX_ITEM_PHOTOS}: the camera, or files)
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple onChange={e => { setFiles(x => [...x, ...Array.from(e.target.files ?? [])].slice(0, MAX_ITEM_PHOTOS)); e.target.value = ""; }} className="text-sm" />
          </label>
          {files.length > 0 && <span className="text-xs flex gap-2 items-center" style={muted}>{files.length} photo{files.length === 1 ? "" : "s"} ready <button type="button" onClick={() => setFiles([])} style={{ color: "#F49AA8", fontWeight: 700 }}>Clear</button></span>}
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
            <label className={lbl} style={muted}>Item<input value={f.name} onChange={e => set("name", e.target.value)} placeholder="e.g. Truck 2 wall" style={inp} /></label>
            <label className={lbl} style={muted}>Type<select value={f.kind} onChange={e => set("kind", e.target.value)} style={inp}>{Object.entries(ITEM_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className={lbl} style={muted}>Quantity<input inputMode="numeric" value={f.quantity} onChange={e => set("quantity", e.target.value)} style={inp} /></label>
            <label className={lbl} style={muted}>Client reference<input value={f.clientRef} onChange={e => set("clientRef", e.target.value)} placeholder="their label or piece no." style={inp} /></label>
            <label className={lbl} style={muted}>Length mm<input inputMode="numeric" value={f.lengthMm} onChange={e => set("lengthMm", e.target.value)} style={inp} /></label>
            <label className={lbl} style={muted}>Width mm<input inputMode="numeric" value={f.widthMm} onChange={e => set("widthMm", e.target.value)} style={inp} /></label>
            <label className={lbl} style={muted}>Height mm<input inputMode="numeric" value={f.heightMm} onChange={e => set("heightMm", e.target.value)} style={inp} /></label>
            <label className={lbl} style={muted}>Weight kg<input inputMode="decimal" value={f.weightKg} onChange={e => set("weightKg", e.target.value)} style={inp} /></label>
            <label className={lbl} style={muted}>Value £ (client insures)<input inputMode="decimal" value={f.value} onChange={e => set("value", e.target.value)} placeholder="optional" style={inp} /></label>
          </div>
          <fieldset className="flex flex-col gap-1.5 m-0 p-0 border-0">
            <legend className="text-xs font-semibold mb-1.5" style={muted}>Condition on arrival</legend>
            <div className="flex gap-2">
              {(["good", "marked", "damaged"] as const).map(c => (
                <button key={c} type="button" aria-pressed={f.condition === c} onClick={() => set("condition", c)} className="flex-1 py-2 rounded text-sm"
                  style={f.condition === c ? { background: "#C9D2F0", color: "#000C3B", fontWeight: 800 } : { border: "1px solid #22307A", color: "var(--psg-muted)" }}>{CONDITIONS[c]}</button>
              ))}
            </div>
            {f.condition !== "good" && <input value={f.conditionNote} onChange={e => set("conditionNote", e.target.value)} placeholder="What and where, e.g. scuff on the top edge" aria-label="What the marks or damage are" style={inp} />}
          </fieldset>
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
            <label className={lbl} style={muted}>Space<select value={f.spaceId} onChange={e => set("spaceId", e.target.value)} style={inp}>
              {spaces.length > 1 && <option value="">Pick one</option>}
              {spaces.map(s => <option key={s.id} value={s.id}>{s.code}{s.stackedOnId ? " (high unit)" : ""}</option>)}
            </select></label>
            <label className={lbl} style={muted}>Where in it<input value={f.position} onChange={e => set("position", e.target.value)} placeholder="e.g. Back left" style={inp} /></label>
          </div>
          <label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={f.highUnitOk} onChange={e => set("highUnitOk", e.target.checked)} style={{ width: 16, height: 16 }} />OK for a high unit (top of a double stack)</label>
          {space?.stackedOnId && !f.highUnitOk && <p className="text-xs m-0" style={{ color: "#F2C46B" }}>{space.code} is a high unit: only items marked OK for a high unit can go in.</p>}
          {err && <p role="alert" className="text-sm m-0" style={{ color: "#F49AA8" }}>{err}</p>}
          <div className="flex gap-2 flex-wrap">
            <button type="button" disabled={busy} onClick={() => void save(true)} style={btnMain}>Save and print label</button>
            <button type="button" disabled={busy} onClick={() => void save(false)} style={btn}>Save and next</button>
          </div>
        </section>

        <div className="flex flex-col gap-4">
          <section className="rounded-lg border p-4 flex flex-col gap-2" style={card} aria-label="Label">
            <h2 className="text-base font-bold text-white m-0">Label</h2>
            <div style={{ background: "#fff", color: "#000C3B", padding: 12, display: "grid", gridTemplateColumns: "72px 1fr", gap: 12, alignItems: "center", borderRadius: 4 }}>
              <div aria-hidden="true" style={{ width: 72, height: 72, background: "repeating-conic-gradient(#000C3B 0 25%, #fff 0 50%) 0 0/12px 12px", border: "3px solid #000C3B" }} />
              <div className="flex flex-col" style={{ gap: 2, minWidth: 0 }}>
                <strong style={{ fontSize: 16 }}>SB-next</strong>
                <span style={{ fontSize: 12 }}>{who}{b.production ? ` · ${b.production.name}` : ""}</span>
                <span style={{ fontSize: 12 }}>{f.name || "Item"}</span>
                <span style={{ fontSize: 12 }}>{[space?.code, f.position].filter(Boolean).join(" · ") || "Space"}</span>
                <span style={{ fontSize: 9, letterSpacing: "0.2em" }}>PSG STORAGE</span>
              </div>
            </div>
            <p className="text-xs m-0" style={muted}>100 × 150 mm or A4. The code stays with the item for good, so it can go out to a show and come back.</p>
          </section>
          <FasterWays b={b} spaces={spaces} onDone={j => setData(d => ({ ...d, items: j.items, moves: j.moves, requests: j.requests }))} />
          <section className="rounded-lg border p-4 flex flex-col gap-2" style={card} aria-label="Checked in so far">
            <h2 className="text-base font-bold text-white m-0">Checked in so far{thisTime.length ? ` (${thisTime.length})` : ""}</h2>
            {thisTime.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing yet on this check-in.</p> : (
              <ul className="list-none m-0 p-0 flex flex-col">
                {[...thisTime].reverse().map(i => (
                  <li key={i.id} className="flex justify-between gap-2 py-2 text-sm" style={{ borderTop: "1px solid #22307A" }}>
                    <span style={{ minWidth: 0 }}><Link href={`/storage/items/${encodeURIComponent(i.code)}`} style={{ color: "#C9D2F0", fontFamily: "monospace", fontSize: 12 }}>{i.code}</Link> {i.name}{i.quantity > 1 ? ` (${i.quantity})` : ""}</span>
                    <CondBadge c={i.condition} />
                  </li>
                ))}
              </ul>
            )}
            {open && thisTime.length > 0 && <Finish bookingId={b.id} move={open} items={thisTime} hasEmail={!!b.contactEmail} onDone={j => setData(d => ({ ...d, items: j.items, moves: j.moves, requests: j.requests }))} />}
          </section>
        </div>
      </div>
    </div>
  );
}

function Head({ b, who }: { b: ItemsData["booking"]; who: string }) {
  return (<>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-white m-0">Check in items</h1>
        <p className="text-sm m-0" style={muted}><Link href={`/storage/bookings/${b.id}`} style={{ color: "#C9D2F0" }}>{b.number}</Link> · {who}{b.production ? ` · ${b.production.name}` : ""} · into {b.spaces.map(s => s.space.code).join(", ")}</p>
      </div>
    </div>
    <StorageTabs on="/storage/items" />
  </>);
}

type Fresh = { items: ItemRow[]; moves: MoveRow[]; requests: RequestRow[] };

function Finish({ bookingId, move, items, hasEmail, onDone }: { bookingId: number; move: MoveRow; items: ItemRow[]; hasEmail: boolean; onDone: (j: Fresh) => void }) {
  const [staff, setStaff] = useState("2");
  const [hours, setHours] = useState("");
  const [signedBy, setSignedBy] = useState("");
  const [tell, setTell] = useState(true);
  const [busy, setBusy] = useState(false);
  async function finish() {
    setBusy(true);
    try {
      const j = await send(`/api/storage/bookings/${bookingId}/moves`, "POST", { action: "finish", moveId: move.id, staff, hours, signedBy, sendClient: tell });
      if (!j) return;
      onDone(j);
      await alertDialog(`${items.length} item${items.length === 1 ? "" : "s"} checked in.${tell ? (j.emailed ? ` Inventory emailed to ${j.emailed}.` : " The client's logins were told; no email went (no address, or email isn't set up).") : ""}`);
    } finally { setBusy(false); }
  }
  return (
    <div className="flex flex-col gap-2 mt-2 pt-3" style={{ borderTop: "1px solid #22307A" }}>
      <strong className="text-sm text-white">Finish this check-in</strong>
      <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <label className={lbl} style={muted}>Staff unloading<input inputMode="numeric" value={staff} onChange={e => setStaff(e.target.value)} style={inp} /></label>
        <label className={lbl} style={muted}>Hours<input inputMode="decimal" value={hours} onChange={e => setHours(e.target.value)} style={inp} /></label>
      </div>
      <label className={lbl} style={muted}>Signed for by (driver or client)<input value={signedBy} onChange={e => setSignedBy(e.target.value)} style={inp} /></label>
      <label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={tell} onChange={e => setTell(e.target.checked)} style={{ width: 16, height: 16 }} />Send the client their inventory{hasEmail ? "" : " (their logins are told; add an email on the booking to email it)"}</label>
      <button type="button" disabled={busy} onClick={() => void finish()} style={btnMain}>Finish and send client the inventory</button>
    </div>
  );
}

function FasterWays({ b, spaces, onDone }: { b: ItemsData["booking"]; spaces: SpaceOpt[]; onDone: (j: Fresh) => void }) {
  const [how, setHow] = useState<"" | "file" | "tws" | "rentals">("");
  const [spaceId, setSpaceId] = useState(spaces.length === 1 ? String(spaces[0].id) : "");
  const [rows, setRows] = useState<{ row: number; item?: Partial<ItemIn>; error?: string }[] | null>(null);
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [jobs, setJobs] = useState<{ id: number; number: string | null; title: string; client: string | null; pieces: number; theirs: boolean }[] | null>(null);
  const [jobId, setJobId] = useState("");
  const [codes, setCodes] = useState("");
  const [busy, setBusy] = useState(false);

  const pickHow = async (h: typeof how) => {
    setHow(h); setRows(null);
    if (h === "tws" && !jobs) { const j = await send(`/api/storage/bookings/${b.id}/items/import`, "GET"); if (j) setJobs(j.jobs); }
  };
  async function readFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const j = await send(`/api/storage/bookings/${b.id}/items/import`, "POST", { kind: "file", name: file.name, dataUrl: await fileAsDataUrl(file) });
      if (j) { setRows(j.rows); setSkip(new Set(j.rows.filter((r: { error?: string }) => r.error).map((r: { row: number }) => r.row))); }
    } finally { setBusy(false); }
  }
  async function go(body: Record<string, unknown>, url = `/api/storage/bookings/${b.id}/items/import`) {
    setBusy(true);
    try {
      const j = await send(url, "POST", { ...body, spaceId: spaceId || null });
      if (!j) return;
      onDone(j);
      await alertDialog(`${j.made.length} item${j.made.length === 1 ? "" : "s"} checked in${j.skipped ? ` (${j.skipped} already in storage)` : ""}. Print their labels from the booking.`);
      setRows(null); setCodes(""); setHow("");
    } finally { setBusy(false); }
  }
  const good = rows?.filter(r => r.item && !skip.has(r.row)) ?? [];

  return (
    <section className="rounded-lg border p-4 flex flex-col gap-2" style={card} aria-label="Faster ways in">
      <h2 className="text-base font-bold text-white m-0">Faster ways in</h2>
      <div className="flex gap-2 flex-wrap">
        {([["file", "From a load list (Excel or CSV)"], ["tws", "From a TWS build"], ["rentals", "From PSG Rentals"]] as const).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={how === k} onClick={() => void pickHow(k)} style={how === k ? btnMain : btn}>{l}</button>
        ))}
      </div>
      {how && spaces.length > 1 && (
        <label className={lbl} style={muted}>They all go in<select value={spaceId} onChange={e => setSpaceId(e.target.value)} style={inp}><option value="">Pick a space</option>{spaces.map(s => <option key={s.id} value={s.id}>{s.code}{s.stackedOnId ? " (high unit)" : ""}</option>)}</select></label>
      )}
      {how === "file" && (<>
        <label className={lbl} style={muted}>One row per item, with headings like Item, Type, Qty, L, W, H, Weight, Ref
          <input type="file" accept=".xlsx,.csv" disabled={busy} onChange={e => { void readFile(e.target.files?.[0]); e.target.value = ""; }} className="text-sm" />
        </label>
        {rows && (
          <div className="flex flex-col gap-2">
            <div style={{ maxHeight: 260, overflow: "auto" }}>
              <table className="w-full text-xs" style={{ borderCollapse: "collapse" }}>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.row} style={{ borderTop: "1px solid #22307A" }}>
                      <td className="py-1 pr-2"><input type="checkbox" disabled={!r.item} checked={!!r.item && !skip.has(r.row)} aria-label={`Include row ${r.row}`} onChange={() => setSkip(s => { const n = new Set(s); if (n.has(r.row)) n.delete(r.row); else n.add(r.row); return n; })} /></td>
                      <td className="py-1 pr-2" style={muted}>{r.row}</td>
                      {r.item ? <><td className="py-1 pr-2 text-white">{r.item.name}</td><td className="py-1 pr-2">{kindLabel(r.item.kind ?? "other")}</td><td className="py-1">{r.item.quantity}</td></>
                        : <td colSpan={3} className="py-1" style={{ color: "#F49AA8" }}>{r.error}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs m-0" style={muted}>They go in marked &quot;not checked yet&quot;: look each one over and set its condition and photos on its page.</p>
            <button type="button" disabled={busy || !good.length} onClick={() => void go({ rows: good.map(r => r.item), source: "excel" }, `/api/storage/bookings/${b.id}/items`)} style={btnMain}>Check in {good.length} item{good.length === 1 ? "" : "s"}</button>
          </div>
        )}
      </>)}
      {how === "tws" && (jobs === null ? <p className="text-sm m-0" style={muted}>Loading builds…</p> : jobs.length === 0 ? <p className="text-sm m-0" style={muted}>No TWS builds have pieces in store.</p> : (<>
        <label className={lbl} style={muted}>Build<select value={jobId} onChange={e => setJobId(e.target.value)} style={inp}><option value="">Pick a build</option>{jobs.map(j => <option key={j.id} value={j.id}>{j.theirs ? "★ " : ""}{j.number ? `${j.number} · ` : ""}{j.title}{j.client ? ` (${j.client})` : ""} · {j.pieces} piece{j.pieces === 1 ? "" : "s"}</option>)}</select></label>
        <p className="text-xs m-0" style={muted}>Pieces, sizes, weights and packing photos are copied over; ★ is this client&apos;s.</p>
        <button type="button" disabled={busy || !jobId} onClick={() => void go({ kind: "tws", jobId: Number(jobId) })} style={btnMain}>Check in the build&apos;s pieces</button>
      </>))}
      {how === "rentals" && (<>
        <label className={lbl} style={muted}>Barcodes, one per line (scan them in)<textarea rows={5} value={codes} onChange={e => setCodes(e.target.value)} style={{ ...inp, fontFamily: "monospace" }} /></label>
        <p className="text-xs m-0" style={muted}>Kit keeps its Rentals asset number as its code.</p>
        <button type="button" disabled={busy || !codes.trim()} onClick={() => void go({ kind: "rentals", barcodes: codes.split(/[\s,]+/).filter(Boolean) })} style={btnMain}>Check in the kit</button>
      </>)}
    </section>
  );
}
