"use client";

// In-app replacements for the browser's confirm() and alert(), which some views (embedded,
// installed app, some mobile browsers) block or show without the app's styling.
//   if (!(await confirmDialog("Delete this note?"))) return;
//   alertDialog("Couldn't save");
// <DialogHost /> is mounted once in the root layout.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Request = {
  kind: "confirm" | "alert" | "prompt";
  placeholder?: string;
  optional?: boolean; // a prompt that can be left blank (resolves "")
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
  resolve: (ok: boolean, text?: string) => void;
};

let show: ((r: Request) => void) | null = null;
const pending: Request[] = [];

function open(r: Omit<Request, "resolve">): Promise<boolean> {
  return new Promise(resolve => {
    const req = { ...r, resolve: (ok: boolean) => resolve(ok) };
    if (show) show(req);
    else pending.push(req);
  });
}

const DESTRUCTIVE = /^(delete|remove|permanently|archive)\b/i;

export function confirmDialog(message: string, opts: { confirmLabel?: string; cancelLabel?: string; danger?: boolean } = {}): Promise<boolean> {
  const verb = message.match(DESTRUCTIVE)?.[1];
  return open({
    kind: "confirm",
    message,
    confirmLabel: opts.confirmLabel ?? (verb ? verb[0].toUpperCase() + verb.slice(1).toLowerCase() : "OK"),
    cancelLabel: opts.cancelLabel ?? "Cancel",
    danger: opts.danger ?? !!verb,
  });
}

export function alertDialog(message: string): Promise<void> {
  return open({ kind: "alert", message, confirmLabel: "OK", cancelLabel: "", danger: false }).then(() => undefined);
}

/** Asks for a line of text (e.g. a reason, 13 Dec 2026). Resolves to the text, or null if cancelled or left blank. */
export function promptDialog(message: string, opts: { confirmLabel?: string; placeholder?: string; optional?: boolean } = {}): Promise<string | null> {
  return new Promise(resolve => {
    const req: Request = { kind: "prompt", message, confirmLabel: opts.confirmLabel ?? "OK", cancelLabel: "Cancel", danger: false, placeholder: opts.placeholder, optional: opts.optional,
      resolve: (ok, text) => resolve(!ok ? null : text?.trim() ? text.trim() : opts.optional ? "" : null) };
    if (show) show(req);
    else pending.push(req);
  });
}

export function DialogHost() {
  const [text, setText] = useState("");
  const [queue, setQueue] = useState<Request[]>([]);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const backTo = useRef<HTMLElement | null>(null);
  const current = queue[0];

  useEffect(() => {
    show = r => setQueue(q => [...q, r]);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- picks up dialogs requested before the host mounted
    if (pending.length) setQueue(q => [...q, ...pending.splice(0)]);
    return () => { show = null; };
  }, []);

  // A dangerous action starts on Cancel, so Enter can't delete by accident; focus goes back where it
  // was when the dialog closes (round 4 audit)
  useEffect(() => {
    if (!current) return;
    if (!backTo.current && document.activeElement instanceof HTMLElement) backTo.current = document.activeElement;
    if (current.kind === "prompt") return; // its text box takes the focus
    (current.danger && cancelRef.current ? cancelRef.current : confirmRef.current)?.focus();
  }, [current]);
  useEffect(() => {
    if (current || !backTo.current) return;
    const el = backTo.current;
    backTo.current = null;
    if (el.isConnected) el.focus();
  }, [current]);

  if (!current) return null;
  const close = (ok: boolean) => { current.resolve(ok, text); setText(""); setQueue(q => q.slice(1)); };
  // Inside a company space (TWS and the like) the dialog wears that space's look, not PSG navy: it's
  // drawn inside the space's shell so the space's colours and font apply (8 Dec 2026, Toby)
  const shell = document.querySelector<HTMLElement>(".tws-shell");
  const look = shell
    ? { box: { backgroundColor: "var(--tws-card)", borderColor: "var(--tws-line)", color: "var(--tws-ink)", fontFamily: "var(--tws-font), system-ui, sans-serif", borderRadius: 0 },
        text: "text-sm leading-relaxed whitespace-pre-line", cancel: { borderColor: "var(--tws-line)", color: "var(--tws-muted)", borderRadius: 0 },
        ok: { backgroundColor: "var(--tws-char)", color: "var(--tws-on-char, #ffffff)", borderRadius: 0 } }
    : { box: { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)", fontFamily: "var(--nl-font, inherit)" },
        text: "text-sm leading-relaxed text-white whitespace-pre-line", cancel: { borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" },
        // New look: the accent is pale, so its text is navy; the old look's blue keeps white text
        ok: { backgroundColor: "var(--psg-blue)", color: "var(--nl-accent-ink, #ffffff)" } };

  const dialog = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
      onMouseDown={e => { if (e.target === e.currentTarget) close(false); }}
      // stopPropagation: Escape cancels only this dialog, not a Modal underneath it
      onKeyDown={e => {
        if (e.key === "Escape") { e.stopPropagation(); close(false); return; }
        // Tab stays inside the dialog
        if (e.key === "Tab" && boxRef.current) {
          const items = [...boxRef.current.querySelectorAll<HTMLElement>("input, button")];
          if (!items.length) return;
          const first = items[0], last = items[items.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      }}
    >
      <div
        ref={boxRef}
        role={current.kind === "alert" ? "dialog" : "alertdialog"}
        aria-modal="true"
        aria-describedby="psg-dialog-message"
        // Sits outside the page (.nl-main), so it picks up the new look's font and square corners here
        className="psg-dialog w-full max-w-sm rounded-xl border p-5 space-y-4 shadow-2xl"
        style={look.box}
      >
        <p id="psg-dialog-message" className={look.text}>{current.message}</p>
        {current.kind === "prompt" && (
          <input autoFocus aria-label={current.placeholder ?? "Your answer"} value={text} onChange={e => setText(e.target.value)} placeholder={current.placeholder}
            onKeyDown={e => { if (e.key === "Enter" && text.trim()) { e.preventDefault(); close(true); } }}
            className="w-full px-3 py-2 rounded border text-sm bg-transparent" style={{ borderColor: look.cancel.borderColor, color: "inherit" }} maxLength={300} />
        )}
        <div className="flex justify-end gap-2">
          {current.kind !== "alert" && (
            <button ref={cancelRef} type="button" onClick={() => close(false)}
              className="px-4 py-2 rounded text-sm border hover:bg-white/5 transition-colors"
              style={look.cancel}>
              {current.cancelLabel}
            </button>
          )}
          <button ref={confirmRef} type="button" disabled={current.kind === "prompt" && !current.optional && !text.trim()} onClick={() => close(true)}
            className="px-4 py-2 rounded text-sm font-semibold hover:opacity-90 transition-opacity"
            style={current.danger ? { ...look.ok, backgroundColor: "#dc2626", color: "#ffffff" } : look.ok}>
            {current.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
  return shell ? createPortal(dialog, shell) : dialog;
}
