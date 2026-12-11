"use client";

// A finger or mouse signature box. Calls onChange with a PNG data URL, or null when cleared.
// `mine` (11 Dec 2026): the box is for the signed-in person's own signature, so it offers their saved
// signature (My Profile) with one click, and can save what they've drawn as it. Never set it where
// someone else signs on this device (a trainee, a client, a candidate).
import { useEffect, useRef, useState } from "react";

let savedSig: Promise<string | null> | null = null;
/** The signed-in person's saved signature (fetched once per page). */
export function loadSavedSignature(refresh = false) {
  if (!savedSig || refresh) savedSig = fetch("/api/me/signature", { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(j => j?.png ?? null).catch(() => null);
  return savedSig;
}

/** Draw a picture (data URL) onto a canvas on white, fitted and centred. */
export function drawFitted(c: HTMLCanvasElement, src: string) {
  return new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const g = c.getContext("2d")!;
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      const s = Math.min((c.width - 16) / img.width, (c.height - 16) / img.height, 4);
      const w = img.width * s, h = img.height * s;
      g.drawImage(img, (c.width - w) / 2, (c.height - h) / 2, w, h);
      resolve();
    };
    img.onerror = () => reject(new Error("That picture didn't open"));
    img.src = src;
  });
}

export default function SignaturePad({ label, onChange, height = 140, mine = false }: { label: string; onChange: (png: string | null) => void; height?: number; mine?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [signed, setSigned] = useState(false);
  const inked = useRef(false); // set during the stroke (state lags a render behind)
  const [saved, setSaved] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [fromSaved, setFromSaved] = useState(false); // the box holds the saved signature, as it is

  useEffect(() => {
    if (!mine) return;
    let live = true;
    loadSavedSignature().then(p => { if (live) setSaved(p); });
    return () => { live = false; };
  }, [mine]);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = ref.current!, r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height };
  };
  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    last.current = pos(e);
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!last.current) return;
    const g = ref.current!.getContext("2d")!, p = pos(e);
    g.strokeStyle = "#111"; g.lineWidth = 2.5; g.lineCap = "round"; g.lineJoin = "round";
    g.beginPath(); g.moveTo(last.current.x, last.current.y); g.lineTo(p.x, p.y); g.stroke();
    last.current = p;
    inked.current = true;
    if (!signed) setSigned(true);
    if (fromSaved) setFromSaved(false);
  }
  function up() {
    last.current = null;
    if (inked.current) onChange(ref.current!.toDataURL("image/png"));
  }
  function clear() {
    const c = ref.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    inked.current = false; setSigned(false); setNote(""); setFromSaved(false); onChange(null);
  }
  async function useSaved() {
    if (!saved) return;
    const c = ref.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    await drawFitted(c, saved);
    inked.current = true; setSigned(true); setNote(""); setFromSaved(true);
    onChange(c.toDataURL("image/png"));
  }
  async function saveAsMine() {
    const png = ref.current!.toDataURL("image/png");
    const r = await fetch("/api/me/signature", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ png }) });
    if (r.ok) { setSaved(png); loadSavedSignature(true); setNote("Saved as your signature"); } else setNote("That didn't save");
  }
  const linkStyle = { color: "#1E4DB7" };
  return (
    // Its own white panel with dark text, so it reads the same on light (TWS) and dark (Hub) pages
    <div className="flex flex-col gap-1" style={{ background: "#fff", padding: 6, borderRadius: 6 }}>
      <div className="flex justify-between items-baseline gap-3 text-xs font-semibold" style={{ color: "#555" }}>
        <span className="mr-auto">{label}</span>
        {mine && saved && <button type="button" onClick={useSaved} className="underline" style={linkStyle}>Use my saved signature</button>}
        <button type="button" onClick={clear} className="underline">Clear</button>
      </div>
      <canvas ref={ref} width={560} height={height} aria-label={`${label}: draw a signature`} role="img"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        style={{ width: "100%", height, background: "#fff", border: `1px solid ${signed ? "var(--tws-char, #222)" : "var(--tws-line, #ccc)"}`, touchAction: "none", cursor: "crosshair" }} />
      {mine && (
        <div className="text-[11px] flex gap-3" style={{ color: "#555" }}>
          {note ? <span>{note}</span> : signed && !fromSaved && <button type="button" onClick={saveAsMine} className="underline" style={linkStyle}>{saved ? "Save this as my signature instead" : "Save this as my signature"}</button>}
          {!saved && !signed && <span>Save a signature once on <a href="/profile" className="underline" style={linkStyle}>My Profile</a> to use it with one click.</span>}
        </div>
      )}
    </div>
  );
}
