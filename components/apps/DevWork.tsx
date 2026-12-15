"use client";

// Apps development stage 3 (15 Dec 2026): an app's work board (To plan, Ready to build, Building, Testing, Done).
// A work item holds its build brief (written with Claude in chat, pasted here), roadmap item, stage, planned week,
// estimate and actual weeks. "Copy for Claude Code" puts the app, repo, links and brief on the clipboard.
import { useState } from "react";
import { ClipboardCopy, Check, Plus, Trash2 } from "lucide-react";
import { fmtDate } from "@/lib/format";
import { WORK_STATUSES, briefForClaude, weekText, workLabel, type DevAppView, type RoadmapItemView, type WorkItemView, type WorkStatus } from "@/lib/devAppsCore";
import { SidePanel, btnGhost, btnGhostStyle, btnSolid, btnSolidStyle, card, inputCls, inputStyle, muted, bad, good } from "@/components/apps/AppsUi";

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof json?.error === "string" ? json.error : "Couldn't save");
  return json;
}

const NEXT: Partial<Record<WorkStatus, WorkStatus>> = { to_plan: "ready", ready: "building", building: "testing", testing: "done" };

export function CopyBrief({ app, item, solid = true }: { app: DevAppView; item: WorkItemView; solid?: boolean }) {
  const [done, setDone] = useState<"ok" | "fail" | null>(null);
  async function copy() {
    try { await navigator.clipboard.writeText(briefForClaude(app, item)); setDone("ok"); }
    catch { setDone("fail"); }
    setTimeout(() => setDone(null), 2500);
  }
  return (
    <button type="button" onClick={() => void copy()} className={solid ? btnSolid : btnGhost} style={solid ? { background: "#C9D2F0", color: "#000C3B" } : btnGhostStyle}>
      {done === "ok" ? <><Check size={14} aria-hidden /> Copied</> : <><ClipboardCopy size={14} aria-hidden /> {done === "fail" ? "Couldn't copy" : "Copy for Claude Code"}</>}
    </button>
  );
}

export function WorkTab({ app, initial, roadmap, canManage, openId }: { app: DevAppView; initial: WorkItemView[]; roadmap: RoadmapItemView[]; canManage: boolean; openId?: number | null }) {
  const [items, setItems] = useState(initial);
  const [open, setOpen] = useState<number | "new" | null>(openId && initial.some(i => i.id === openId) ? openId : null);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/api/apps/dev/${app.key}/work`;
  const col = (s: WorkStatus) => items.filter(i => i.status === s).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  const current = typeof open === "number" ? items.find(i => i.id === open) ?? null : null;

  async function reload() { setItems((await call(base, "GET")).items); }
  async function act(fn: () => Promise<unknown>) {
    setBusy(true); setError(null);
    try { await fn(); await reload(); return true; } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save"); return false; } finally { setBusy(false); }
  }
  async function place(id: number, status: WorkStatus, beforeId: number | null) {
    const item = items.find(i => i.id === id);
    if (!item || id === beforeId) return;
    const order = col(status).filter(i => i.id !== id).map(i => i.id);
    order.splice(beforeId == null ? order.length : Math.max(0, order.indexOf(beforeId)), 0, id);
    setItems(list => list.map(i => i.id === id ? { ...i, status } : i).map(i => i.status === status ? { ...i, sortOrder: (order.indexOf(i.id) + 1) * 10 } : i));
    await act(async () => {
      if (item.status !== status) await call(`${base}/${id}`, "PATCH", { status });
      await call(`${base}/order`, "POST", { status, ids: order });
    });
  }
  const dropProps = (status: WorkStatus, beforeId: number | null) => canManage ? {
    onDragOver: (e: React.DragEvent) => { if (drag != null) { e.preventDefault(); e.stopPropagation(); setOver(`${status}:${beforeId ?? "end"}`); } },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); setOver(null); const id = drag; setDrag(null); if (id != null) void place(id, status, beforeId); },
  } : {};

  // Estimate against actual, over finished work that had both
  const measured = items.filter(i => i.status === "done" && i.estimateWeeks != null && i.actualWeeks != null);
  const est = measured.reduce((t, i) => t + i.estimateWeeks!, 0), act_ = measured.reduce((t, i) => t + i.actualWeeks!, 0);
  const thisWeek = items.filter(i => i.status !== "done" && weekText(i.plannedWeek) === "This week");
  const nextWeek = items.filter(i => i.status !== "done" && weekText(i.plannedWeek) === "Next week");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm m-0" style={muted}>Briefs are written with Claude in chat, then saved on the work item so the plan and the brief stay together.</p>
        {canManage && <button type="button" onClick={() => setOpen("new")} className={btnSolid} style={btnSolidStyle}><Plus size={14} aria-hidden /> Add work</button>}
      </div>
      {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 items-start">
        {WORK_STATUSES.map(s => {
          const list = col(s.key);
          return (
            <section key={s.key} aria-label={s.label} className="rounded-xl border p-3 flex flex-col gap-2 min-w-0" style={{ ...card, outline: over === `${s.key}:end` ? "2px dashed #C9D2F0" : undefined }} {...dropProps(s.key, null)}>
              <div className="flex justify-between text-xs font-extrabold" style={{ color: "#9FB0F0" }}><span>{s.label}</span><span>{list.length}</span></div>
              {list.length === 0 && <p className="text-xs m-0 py-1" style={muted}>Nothing here.</p>}
              {list.map(it => {
                const wk = weekText(it.plannedWeek);
                return (
                  <div key={it.id} draggable={canManage && !busy} onDragStart={e => { setDrag(it.id); e.dataTransfer.setData("text/plain", String(it.id)); e.dataTransfer.effectAllowed = "move"; }}
                    onDragEnd={() => { setDrag(null); setOver(null); }} {...dropProps(s.key, it.id)}
                    className="rounded-lg border text-sm" style={{ background: "#13205E", borderColor: "var(--psg-card-border)", borderTop: over === `${s.key}:${it.id}` ? "2px solid #C9D2F0" : undefined, opacity: drag === it.id ? 0.5 : 1 }}>
                    <button type="button" onClick={() => setOpen(it.id)} className="w-full text-left px-3 py-2.5" style={{ cursor: canManage ? "grab" : "pointer" }}>
                      <strong className="text-white block">{it.title}{it.stageNo ? <span className="font-normal" style={muted}> · {it.stageNo}{it.stageOf ? ` of ${it.stageOf}` : ""}</span> : null}</strong>
                      <span className="block text-[11px] mt-0.5" style={muted}>
                        {[it.roadmapTitle ? `Roadmap: ${it.roadmapTitle}` : null, it.status === "done" && it.doneAt ? `Done ${fmtDate(it.doneAt)}` : null, it.note].filter(Boolean).join(" · ") || (it.brief ? "Brief ready" : "No brief yet")}
                      </span>
                      <span className="mt-1.5 flex flex-wrap gap-1.5">
                        {wk && it.status !== "done" && <span className="px-2 py-0.5 text-[11px] font-bold rounded" style={wk === "This week" ? { background: "#C9D2F0", color: "#000C3B" } : { background: "#1A2466", color: "#C9D2F0" }}>{wk}</span>}
                        {it.brief && <span className="px-2 py-0.5 text-[11px] font-bold rounded" style={{ background: "#1A2466", color: "#C9D2F0" }}>Brief</span>}
                        {it.estimateWeeks != null && <span className="px-2 py-0.5 text-[11px] rounded" style={{ background: "#1A2466", color: "#AEB7E0" }}>{it.actualWeeks != null && it.status === "done" ? `${it.actualWeeks} wk (est. ${it.estimateWeeks})` : `${it.estimateWeeks} wk`}</span>}
                      </span>
                    </button>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
      <div className="grid gap-4 md:grid-cols-2 items-start">
        <section className="rounded-xl border px-4 py-3" style={card} aria-label="This week">
          <h2 className="text-base font-bold text-white m-0 mb-1">This week and next</h2>
          {thisWeek.length + nextWeek.length === 0 ? <p className="text-sm m-0" style={muted}>No work planned for this week or next. Set a planned week on a work item.</p> : (
            <ul className="m-0 p-0 list-none text-sm">
              {[...thisWeek, ...nextWeek].map(i => <li key={i.id} className="py-1.5 border-t flex justify-between gap-2" style={{ borderColor: "var(--psg-card-border)" }}><span className="text-white">{i.title}</span><span style={muted}>{weekText(i.plannedWeek)} · {workLabel(i.status)}</span></li>)}
            </ul>
          )}
        </section>
        <section className="rounded-xl border px-4 py-3" style={card} aria-label="Estimate against actual">
          <h2 className="text-base font-bold text-white m-0 mb-1">Estimate against actual</h2>
          <p className="text-sm m-0" style={measured.length ? { color: "#fff" } : muted}>
            {measured.length ? `${measured.length} finished item${measured.length === 1 ? "" : "s"}: ${act_} week${act_ === 1 ? "" : "s"} taken against ${est} estimated (${est ? Math.round((act_ / est) * 100) : 0}%).` : "Shows once work with an estimate is done. Weeks taken are worked out from Building to Done, and can be changed."}
          </p>
        </section>
      </div>
      {open !== null && (
        <SidePanel title={open === "new" ? "Add work" : current?.title ?? "Work"} onClose={() => setOpen(null)}>
          {open === "new"
            ? <WorkForm roadmap={roadmap} busy={busy} canManage onSave={body => void act(async () => { const j = await call(base, "POST", body); setOpen(j.item.id); })} />
            : current && <WorkForm key={current.id} item={current} app={app} roadmap={roadmap} busy={busy} canManage={canManage}
              onSave={body => void act(() => call(`${base}/${current.id}`, "PATCH", body))}
              onDelete={() => void act(() => call(`${base}/${current.id}`, "DELETE")).then(ok => ok && setOpen(null))} />}
          {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
        </SidePanel>
      )}
    </div>
  );
}

type FormState = { title: string; status: WorkStatus; roadmapItemId: string; stageNo: string; stageOf: string; plannedWeek: string; estimateWeeks: string; actualWeeks: string; note: string; brief: string };
function WorkForm({ item, app, roadmap, busy, canManage, onSave, onDelete }: { item?: WorkItemView; app?: DevAppView; roadmap: RoadmapItemView[]; busy: boolean; canManage: boolean; onSave: (b: Record<string, unknown>) => void; onDelete?: () => void }) {
  const s = (v: unknown) => (v == null ? "" : String(v));
  const [f, setF] = useState<FormState>({ title: s(item?.title), status: item?.status ?? "to_plan", roadmapItemId: s(item?.roadmapItemId), stageNo: s(item?.stageNo), stageOf: s(item?.stageOf),
    plannedWeek: s(item?.plannedWeek), estimateWeeks: s(item?.estimateWeeks), actualWeeks: s(item?.actualWeeks), note: s(item?.note), brief: s(item?.brief) });
  const [saved, setSaved] = useState(false);
  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => { setSaved(false); setF(x => ({ ...x, [k]: e.target.value })); };
  const next = item ? NEXT[item.status] : undefined;
  const ro = !canManage;
  const field = (label: string, el: React.ReactNode, hint?: string) => <label className="block text-sm"><span className="text-white font-semibold">{label}</span>{hint && <span className="text-xs ml-2" style={muted}>{hint}</span>}<div className="mt-1">{el}</div></label>;
  const roadOpts = [...roadmap].sort((a, b) => (a.column === "done" ? 1 : 0) - (b.column === "done" ? 1 : 0) || a.sortOrder - b.sortOrder);
  return (
    <form onSubmit={e => { e.preventDefault(); onSave({ ...f, roadmapItemId: f.roadmapItemId || null }); setSaved(true); }} className="space-y-3">
      {item && app && (
        <div className="flex flex-wrap gap-2">
          <CopyBrief app={app} item={item} />
          {canManage && next && <button type="button" disabled={busy} onClick={() => onSave({ status: next })} className={btnGhost} style={btnGhostStyle}>Mark {workLabel(next).toLowerCase()}</button>}
        </div>
      )}
      {field("Title", <input required readOnly={ro} value={f.title} onChange={set("title")} className={inputCls} style={inputStyle} />)}
      <div className="grid grid-cols-2 gap-3">
        {field("Column", <select disabled={ro} value={f.status} onChange={set("status")} className={inputCls} style={inputStyle}>{WORK_STATUSES.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}</select>)}
        {field("Planned week", <input type="date" readOnly={ro} value={f.plannedWeek} onChange={set("plannedWeek")} className={inputCls} style={inputStyle} />, f.plannedWeek ? weekText(f.plannedWeek.slice(0, 10)) : "any day in it")}
      </div>
      {field("Roadmap item", <select disabled={ro} value={f.roadmapItemId} onChange={set("roadmapItemId")} className={inputCls} style={inputStyle}>
        <option value="">None</option>
        {roadOpts.map(r => <option key={r.id} value={r.id}>{r.column === "done" ? "Done: " : r.column === "now" ? "Now: " : r.column === "next" ? "Next: " : "Later: "}{r.title}</option>)}
      </select>)}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {field("Stage", <input inputMode="numeric" readOnly={ro} value={f.stageNo} onChange={set("stageNo")} className={inputCls} style={inputStyle} placeholder="2" />)}
        {field("of", <input inputMode="numeric" readOnly={ro} value={f.stageOf} onChange={set("stageOf")} className={inputCls} style={inputStyle} placeholder="3" />)}
        {field("Estimate", <input inputMode="decimal" readOnly={ro} value={f.estimateWeeks} onChange={set("estimateWeeks")} className={inputCls} style={inputStyle} placeholder="weeks" />)}
        {field("Actual", <input inputMode="decimal" readOnly={ro} value={f.actualWeeks} onChange={set("actualWeeks")} className={inputCls} style={inputStyle} placeholder="weeks" />)}
      </div>
      {field("Card note", <input readOnly={ro} value={f.note} onChange={set("note")} className={inputCls} style={inputStyle} placeholder="e.g. On the test site" />)}
      {field("Build brief", <textarea readOnly={ro} rows={14} value={f.brief} onChange={set("brief")} className={`${inputCls} font-mono text-xs leading-relaxed`} style={inputStyle}
        placeholder={"Paste the brief written with Claude in chat: goal, what to build, what not to touch, done when."} />, `${f.brief.length.toLocaleString("en-GB")} characters`)}
      {item?.startedAt && <p className="text-xs m-0" style={muted}>Started {fmtDate(item.startedAt)}{item.doneAt ? ` · done ${fmtDate(item.doneAt)}` : ""}</p>}
      {canManage && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button type="submit" disabled={busy || !f.title.trim()} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : item ? "Save" : "Add"}</button>
          {saved && !busy && <span className="text-xs" style={good}>Saved</span>}
          {onDelete && <button type="button" disabled={busy} onClick={() => { if (confirm(`Remove "${item?.title}"? Its brief goes too.`)) onDelete(); }} className={`${btnGhost} ml-auto`} style={{ ...btnGhostStyle, color: "#FFB4A8" }}><Trash2 size={13} aria-hidden /> Remove</button>}
        </div>
      )}
    </form>
  );
}
