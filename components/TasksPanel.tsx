"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import UserAvatar from "@/components/UserAvatar";
import { confirmDialog, alertDialog } from "@/components/Dialogs";
import type { TaskExportRow } from "@/lib/exports";
import { REPEATS, type Repeat } from "@/lib/taskRepeatCore";

export type User = { id: number; name: string; email: string; avatarUrl?: string | null };
type TaskList = { id: number; name: string; position: number; sharedWithCrew?: boolean };
export type Task = {
  id: number;
  title: string;
  description: string | null;
  productionId: number | null;
  taskListId: number | null;
  assigneeUserId: number | null;
  assigneeUser: User | null;
  assigneeName: string | null;
  status: string;
  priority: string;
  dueDate: string | null;
  requiresSignoff: boolean;
  signoffUserId: number | null;
  signoffUser: User | null;
  signoffAt: string | null;
  doneByName?: string | null; // who ticked it done (in the Hub or the crew app) and when
  doneAt?: string | null;
  repeat?: string | null; // week | fortnight | month | quarter | year (14 Dec 2026)
  production?: { id: number; name: string } | null;
  meeting?: { id: number; title: string; meetingDate: string } | null;
  // Sub-tasks (14 Dec 2026): a task's own, or the task a sub-task is part of
  parentId?: number | null;
  parent?: { id: number; title: string } | null;
  subtasks?: Subtask[];
};
export type Subtask = {
  id: number; title: string; description: string | null; status: string; priority: string; dueDate: string | null; parentId: number | null;
  assigneeUserId: number | null; assigneeName: string | null; assigneeUser: { id: number; name: string; avatarUrl?: string | null } | null;
  requiresSignoff: boolean; signoffUserId: number | null; signoffAt: string | null; doneByName?: string | null; doneAt?: string | null;
};

/** The fields a task's PUT needs, from what's on screen (it rewrites them all). */
const putBody = (t: Subtask | Task, status: string) => ({
  title: t.title, description: t.description, status, priority: t.priority, dueDate: t.dueDate,
  assigneeUserId: t.assigneeUserId, assigneeName: t.assigneeName, requiresSignoff: t.requiresSignoff, signoffUserId: t.signoffUserId,
  signoffAt: status === "done" && t.requiresSignoff ? new Date().toISOString() : t.signoffAt,
});

/** Ticking a task done that still has open sub-tasks: ask before finishing them too. Null = don't tick. */
export async function askCloseSubtasks(t: Task): Promise<boolean | null> {
  const open = (t.subtasks ?? []).filter(x => x.status !== "done").length;
  if (!open) return false;
  return (await confirmDialog(`${open} sub-task${open === 1 ? " is" : "s are"} still open. Tick ${open === 1 ? "it" : "them"} done too?`, { confirmLabel: "Tick all done" })) ? true : null;
}

/** A task's sub-tasks, inside its card (14 Dec 2026): tick, add with a person and a date, remove. */
function Subtasks({ task, users, adding, onChanged }: { task: Task; users: User[]; adding: boolean; onChanged: () => Promise<void> }) {
  const subs = task.subtasks ?? [];
  const [title, setTitle] = useState("");
  const [who, setWho] = useState("");
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  async function call(url: string, init: RequestInit) {
    setBusy(true);
    const r = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init }).catch(() => null);
    setBusy(false);
    if (!r?.ok) { await alertDialog((await r?.json().catch(() => null))?.error ?? "Couldn't reach the Hub. Check your connection and try again."); return false; }
    await onChanged();
    return true;
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    if (await call("/api/tasks", { method: "POST", body: JSON.stringify({ title: title.trim(), parentId: task.id, assigneeUserId: who ? Number(who) : null, dueDate: due || null }) })) { setTitle(""); setWho(""); setDue(""); }
  }
  if (!subs.length && !adding) return null;
  return (
    <div className="border-t px-3 py-2 space-y-1" style={{ borderColor: "var(--psg-card-border)" }} onClick={e => e.stopPropagation()}>
      <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--psg-muted)" }}>Sub-tasks{subs.length ? ` · ${subs.filter(x => x.status === "done").length} of ${subs.length} done` : ""}</div>
      {subs.map(x => {
        const late = x.status !== "done" && !!x.dueDate && new Date(x.dueDate) < today;
        return (
          <div key={x.id} className="flex items-center gap-2 text-sm">
            <button type="button" disabled={busy} aria-label={x.status === "done" ? `Mark ${x.title} not done` : `Mark ${x.title} done`}
              onClick={() => call(`/api/tasks/${x.id}`, { method: "PUT", body: JSON.stringify(putBody(x, x.status === "done" ? "todo" : (x.requiresSignoff ? "awaiting_signoff" : "done"))) })}
              className="w-4 h-4 rounded border flex items-center justify-center shrink-0"
              style={x.status === "done" ? { backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)" } : { borderColor: "var(--psg-card-border)" }}>
              {x.status === "done" && <svg width="10" height="10" viewBox="0 0 12 12"><path d="M2 6l3 3 5-5" stroke="white" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>}
            </button>
            <span className={`flex-1 min-w-0 truncate ${x.status === "done" ? "line-through opacity-50" : "text-white"}`}>{x.title}</span>
            {(x.assigneeUser || x.assigneeName) && <span className="text-xs shrink-0" style={{ color: "var(--psg-muted)" }}>{x.assigneeUser?.name ?? x.assigneeName}</span>}
            {x.dueDate && <span className={`text-xs shrink-0 ${late ? "text-red-400" : ""}`} style={late ? undefined : { color: "var(--psg-muted)" }}>{new Date(x.dueDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>}
            {adding && <button type="button" disabled={busy} aria-label={`Remove ${x.title}`} className="text-xs text-red-400 hover:text-red-300 shrink-0"
              onClick={async () => { if (await confirmDialog(`Remove the sub-task "${x.title}"?`)) await call(`/api/tasks/${x.id}`, { method: "DELETE" }); }}>✕</button>}
          </div>
        );
      })}
      {adding && (
        <form onSubmit={add} className="flex flex-wrap gap-2 pt-1">
          <input aria-label="New sub-task" placeholder="Add a sub-task…" value={title} onChange={e => setTitle(e.target.value)} className={`${inp} flex-1 min-w-[10rem] !py-1`} style={inpStyle} />
          <select aria-label="Sub-task for" value={who} onChange={e => setWho(e.target.value)} className={`${inp} !w-auto !py-1`} style={inpStyle}>
            <option value="">Anyone</option>
            {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <input aria-label="Sub-task due" type="date" value={due} onChange={e => setDue(e.target.value)} className={`${inp} !w-auto !py-1`} style={inpStyle} />
          <button type="submit" disabled={busy || !title.trim()} className="text-xs px-3 py-1 rounded font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Add</button>
        </form>
      )}
    </div>
  );
}

const STATUS_LABELS: Record<string, string> = {
  todo: "To Do",
  in_progress: "In Progress",
  awaiting_signoff: "Awaiting Sign-off",
  done: "Done",
};
const STATUS_COLORS: Record<string, string> = {
  todo: "bg-white/10 text-white/60",
  in_progress: "bg-blue-900/60 text-blue-300",
  awaiting_signoff: "bg-yellow-900/60 text-yellow-300",
  done: "bg-green-900/60 text-green-300",
};
const PRIORITY_COLORS: Record<string, string> = {
  low: "text-white/40",
  medium: "text-yellow-400",
  high: "text-red-400",
};

const inp = "w-full rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const NO_LIST_ID = "__none__";

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>{label}</label>
      {children}
    </div>
  );
}

// Repeating tasks (14 Dec 2026): ticking one done adds the next, a step on from its due date
function RepeatSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select className={inp} style={inpStyle} value={value} onChange={e => onChange(e.target.value)} aria-label="Repeats">
      <option value="">Doesn&apos;t repeat</option>
      {Object.entries(REPEATS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

type InlineForm = {
  title: string; description: string; assigneeUserId: string; assigneeName: string;
  status: string; priority: string; dueDate: string;
  requiresSignoff: boolean; signoffUserId: string; moveToListId: string; repeat: string;
};

function TaskCard({
  task, users, lists, productionId, onQuickStatus, onSave, onDelete, showProduction, onTake, onChanged,
}: {
  task: Task;
  users: User[];
  lists: TaskList[];
  productionId?: number;
  onQuickStatus: (task: Task, status: string) => void;
  onSave: (task: Task, form: InlineForm) => Promise<void>;
  onDelete: (id: number) => void;
  showProduction: boolean;
  onTake?: (task: Task) => Promise<void> | void;
  onChanged: () => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [taking, setTaking] = useState(false);
  const [form, setForm] = useState<InlineForm>({
    title: task.title,
    description: task.description ?? "",
    assigneeUserId: task.assigneeUserId?.toString() ?? "",
    assigneeName: task.assigneeName ?? "",
    status: task.status,
    priority: task.priority,
    dueDate: task.dueDate ? task.dueDate.slice(0, 10) : "",
    requiresSignoff: task.requiresSignoff,
    signoffUserId: task.signoffUserId?.toString() ?? "",
    moveToListId: "",
    repeat: task.repeat ?? "",
  });

  // Keep form in sync if task prop changes (e.g. after quick-status)
  const prevId = useRef(task.id);
  useEffect(() => {
    if (task.id !== prevId.current || !expanded) {
      prevId.current = task.id;
      setForm({
        title: task.title,
        description: task.description ?? "",
        assigneeUserId: task.assigneeUserId?.toString() ?? "",
        assigneeName: task.assigneeName ?? "",
        status: task.status,
        priority: task.priority,
        dueDate: task.dueDate ? task.dueDate.slice(0, 10) : "",
        requiresSignoff: task.requiresSignoff,
        signoffUserId: task.signoffUserId?.toString() ?? "",
        moveToListId: "",
        repeat: task.repeat ?? "",
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    // Always comes back, even offline (round 4 audit)
    try { await onSave(task, form); setExpanded(false); }
    catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setSaving(false); }
  }

  return (
    <div
      className="rounded-lg border overflow-hidden transition-colors"
      style={{ backgroundColor: "var(--psg-card-bg)", borderColor: expanded ? "var(--psg-blue)" : "var(--psg-card-border)" }}
    >
      {/* ── Summary row — click anywhere (except checkbox/delete) to expand ── */}
      <div
        className="flex items-start gap-3 p-3 cursor-pointer select-none"
        onClick={() => setExpanded(v => !v)}
      >
        {/* Checkbox */}
        <button
          onClick={e => { e.stopPropagation(); onQuickStatus(task, task.status === "done" ? "todo" : (task.requiresSignoff ? "awaiting_signoff" : "done")); }}
          className="mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors"
          style={task.status === "done"
            ? { backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)" }
            : { borderColor: "var(--psg-card-border)", backgroundColor: "transparent" }}
          title={task.status === "done" ? "Mark incomplete" : task.requiresSignoff ? "Request sign-off" : "Mark done"}
        >
          {task.status === "done" && <svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 6l3 3 5-5" stroke="white" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>}
          {task.status === "awaiting_signoff" && <span className="text-yellow-400 text-xs font-bold">?</span>}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`font-medium text-sm ${task.status === "done" ? "line-through opacity-50" : "text-white"}`}>{task.title}</span>
            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[task.status]}`}>{STATUS_LABELS[task.status]}</span>
            {task.status === "done" && task.doneByName && (
              <span className="text-xs" style={{ color: "var(--psg-muted)" }}>by {task.doneByName}{task.doneAt ? `, ${new Date(task.doneAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ${new Date(task.doneAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : ""}</span>
            )}
            {task.priority !== "medium" && (
              <span className={`text-xs font-semibold ${PRIORITY_COLORS[task.priority]}`}>
                {task.priority === "high" ? "▲ High" : "▼ Low"}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-3 mt-1 text-xs" style={{ color: "var(--psg-muted)" }}>
            {!task.assigneeUser && !task.assigneeName && task.status !== "done" && productionId !== undefined && onTake && (
              <span className="flex items-center gap-2">
                <span>Nobody yet</span>
                <button type="button" disabled={taking} onClick={async e => { e.stopPropagation(); setTaking(true); try { await onTake(task); } finally { setTaking(false); } }}
                  className="px-2 py-0.5 rounded border font-medium hover:bg-white/10 transition-colors disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-blue)" }}>
                  {taking ? "Taking…" : "Take it"}
                </button>
              </span>
            )}
            {(task.assigneeUser || task.assigneeName) && (
              <span className="flex items-center gap-1">
                {task.assigneeUser && <UserAvatar name={task.assigneeUser.name} avatarUrl={task.assigneeUser.avatarUrl} size={16} />}
                {task.assigneeUser?.name ?? task.assigneeName}
              </span>
            )}
            {task.dueDate && (
              <span className={new Date(task.dueDate) < new Date() && task.status !== "done" ? "text-red-400" : ""}>
                Due: {new Date(task.dueDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
              </span>
            )}
            {task.repeat && REPEATS[task.repeat as Repeat] && <span title="When it's ticked done, the next one is added">🔁 {REPEATS[task.repeat as Repeat]}</span>}
            {!!task.subtasks?.length && <span title="Sub-tasks done">☑ {task.subtasks.filter(x => x.status === "done").length}/{task.subtasks.length}</span>}
            {task.parent && <span>Part of: {task.parent.title}</span>}
            {task.requiresSignoff && task.signoffUser && (
              <span className={task.status === "awaiting_signoff" ? "text-yellow-400 font-medium" : ""}>
                Sign-off: {task.signoffUser.name}
                {task.signoffAt ? ` ✓` : ""}
              </span>
            )}
            {showProduction && task.production && <span>{task.production.name}</span>}
            {task.meeting && task.production && (
              <a href={`/productions/${task.production.id}?section=meetings`} onClick={e => e.stopPropagation()} className="hover:underline" title="Open the meeting this action came from">
                From: {task.meeting.title}
              </a>
            )}
          </div>
        </div>

        <span className="text-xs shrink-0 mt-0.5 transition-transform" style={{ color: "var(--psg-muted)", transform: expanded ? "rotate(180deg)" : "none" }}>▾</span>
      </div>

      {!task.parentId && <Subtasks task={task} users={users} adding={expanded} onChanged={onChanged} />}

      {/* ── Inline edit panel ── */}
      {expanded && (
        <form
          onSubmit={handleSave}
          onClick={e => e.stopPropagation()}
          className="border-t px-3 pb-3 pt-3 space-y-3"
          style={{ borderColor: "var(--psg-card-border)" }}
        >
          <F label="Title">
            <input required className={inp} style={inpStyle} value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
          </F>
          <F label="Description">
            <textarea rows={2} className={inp} style={inpStyle} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
          </F>

          <div className="grid grid-cols-2 gap-3">
            <F label="Status">
              <select className={inp} style={inpStyle} value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
                {Object.entries(STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </F>
            <F label="Priority">
              <select className={inp} style={inpStyle} value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value }))}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </F>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <F label="Due date">
              <input type="date" className={inp} style={inpStyle} value={form.dueDate} onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))} />
            </F>
            {!task.parentId && <F label="Repeats">
              <RepeatSelect value={form.repeat} onChange={v => setForm(f => ({ ...f, repeat: v }))} />
            </F>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <F label="Assign to">
              <select className={inp} style={inpStyle} value={form.assigneeUserId} onChange={e => setForm(f => ({ ...f, assigneeUserId: e.target.value, assigneeName: e.target.value ? "" : f.assigneeName }))}>
                <option value="">— select —</option>
                {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </F>
            <F label="Or name (free text)">
              <input className={inp} style={inpStyle} placeholder="External…" value={form.assigneeName} onChange={e => setForm(f => ({ ...f, assigneeName: e.target.value, assigneeUserId: e.target.value ? "" : f.assigneeUserId }))} />
            </F>
          </div>

          {productionId !== undefined && lists.length > 0 && (
            <F label="Move to list">
              <select className={inp} style={inpStyle} value={form.moveToListId} onChange={e => setForm(f => ({ ...f, moveToListId: e.target.value }))}>
                <option value="">— keep in current list —</option>
                <option value={NO_LIST_ID}>General (no list)</option>
                {lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </F>
          )}

          <div className="flex items-center gap-2">
            <input type="checkbox" id={`signoff-${task.id}`} checked={form.requiresSignoff} onChange={e => setForm(f => ({ ...f, requiresSignoff: e.target.checked }))} className="w-4 h-4" />
            <label htmlFor={`signoff-${task.id}`} className="text-sm">Requires sign-off</label>
          </div>
          {form.requiresSignoff && (
            <F label="Sign-off from">
              <select className={inp} style={inpStyle} value={form.signoffUserId} onChange={e => setForm(f => ({ ...f, signoffUserId: e.target.value }))}>
                <option value="">— select —</option>
                {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </F>
          )}

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => onDelete(task.id)}
              className="text-xs px-3 py-1.5 rounded border transition-colors text-red-400 hover:bg-red-900/20"
              style={{ borderColor: "rgba(248,113,113,0.3)" }}
            >Delete</button>
            <div className="flex gap-2">
              <button type="button" onClick={() => setExpanded(false)} className="text-sm px-3 py-1.5 rounded" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.07)" }}>Cancel</button>
              <button type="submit" disabled={saving} className="text-sm px-4 py-1.5 rounded font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>{saving ? "Saving…" : "Save"}</button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}

// `initial` (My Tasks page only): the user's tasks and the user list, loaded with the page
type Props = { productionId?: number; initial?: { tasks: Task[]; users: User[] } | null };

const BLANK: InlineForm = {
  title: "", description: "", assigneeUserId: "", assigneeName: "",
  status: "todo", priority: "medium", dueDate: "", repeat: "",
  requiresSignoff: false, signoffUserId: "", moveToListId: "",
};

export default function TasksPanel({ productionId, initial }: Props) {
  const [lists, setLists] = useState<TaskList[]>([]);
  const [exporting, setExporting] = useState(false);
  const { data: session } = useSession();
  const [activeListId, setActiveListId] = useState<string>(NO_LIST_ID);
  const [tasks, setTasks] = useState<Task[]>(initial?.tasks ?? []);
  const [users, setUsers] = useState<User[]>(initial?.users ?? []);
  const arrivedWithPage = useRef(!!initial && productionId === undefined);
  const [statusFilter, setStatusFilter] = useState("active");
  // ?filter=overdue opens on the overdue ones (the morning summary links here, 14 Dec 2026); after the
  // first paint, so the page from the server and the browser match
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("filter") !== "overdue") return;
    const t = setTimeout(() => setStatusFilter("overdue"), 0);
    return () => clearTimeout(t);
  }, []);
  // My tasks by show (10 Dec 2026): "all", "none" (company-wide) or a production id
  const [showFilter, setShowFilter] = useState("all");

  // New-task form (modal — only for creating, not editing)
  const [showNewForm, setShowNewForm] = useState(false);
  const [newForm, setNewForm] = useState<InlineForm>(BLANK);
  const [quickAddProductionId, setQuickAddProductionId] = useState<number | null>(null);

  // List management
  const [showNewList, setShowNewList] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [renamingListId, setRenamingListId] = useState<number | null>(null);
  const [renamingValue, setRenamingValue] = useState("");

  useEffect(() => {
    if (productionId !== undefined) loadLists();
    if (!arrivedWithPage.current) loadUsers();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productionId]);

  useEffect(() => {
    if (arrivedWithPage.current) { arrivedWithPage.current = false; return; }
    reloadTasks();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productionId, activeListId]);

  async function loadLists() {
    if (!productionId) return;
    const data = await fetch(`/api/productions/${productionId}/task-lists`).then(r => r.json());
    if (Array.isArray(data)) setLists(data);
  }

  async function loadUsers() {
    const data = await fetch("/api/users").then(r => r.json());
    if (Array.isArray(data)) setUsers(data);
  }

  async function reloadTasks() {
    let qs: string;
    if (productionId !== undefined) {
      qs = `?productionId=${productionId}`;
      if (activeListId === NO_LIST_ID) qs += "&taskListId=null";
      else qs += `&taskListId=${activeListId}`;
    } else {
      qs = "?myTasks=1";
    }
    const data = await fetch(`/api/tasks${qs}`).then(r => r.json());
    if (Array.isArray(data)) setTasks(data);
  }

  async function addList() {
    if (!newListName.trim() || !productionId) return;
    await fetch(`/api/productions/${productionId}/task-lists`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newListName.trim() }),
    });
    setNewListName(""); setShowNewList(false);
    await loadLists();
  }

  async function renameList(id: number) {
    if (!renamingValue.trim()) return;
    await fetch(`/api/task-lists/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: renamingValue.trim() }),
    });
    setRenamingListId(null); setRenamingValue("");
    await loadLists();
  }

  // Phone apps stage 4: crew who can see the show in the app see and tick a list shared with them
  async function shareList(id: number, on: boolean) {
    await fetch(`/api/task-lists/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sharedWithCrew: on }) });
    loadLists();
  }

  async function deleteList(id: number, name: string) {
    if (!await confirmDialog(`Delete list "${name}"? Tasks in this list will not be deleted but will be unassigned from the list.`)) return;
    await fetch(`/api/task-lists/${id}`, { method: "DELETE" });
    if (activeListId === String(id)) setActiveListId(NO_LIST_ID);
    await loadLists();
    await reloadTasks();
  }

  async function createTask(e: React.FormEvent) {
    e.preventDefault();
    const listId = productionId !== undefined && activeListId !== NO_LIST_ID ? Number(activeListId) : null;
    await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...newForm,
        productionId: productionId ?? quickAddProductionId ?? null,
        taskListId: listId,
        assigneeUserId: newForm.assigneeUserId ? Number(newForm.assigneeUserId) : null,
        signoffUserId: newForm.signoffUserId ? Number(newForm.signoffUserId) : null,
      }),
    });
    setShowNewForm(false); setNewForm(BLANK); setQuickAddProductionId(null);
    await reloadTasks();
  }

  async function saveTask(task: Task, form: InlineForm) {
    const closeSubtasks = form.status === "done" && task.status !== "done" ? await askCloseSubtasks(task) : false;
    if (closeSubtasks === null) return;
    let listId: number | null;
    if (form.moveToListId !== "") {
      listId = form.moveToListId === NO_LIST_ID ? null : Number(form.moveToListId);
    } else {
      listId = task.taskListId;
    }
    await fetch(`/api/tasks/${task.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        taskListId: listId,
        productionId: task.productionId,
        assigneeUserId: form.assigneeUserId ? Number(form.assigneeUserId) : null,
        signoffUserId: form.signoffUserId ? Number(form.signoffUserId) : null,
        closeSubtasks,
      }),
    });
    await reloadTasks();
  }

  async function deleteTask(id: number) {
    const subs = tasks.find(t => t.id === id)?.subtasks?.length ?? 0;
    if (!await confirmDialog(subs ? `Delete this task and its ${subs} sub-task${subs === 1 ? "" : "s"}?` : "Delete this task?")) return;
    await fetch(`/api/tasks/${id}`, { method: "DELETE" });
    await reloadTasks();
  }

  async function takeTask(task: Task) {
    const res = await fetch(`/api/tasks/${task.id}/take`, { method: "POST" }).catch(() => null);
    if (!res) return void (await alertDialog("Couldn't reach the Hub. Check your connection and try again."));
    if (!res.ok) { const d = await res.json().catch(() => ({})); await alertDialog(d.error ?? "Couldn't take the task"); }
    await reloadTasks();
  }

  async function quickStatus(task: Task, status: string) {
    const closeSubtasks = status === "done" ? await askCloseSubtasks(task) : false;
    if (closeSubtasks === null) return;
    await fetch(`/api/tasks/${task.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...putBody(task, status), closeSubtasks }),
    });
    await reloadTasks();
  }

  const mineShows = productionId === undefined
    ? Array.from(new Map(tasks.filter(t => t.production?.id != null).map(t => [t.production!.id, t.production!.name ?? "Show"])).entries()).sort((a, b) => a[1].localeCompare(b[1]))
    : [];
  const hasCompanyWide = productionId === undefined && tasks.some(t => t.production?.id == null);
  const showPicked = productionId === undefined && showFilter !== "all"
    && (showFilter === "none" ? hasCompanyWide : mineShows.some(([id]) => String(id) === showFilter));
  const scoped = showPicked ? tasks.filter(t => (showFilter === "none" ? t.production?.id == null : String(t.production?.id) === showFilter)) : tasks;
  const showLabel = !showPicked ? null : showFilter === "none" ? "Company-wide" : mineShows.find(([id]) => String(id) === showFilter)?.[1] ?? null;

  const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
  const isOverdue = (t: Task) => t.status !== "done" && !!t.dueDate && new Date(t.dueDate) < startOfToday;
  const shownInside = new Set(tasks.flatMap(t => (t.subtasks ?? []).map(x => x.id)));
  const filtered = scoped.filter((t) => {
    if (t.parentId && shownInside.has(t.id) && tasks.some(p => p.id === t.parentId)) return false; // shown inside its task
    if (statusFilter === "active") return t.status !== "done";
    if (statusFilter === "overdue") return isOverdue(t);
    if (statusFilter === "done") return t.status === "done";
    if (statusFilter === "signoff") return t.status === "awaiting_signoff";
    return true;
  });

  const counts = {
    active: scoped.filter(t => t.status !== "done").length,
    signoff: scoped.filter(t => t.status === "awaiting_signoff").length,
    done: scoped.filter(t => t.status === "done").length,
    overdue: scoped.filter(isOverdue).length,
  };

  const groupedTasks: { label: string; tasks: Task[]; productionId: number | null }[] = [];
  if (productionId === undefined) {
    const groups = new Map<string, { tasks: Task[]; prodId: number | null }>();
    for (const t of filtered) {
      const key = t.production?.name ?? "Company-wide";
      if (!groups.has(key)) groups.set(key, { tasks: [], prodId: t.production?.id ?? null });
      groups.get(key)!.tasks.push(t);
    }
    const sorted = Array.from(groups.entries()).sort(([a], [b]) => {
      if (a === "Company-wide") return 1;
      if (b === "Company-wide") return -1;
      return a.localeCompare(b);
    });
    for (const [label, { tasks: groupItems, prodId }] of sorted) {
      groupedTasks.push({ label, tasks: groupItems, productionId: prodId });
    }
  }

  // Export the open list (9 Dec 2026): every task on it, whatever the filter, as a branded PDF or a spreadsheet
  // On My tasks (10 Dec 2026): everything assigned to you, with the show each one is for
  async function exportList(kind: "pdf" | "xlsx") {
    setExporting(true);
    try {
      const mine = productionId === undefined;
      const prod = mine ? null : await fetch(`/api/productions/${productionId}`).then(r => (r.ok ? r.json() : null)).catch(() => null) as { name?: string; logoUrl?: string | null } | null;
      const rows: TaskExportRow[] = scoped.map(t => ({
        ...(mine ? { show: t.production?.name?.trim() || null } : {}),
        title: t.title, description: t.description, status: t.status, priority: t.priority, dueDate: t.dueDate,
        assignee: t.assigneeUser?.name ?? t.assigneeName ?? null, requiresSignoff: t.requiresSignoff,
        signoffBy: t.signoffUser?.name ?? null, signoffAt: t.signoffAt, doneBy: t.doneByName ?? null, doneAt: t.doneAt ?? null,
      }));
      const ex = await import("@/lib/exports");
      const name = mine ? (session?.user?.name ?? "My tasks") : (prod?.name ?? "Production");
      const list = mine ? (showLabel ? `My tasks: ${showLabel}` : "My tasks") : activeListName;
      if (kind === "pdf") await ex.exportTaskListPDF(name, list, rows, prod?.logoUrl);
      else await ex.exportTaskListXLSX(name, list, rows);
    } catch { await alertDialog("Couldn't make the file. Try again."); }
    finally { setExporting(false); }
  }

  const activeListName = activeListId === NO_LIST_ID
    ? "General"
    : lists.find(l => String(l.id) === activeListId)?.name ?? "General";

  return (
    <div>
      {/* ── List tabs ── */}
      {productionId !== undefined && (
        <div className="flex items-center gap-1 mb-4 flex-wrap">
          <button
            onClick={() => setActiveListId(NO_LIST_ID)}
            className="text-sm px-3 py-1.5 rounded-md font-medium transition-colors"
            style={activeListId === NO_LIST_ID
              ? { backgroundColor: "var(--psg-blue)", color: "white" }
              : { backgroundColor: "rgba(255,255,255,0.07)", color: "var(--psg-muted)" }}
          >General</button>

          {lists.map(list => (
            <div key={list.id} className="relative group flex items-center gap-0.5">
              {renamingListId === list.id ? (
                <form onSubmit={e => { e.preventDefault(); renameList(list.id); }} className="flex items-center gap-1">
                  <input autoFocus value={renamingValue} onChange={e => setRenamingValue(e.target.value)}
                    onBlur={() => renameList(list.id)}
                    className="text-sm px-2 py-1 rounded border text-white focus:outline-none"
                    style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-blue)", width: Math.max(80, renamingValue.length * 8 + 24) }} />
                </form>
              ) : (
                <>
                  <button onClick={() => setActiveListId(String(list.id))}
                    className="text-sm px-3 py-1.5 rounded-md font-medium transition-colors"
                    style={activeListId === String(list.id)
                      ? { backgroundColor: "var(--psg-blue)", color: "white" }
                      : { backgroundColor: "rgba(255,255,255,0.07)", color: "var(--psg-muted)" }}>
                    {list.name}{list.sharedWithCrew ? " · crew" : ""}
                  </button>
                  <div className="hidden group-hover:flex items-center gap-0.5 ml-0.5">
                    <button onClick={() => { setRenamingListId(list.id); setRenamingValue(list.name); }} title="Rename"
                      className="w-5 h-5 flex items-center justify-center rounded text-xs hover:bg-white/10" style={{ color: "var(--psg-muted)" }}>✎</button>
                    <button onClick={() => deleteList(list.id, list.name)} title="Delete"
                      className="w-5 h-5 flex items-center justify-center rounded text-xs hover:bg-red-500/20" style={{ color: "var(--psg-muted)" }}>✕</button>
                  </div>
                </>
              )}
            </div>
          ))}

          {showNewList ? (
            <form onSubmit={e => { e.preventDefault(); addList(); }} className="flex items-center gap-1">
              <input autoFocus value={newListName} onChange={e => setNewListName(e.target.value)}
                onBlur={() => { if (!newListName.trim()) setShowNewList(false); }}
                placeholder="List name…"
                className="text-sm px-2 py-1 rounded border text-white focus:outline-none"
                style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-blue)", width: 140 }} />
              <button type="submit" className="text-sm px-2 py-1 rounded font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Add</button>
              <button type="button" onClick={() => { setShowNewList(false); setNewListName(""); }} className="text-sm px-2 py-1 rounded" style={{ color: "var(--psg-muted)" }}>✕</button>
            </form>
          ) : (
            <button onClick={() => setShowNewList(true)}
              className="text-sm px-2.5 py-1.5 rounded-md transition-colors"
              style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.04)" }}>+ List</button>
          )}
        </div>
      )}

      {/* Phone apps stage 4: share the open list with crew in the app */}
      {productionId !== undefined && activeListId !== NO_LIST_ID && (() => {
        const l = lists.find(x => String(x.id) === activeListId);
        return l ? (
          <label className="flex items-center gap-2 text-xs mb-3" style={{ color: "var(--psg-muted)" }}>
            <input type="checkbox" checked={!!l.sharedWithCrew} onChange={e => shareList(l.id, e.target.checked)} />
            Shared with crew: people who can see this show in the PSG Hub app see this list and can tick tasks done
          </label>
        ) : null;
      })()}

      {/* ── Status filter + Add Task ── */}
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div className="flex gap-2 flex-wrap items-center">
          {[
            { key: "active", label: `Active (${counts.active})` },
            ...(counts.overdue || statusFilter === "overdue" ? [{ key: "overdue", label: `Overdue (${counts.overdue})` }] : []),
            { key: "signoff", label: `Sign-off (${counts.signoff})` },
            { key: "done", label: `Done (${counts.done})` },
            { key: "all", label: "All" },
          ].map(({ key, label }) => (
            <button key={key} onClick={() => setStatusFilter(key)}
              className="text-xs px-3 py-1.5 rounded-full font-medium transition-colors"
              style={statusFilter === key
                ? { backgroundColor: "var(--psg-blue)", color: "white" }
                : { backgroundColor: "rgba(255,255,255,0.08)", color: "var(--psg-muted)" }}>
              {label}
            </button>
          ))}
          {productionId === undefined && mineShows.length + (hasCompanyWide ? 1 : 0) > 1 && (
            <select value={showPicked ? showFilter : "all"} onChange={e => setShowFilter(e.target.value)} aria-label="Show"
              className="text-xs px-2 py-1.5 rounded-full border bg-transparent" style={{ borderColor: showPicked ? "var(--psg-blue)" : "var(--psg-card-border)", color: showPicked ? "white" : "var(--psg-muted)" }}>
              <option value="all">Every show</option>
              {mineShows.map(([id, name]) => <option key={id} value={String(id)}>{name}</option>)}
              {hasCompanyWide && <option value="none">Company-wide</option>}
            </select>
          )}
        </div>
        <div className="flex items-center gap-2">
          {(
            <>
              <button type="button" onClick={() => void exportList("pdf")} disabled={exporting || !scoped.length} title={`Download ${productionId === undefined ? "my tasks" : activeListName} as a PDF`}
                className="text-xs px-3 py-2 rounded border hover:bg-white/5 disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>↓ PDF</button>
              <button type="button" onClick={() => void exportList("xlsx")} disabled={exporting || !scoped.length} title={`Download ${productionId === undefined ? "my tasks" : activeListName} as a spreadsheet`}
                className="text-xs px-3 py-2 rounded border hover:bg-white/5 disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>↓ XLSX</button>
            </>
          )}
          <button onClick={() => { setNewForm(BLANK); setShowNewForm(true); }}
            className="px-4 py-2 rounded font-medium text-white text-sm" style={{ backgroundColor: "var(--psg-blue)" }}>
            + Add Task{productionId !== undefined ? ` to ${activeListName}` : ""}
          </button>
        </div>
      </div>

      {/* ── Task list ── */}
      {filtered.length === 0 ? (
        <div className="py-12 text-center rounded-lg border text-sm" style={{ color: "var(--psg-muted)", borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-card-bg)" }}>
          {tasks.length === 0 ? "No tasks yet." : "No tasks in this filter."}
        </div>
      ) : productionId === undefined ? (
        <div className="space-y-6">
          {groupedTasks.map(({ label, tasks: groupTasks, productionId: groupProdId }) => (
            <div key={label}>
              <div className="flex items-center gap-2 mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--psg-muted)" }}>{label}</span>
                <span className="text-xs px-1.5 py-0.5 rounded-full" style={{ backgroundColor: "rgba(255,255,255,0.08)", color: "var(--psg-muted)" }}>{groupTasks.length}</span>
                <div className="flex-1 h-px" style={{ backgroundColor: "var(--psg-card-border)" }} />
                {groupProdId !== null && (
                  <button onClick={() => { setQuickAddProductionId(groupProdId); setNewForm(BLANK); setShowNewForm(true); }}
                    className="text-xs px-2 py-0.5 rounded hover:bg-white/10" style={{ color: "var(--psg-muted)" }}>+ add</button>
                )}
              </div>
              <div className="space-y-2">
                {groupTasks.map(task => (
                  <TaskCard key={task.id} task={task} users={users} lists={lists}
                    productionId={productionId} onQuickStatus={quickStatus} onSave={saveTask}
                    onDelete={deleteTask} showProduction={false} onTake={takeTask} onChanged={reloadTasks} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(task => (
            <TaskCard key={task.id} task={task} users={users} lists={lists}
              productionId={productionId} onQuickStatus={quickStatus} onSave={saveTask}
              onDelete={deleteTask} showProduction={false} onTake={takeTask} onChanged={reloadTasks} />
          ))}
        </div>
      )}

      {/* ── New task modal (create only) ── */}
      {showNewForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: "rgba(0,0,0,0.7)" }}>
          <div className="w-full max-w-lg rounded-xl shadow-2xl overflow-y-auto max-h-[90vh]" style={{ backgroundColor: "var(--psg-card-bg)", border: "1px solid var(--psg-card-border)" }}>
            <div className="flex items-center justify-between p-4 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
              <h2 className="font-semibold">
                {productionId !== undefined ? `New Task — ${activeListName}` : quickAddProductionId ? `New Task — ${groupedTasks.find(g => g.productionId === quickAddProductionId)?.label ?? ""}` : "New Task"}
              </h2>
              <button onClick={() => { setShowNewForm(false); setNewForm(BLANK); }} className="text-xl leading-none" style={{ color: "var(--psg-muted)" }}>×</button>
            </div>
            <form onSubmit={createTask} className="p-4 space-y-3">
              <F label="Title *"><input required className={inp} style={inpStyle} value={newForm.title} onChange={e => setNewForm(f => ({ ...f, title: e.target.value }))} /></F>
              <F label="Description"><textarea rows={2} className={inp} style={inpStyle} value={newForm.description} onChange={e => setNewForm(f => ({ ...f, description: e.target.value }))} /></F>
              <div className="grid grid-cols-2 gap-3">
                <F label="Status">
                  <select className={inp} style={inpStyle} value={newForm.status} onChange={e => setNewForm(f => ({ ...f, status: e.target.value }))}>
                    {Object.entries(STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </F>
                <F label="Priority">
                  <select className={inp} style={inpStyle} value={newForm.priority} onChange={e => setNewForm(f => ({ ...f, priority: e.target.value }))}>
                    <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
                  </select>
                </F>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <F label="Due date"><input type="date" className={inp} style={inpStyle} value={newForm.dueDate} onChange={e => setNewForm(f => ({ ...f, dueDate: e.target.value }))} /></F>
                <F label="Repeats"><RepeatSelect value={newForm.repeat} onChange={v => setNewForm(f => ({ ...f, repeat: v }))} /></F>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <F label="Assign to">
                  <select className={inp} style={inpStyle} value={newForm.assigneeUserId} onChange={e => setNewForm(f => ({ ...f, assigneeUserId: e.target.value, assigneeName: e.target.value ? "" : f.assigneeName }))}>
                    <option value="">— select —</option>
                    {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </F>
                <F label="Or name (free text)">
                  <input className={inp} style={inpStyle} placeholder="External…" value={newForm.assigneeName} onChange={e => setNewForm(f => ({ ...f, assigneeName: e.target.value, assigneeUserId: e.target.value ? "" : f.assigneeUserId }))} />
                </F>
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" id="new-signoff" checked={newForm.requiresSignoff} onChange={e => setNewForm(f => ({ ...f, requiresSignoff: e.target.checked }))} className="w-4 h-4" />
                <label htmlFor="new-signoff" className="text-sm">Requires sign-off</label>
              </div>
              {newForm.requiresSignoff && (
                <F label="Sign-off from">
                  <select className={inp} style={inpStyle} value={newForm.signoffUserId} onChange={e => setNewForm(f => ({ ...f, signoffUserId: e.target.value }))}>
                    <option value="">— select —</option>
                    {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </F>
              )}
              <div className="flex gap-2 justify-end pt-2">
                <button type="button" onClick={() => { setShowNewForm(false); setNewForm(BLANK); }} className="px-4 py-2 rounded text-sm" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.08)" }}>Cancel</button>
                <button type="submit" className="px-4 py-2 rounded text-sm font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Add Task</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
