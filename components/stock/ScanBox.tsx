"use client";

// Scanning workshop stock (8 Dec 2026): a box a handheld scanner types into (it ends with Enter), which
// also takes a typed code or part of a name, and the phone's camera for QR labels.
import { useRef, useState } from "react";
import CameraScanner from "@/components/rentals/CameraScanner";
import { btnLine, input, label as lbl } from "@/lib/twsUi";

export type Findable = { id: number; name: string; code?: string | null };

/** The item a scan or typed text means: an exact code (with or without #), else the only name that contains it. */
export function findItem<T extends Findable>(items: T[], raw: string): { item: T } | { error: string; choices?: T[] } {
  const t = raw.trim().replace(/^#/, "");
  if (!t) return { error: "Scan a label or type a code" };
  const hit = items.find(i => i.code && i.code.toLowerCase() === t.toLowerCase());
  if (hit) return { item: hit };
  const named = items.filter(i => i.name.toLowerCase().includes(t.toLowerCase()));
  if (named.length === 1) return { item: named[0] };
  if (named.length > 1) return { error: `${named.length} items match "${t}": pick one`, choices: named.slice(0, 8) };
  return { error: `Nothing here has the code ${t}` };
}

export default function ScanBox<T extends Findable>({ items, onItem, label = "Scan a QR label, or type a code or name" }: { items: T[]; onItem: (item: T) => void; label?: string }) {
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [choices, setChoices] = useState<T[]>([]);
  const [camera, setCamera] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const go = (raw: string) => {
    const r = findItem(items, raw);
    if ("item" in r) { onItem(r.item); setText(""); setMsg(null); setChoices([]); }
    else { setMsg(r.error); setChoices(r.choices ?? []); }
    box.current?.focus();
  };
  return (
    <div className="flex flex-col gap-2">
      <form onSubmit={e => { e.preventDefault(); go(text); }} className="flex gap-2 flex-wrap items-end">
        <div className="flex-1 min-w-[14rem]"><label htmlFor="scan-box" style={lbl}>{label}</label>
          <input id="scan-box" ref={box} autoFocus autoComplete="off" inputMode="search" value={text} onChange={e => setText(e.target.value)} style={{ ...input, fontSize: 16 }} placeholder="e.g. 01140 or 18mm ply" /></div>
        <button type="submit" style={btnLine}>Find</button>
        <button type="button" onClick={() => setCamera(c => !c)} style={btnLine}>{camera ? "Close camera" : "Use camera"}</button>
      </form>
      {msg && <p role="alert" className="text-sm m-0" style={{ color: "var(--tws-bad-ink)" }}>{msg}</p>}
      {choices.length > 0 && <div className="flex gap-2 flex-wrap">{choices.map(c => <button key={c.id} type="button" onClick={() => { onItem(c); setText(""); setMsg(null); setChoices([]); }} className="text-xs font-semibold px-2 py-1" style={{ border: "1px solid var(--tws-line)", background: "var(--tws-card)", color: "var(--tws-ink)" }}>{c.name}{c.code ? ` #${c.code}` : ""}</button>)}</div>}
      {camera && <CameraScanner onCode={go} onClose={() => setCamera(false)} />}
    </div>
  );
}
