"use client";

// In-app replacements for the browser's confirm() and alert(), which some views (embedded,
// installed app, some mobile browsers) block or show without the app's styling.
//   if (!(await confirmDialog("Delete this note?"))) return;
//   alertDialog("Couldn't save");
// <DialogHost /> is mounted once in the root layout.
import { useEffect, useRef, useState } from "react";

type Request = {
  kind: "confirm" | "alert";
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
  resolve: (ok: boolean) => void;
};

let show: ((r: Request) => void) | null = null;
const pending: Request[] = [];

function open(r: Omit<Request, "resolve">): Promise<boolean> {
  return new Promise(resolve => {
    const req = { ...r, resolve };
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

export function DialogHost() {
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
    (current.danger && cancelRef.current ? cancelRef.current : confirmRef.current)?.focus();
  }, [current]);
  useEffect(() => {
    if (current || !backTo.current) return;
    const el = backTo.current;
    backTo.current = null;
    if (el.isConnected) el.focus();
  }, [current]);

  if (!current) return null;
  const close = (ok: boolean) => { current.resolve(ok); setQueue(q => q.slice(1)); };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
      onMouseDown={e => { if (e.target === e.currentTarget) close(false); }}
      // stopPropagation: Escape cancels only this dialog, not a Modal underneath it
      onKeyDown={e => {
        if (e.key === "Escape") { e.stopPropagation(); close(false); return; }
        // Tab stays inside the dialog
        if (e.key === "Tab" && boxRef.current) {
          const items = [...boxRef.current.querySelectorAll<HTMLElement>("button")];
          if (!items.length) return;
          const first = items[0], last = items[items.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      }}
    >
      <div
        ref={boxRef}
        role={current.kind === "confirm" ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-describedby="psg-dialog-message"
        // Sits outside the page (.nl-main), so it picks up the new look's font and square corners here
        className="psg-dialog w-full max-w-sm rounded-xl border p-5 space-y-4 shadow-2xl"
        style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)", fontFamily: "var(--nl-font, inherit)" }}
      >
        <p id="psg-dialog-message" className="text-sm leading-relaxed text-white whitespace-pre-line">{current.message}</p>
        <div className="flex justify-end gap-2">
          {current.kind === "confirm" && (
            <button ref={cancelRef} type="button" onClick={() => close(false)}
              className="px-4 py-2 rounded text-sm border hover:bg-white/5 transition-colors"
              style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
              {current.cancelLabel}
            </button>
          )}
          <button ref={confirmRef} type="button" onClick={() => close(true)}
            className="px-4 py-2 rounded text-sm font-semibold hover:opacity-90 transition-opacity"
            // New look: the accent is pale, so its text is navy; the old look's blue keeps white text
            style={{ backgroundColor: current.danger ? "#dc2626" : "var(--psg-blue)", color: current.danger ? "#ffffff" : "var(--nl-accent-ink, #ffffff)" }}>
            {current.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
