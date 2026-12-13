"use client";

// The actions an app offers for an inbox item or an account (13 Dec 2026, wave 2): one button each; an action that
// needs text (a reply, a reason) or values (days, a plan) opens a small form first; a dangerous one asks first.
// The Hub server checks the action again against the app before sending. The same request sent twice (a double
// click, a retry) carries the same requestId, so the app does it once.
import { useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import type { ActionDef, ActionReply } from "@/lib/appsActionsCore";
import { bad, btnGhost, btnGhostStyle, btnSolid, btnSolidStyle, good, inputCls, inputStyle, muted, useRequestId } from "./AppsUi";

export default function ActionButtons({ appKey, appName, target, actions, onDone }: { appKey: string; appName: string; target: string; actions: ActionDef[]; onDone: (r: Extract<ActionReply, { ok: true }>) => void }) {
  const [open, setOpen] = useState<ActionDef | null>(null);
  const [text, setText] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ msg: string; field?: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const rid = useRequestId();

  if (!actions.length) return null;

  async function send(def: ActionDef, t: string, v: Record<string, string>) {
    if (sending) return;
    if (def.danger && !(await confirmDialog(`${def.label} in ${appName}?`, { confirmLabel: def.label, danger: true }))) return;
    const payload = { action: def.key, target, ...(t.trim() ? { text: t } : {}), ...(Object.keys(v).length ? { values: v } : {}) };
    setSending(true);
    setError(null);
    setDone(null);
    try {
      const res = await fetch(`/api/apps/${encodeURIComponent(appKey)}/actions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...payload, requestId: rid.idFor(payload) }) });
      const json = await res.json().catch(() => null);
      if (json?.ok === true) {
        rid.reset();
        setDone(typeof json.message === "string" ? json.message : "Done.");
        setOpen(null); setText(""); setValues({});
        onDone(json);
      } else setError({ msg: typeof json?.error === "string" ? json.error : `Couldn't do that (${res.status})`, field: typeof json?.field === "string" ? json.field : undefined });
    } catch {
      setError({ msg: "Couldn't reach the Hub. Press it again: the same request won't be done twice." });
    } finally {
      setSending(false);
    }
  }

  function click(def: ActionDef) {
    if (def.needsText || def.fields?.length || def.key === "decline") { setOpen(def); setError(null); setDone(null); return; }
    void send(def, "", {});
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {actions.map(a => (
          <button key={a.key} type="button" disabled={sending} onClick={() => click(a)} aria-pressed={open?.key === a.key}
            className={btnGhost} style={{ ...btnGhostStyle, ...(a.danger ? { borderColor: "#7a2a35", color: "#FFB4A8" } : {}), cursor: sending ? "wait" : "pointer" }}>{a.label}</button>
        ))}
      </div>
      {open && (
        <form className="space-y-3 rounded-lg border p-3" style={{ borderColor: "var(--psg-card-border)" }} onSubmit={e => { e.preventDefault(); void send(open, text, values); }}>
          {(open.needsText || open.key === "decline") && (
            <div>
              <label htmlFor="act-text" className="block text-xs font-medium mb-1" style={muted}>{open.textLabel ?? (open.needsText ? "Text" : "Reason (optional)")}</label>
              <textarea id="act-text" rows={open.key === "reply" ? 6 : 3} maxLength={4000} className={inputCls} style={inputStyle} value={text} onChange={e => setText(e.target.value)} disabled={sending}
                aria-invalid={error?.field === "text"} aria-describedby={error?.field === "text" ? "act-err" : undefined} />
            </div>
          )}
          {open.fields?.map(f => {
            const id = `act-f-${f.key}`, v = values[f.key] ?? "";
            const set = (val: string) => setValues(x => ({ ...x, [f.key]: val }));
            return (
              <div key={f.key}>
                <label htmlFor={id} className="block text-xs font-medium mb-1" style={muted}>{f.label}{f.required ? "" : " (optional)"}</label>
                {f.type === "select" ? (
                  <select id={id} className={inputCls} style={inputStyle} value={v} onChange={e => set(e.target.value)} disabled={sending} aria-invalid={error?.field === f.key}>
                    <option value="">Choose…</option>
                    {f.options?.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
                  </select>
                ) : (
                  <input id={id} type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} maxLength={200} className={inputCls} style={inputStyle} value={v} onChange={e => set(e.target.value)} disabled={sending} aria-invalid={error?.field === f.key} />
                )}
                {error?.field === f.key && <p className="text-xs m-0 mt-1" style={bad} role="alert">{error.msg}</p>}
              </div>
            );
          })}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => { setOpen(null); setError(null); }} className={btnGhost} style={btnGhostStyle}>Cancel</button>
            <button type="submit" disabled={sending} className={btnSolid} style={{ ...btnSolidStyle, ...(open.danger ? { background: "#9b2c3b" } : {}), cursor: sending ? "wait" : "pointer" }}>{sending ? "Sending…" : open.label}</button>
          </div>
        </form>
      )}
      {error && !(open?.fields?.some(f => f.key === error.field)) && <p id="act-err" className="text-sm m-0" style={bad} role="alert">{error.msg}</p>}
      {done && <p className="text-sm m-0" style={good} role="status">{done}</p>}
    </div>
  );
}
