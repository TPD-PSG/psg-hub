"use client";

// Apps development stage 2 (15 Dec 2026): an app's roadmap, Now / Next / Later (Done folded away). Drag items
// between columns or onto another item to place them before it; the Move menu and ↑ ↓ do the same without a
// mouse. The old Whiteboard stays linked, and its items can be brought in once. Changes go to /api/apps/dev.
import { useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { fmtDate } from "@/lib/format";
import { ROAD_COLUMNS, type DevAppView, type RoadColumn, type RoadmapItemView } from "@/lib/devAppsCore";
import { btnGhost, btnGhostStyle, btnSolid, btnSolidStyle, card, inputCls, inputStyle, muted, bad } from "@/components/apps/AppsUi";

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof json?.error === "string" ? json.error : "Couldn't save");
  return json;
}

export function RoadmapTab({ app, initial, whiteboardReady, canManage, onChanged }: { app: DevAppView; initial: RoadmapItemView[]; whiteboardReady: number; canManage: boolean; onChanged?: () => void }) {
  const [items, setItems] = useState(initial);
  const [movedAt, setMovedAt] = useState(app.roadmapMovedAt);
  const [ready, setReady] = useState(whiteboardReady);
  const [showDone, setShowDone] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState<RoadColumn | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/api/apps/dev/${app.key}/roadmap`;
  const col = (c: RoadColumn) => items.filter(i => i.column === c).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);

  async function reload() {
    const json = await call(base, "GET");
    setItems(json.items);
    setReady(json.whiteboardReady ?? 0);
    onChanged?.();
  }
  async function act(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); await reload(); return true; } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save"); return false; } finally { setBusy(false); }
  }
  /** Put `id` into `column`, before `beforeId` (or at the end). */
  async function place(id: number, column: RoadColumn, beforeId: number | null) {
    const item = items.find(i => i.id === id);
    if (!item || id === beforeId) return;
    const order = col(column).filter(i => i.id !== id).map(i => i.id);
    const at = beforeId == null ? order.length : Math.max(0, order.indexOf(beforeId));
    order.splice(at, 0, id);
    // Shown at once; saved behind
    setItems(list => list.map(i => i.id === id ? { ...i, column } : i).map(i => i.column === column ? { ...i, sortOrder: (order.indexOf(i.id) + 1) * 10 } : i));
    await act(async () => {
      if (item.column !== column) await call(`${base}/${id}`, "PATCH", { column });
      await call(`${base}/order`, "POST", { column, ids: order });
    });
  }
  function nudge(item: RoadmapItemView, by: -1 | 1) {
    const list = col(item.column);
    const i = list.findIndex(x => x.id === item.id);
    const j = i + by;
    if (j < 0 || j >= list.length) return;
    void place(item.id, item.column, by === -1 ? list[j].id : (list[j + 1]?.id ?? null));
  }
  const dropProps = (column: RoadColumn, beforeId: number | null) => canManage ? {
    onDragOver: (e: React.DragEvent) => { if (drag != null) { e.preventDefault(); e.stopPropagation(); setOver(`${column}:${beforeId ?? "end"}`); } },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(null); const id = drag; setDrag(null); if (id != null) void place(id, column, beforeId); },
  } : {};

  const columns = ROAD_COLUMNS.filter(c => c.key !== "done" || showDone);
  const doneCount = col("done").length;

  return (
    <div className="space-y-4">
      {app.whiteboardUrl && (
        <div className="rounded-lg px-4 py-2.5 text-sm flex flex-wrap items-center justify-between gap-3" style={{ background: "#13205E", borderLeft: "3px solid #C9D2F0", color: "#C9D2F0" }}>
          {movedAt
            ? <span>Brought in from the Whiteboard on {fmtDate(movedAt)}. The roadmap is now planned here.</span>
            : <span>This roadmap is still on its Whiteboard until it&rsquo;s brought across.{ready > 0 ? ` ${ready} items are ready to bring in.` : ""}</span>}
          <span className="flex items-center gap-3">
            {!movedAt && ready > 0 && canManage && (
              <button type="button" disabled={busy} className={btnSolid} style={btnSolidStyle}
                onClick={() => void act(async () => { await call(`${base}/whiteboard`, "POST"); setMovedAt(new Date().toISOString()); })}>Bring in {ready} items</button>
            )}
            <a href={app.whiteboardUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold no-underline" style={{ color: "#C9D2F0" }}>
              {movedAt ? "Old Whiteboard" : "Open Whiteboard"} <ExternalLink size={12} aria-hidden />
            </a>
          </span>
        </div>
      )}
      {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
      <div className="flex justify-end">
        <button type="button" className={btnGhost} style={btnGhostStyle} aria-pressed={showDone} onClick={() => setShowDone(s => !s)}>{showDone ? "Hide done" : `Show done (${doneCount})`}</button>
      </div>
      <div className={`grid gap-3 grid-cols-1 md:grid-cols-3 ${showDone ? "xl:grid-cols-4" : ""} items-start`}>
        {columns.map(c => {
          const list = col(c.key);
          return (
            <section key={c.key} aria-label={c.label} className="rounded-xl border p-3 flex flex-col gap-2 min-w-0"
              style={{ ...card, outline: over === `${c.key}:end` ? "2px dashed #C9D2F0" : undefined }} {...dropProps(c.key, null)}>
              <div className="flex justify-between items-baseline text-xs font-extrabold" style={{ color: "#9FB0F0" }}>
                <span title={c.blurb}>{c.label}</span><span>{list.length}</span>
              </div>
              {list.length === 0 && <p className="text-xs m-0 py-1" style={muted}>Nothing here yet.</p>}
              {list.map((it, idx) => editing === it.id ? (
                <ItemForm key={it.id} initial={it} busy={busy} onCancel={() => setEditing(null)}
                  onDelete={() => void act(() => call(`${base}/${it.id}`, "DELETE")).then(ok => ok && setEditing(null))}
                  onSave={body => void act(() => call(`${base}/${it.id}`, "PATCH", body)).then(ok => ok && setEditing(null))} />
              ) : (
                <div key={it.id} draggable={canManage && !busy} onDragStart={e => { setDrag(it.id); e.dataTransfer.setData("text/plain", String(it.id)); e.dataTransfer.effectAllowed = "move"; }}
                  onDragEnd={() => { setDrag(null); setOver(null); }} {...dropProps(c.key, it.id)}
                  className="rounded-lg border px-3 py-2.5 text-sm" style={{ background: "#13205E", borderColor: "var(--psg-card-border)", cursor: canManage ? "grab" : undefined, borderTop: over === `${c.key}:${it.id}` ? "2px solid #C9D2F0" : undefined, opacity: drag === it.id ? 0.5 : 1 }}>
                  <div className="flex items-start justify-between gap-2">
                    <strong className="text-white">{it.title}</strong>
                    {canManage && (
                      <span className="flex shrink-0 gap-0.5">
                        <button type="button" aria-label={`Move ${it.title} up`} disabled={idx === 0 || busy} onClick={() => nudge(it, -1)} className="p-1 disabled:opacity-30" style={muted}><ArrowUp size={13} /></button>
                        <button type="button" aria-label={`Move ${it.title} down`} disabled={idx === list.length - 1 || busy} onClick={() => nudge(it, 1)} className="p-1 disabled:opacity-30" style={muted}><ArrowDown size={13} /></button>
                        <button type="button" aria-label={`Edit ${it.title}`} onClick={() => setEditing(it.id)} className="p-1" style={muted}><Pencil size={13} /></button>
                      </span>
                    )}
                  </div>
                  {it.note && <span className="block text-[11px] mt-0.5" style={muted}>{it.note}</span>}
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    {it.label && <span className="px-2 py-0.5 text-[11px] font-bold rounded" style={/^blocked|^waiting/i.test(it.label) ? { background: "#2A2410", color: "#F2C46B" } : { background: "#1A2466", color: "#C9D2F0" }}>{it.label}</span>}
                    {canManage && (
                      <select aria-label={`Move ${it.title} to`} value={it.column} disabled={busy} onChange={e => void place(it.id, e.target.value as RoadColumn, null)}
                        className="rounded border text-[11px] px-1 py-0.5 text-white ml-auto" style={inputStyle}>
                        {ROAD_COLUMNS.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}
                      </select>
                    )}
                  </div>
                </div>
              ))}
              {canManage && (adding === c.key
                ? <ItemForm busy={busy} onCancel={() => setAdding(null)} onSave={body => void act(() => call(base, "POST", { ...body, column: c.key })).then(ok => ok && setAdding(null))} />
                : <button type="button" onClick={() => setAdding(c.key)} className="inline-flex items-center gap-1 text-xs font-semibold self-start px-1 py-1" style={{ color: "#C9D2F0" }}><Plus size={13} aria-hidden /> Add to {c.label}</button>)}
            </section>
          );
        })}
      </div>
      <p className="text-xs m-0" style={muted}>Link work to a roadmap item from the Work tab: each piece of work can name the roadmap item it delivers.</p>
    </div>
  );
}

function ItemForm({ initial, busy, onSave, onCancel, onDelete }: { initial?: RoadmapItemView; busy: boolean; onSave: (b: { title: string; note: string; label: string }) => void; onCancel: () => void; onDelete?: () => void }) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [label, setLabel] = useState(initial?.label ?? "");
  return (
    <form onSubmit={e => { e.preventDefault(); onSave({ title, note, label }); }} className="rounded-lg border p-2.5 space-y-2" style={{ background: "#13205E", borderColor: "#C9D2F0" }}>
      <input autoFocus aria-label="Title" placeholder="What it is" value={title} onChange={e => setTitle(e.target.value)} className={inputCls} style={inputStyle} />
      <input aria-label="Note" placeholder="A line of detail (optional)" value={note} onChange={e => setNote(e.target.value)} className={inputCls} style={inputStyle} />
      <input aria-label="Status" placeholder="Status, e.g. Building or Blocked: bank (optional)" value={label} onChange={e => setLabel(e.target.value)} className={inputCls} style={inputStyle} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !title.trim()} className={btnSolid} style={btnSolidStyle}>{initial ? "Save" : "Add"}</button>
        <button type="button" onClick={onCancel} className={btnGhost} style={btnGhostStyle}>Cancel</button>
        {onDelete && <button type="button" disabled={busy} onClick={() => { if (confirm(`Remove "${initial?.title}" from the roadmap?`)) onDelete(); }} className={`${btnGhost} ml-auto`} style={{ ...btnGhostStyle, color: "#FFB4A8" }}><Trash2 size={13} aria-hidden /> Remove</button>}
      </div>
    </form>
  );
}
