"use client";

// My Profile (11 Dec 2026): your saved signature. Draw it or upload a picture of it once; signing boxes
// for your own signature then offer "Use my saved signature". Only you can see or use it.
import { useEffect, useRef, useState } from "react";
import SignaturePad, { drawFitted, loadSavedSignature } from "@/components/SignaturePad";

const card = "rounded-xl border p-6 mb-4";
const cardStyle = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const btn = "text-sm px-3 py-1.5 rounded border hover:bg-white/10 transition-colors text-white disabled:opacity-50";
const btnStyle = { borderColor: "rgba(255,255,255,0.2)" };

/** A photo or scan of a signature, as a PNG on white sized like a drawn one. */
async function fromFile(file: File): Promise<string> {
  const url = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error("That file didn't open")); r.readAsDataURL(file); });
  const c = document.createElement("canvas"); c.width = 560; c.height = 140;
  await drawFitted(c, url);
  return c.toDataURL("image/png");
}

export default function SignatureCard() {
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  const [mode, setMode] = useState<"view" | "draw" | "check">("view");
  const [png, setPng] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { loadSavedSignature(true).then(setSaved); }, []);

  async function save(p: string) {
    setBusy(true); setMsg("");
    const r = await fetch("/api/me/signature", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ png: p }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg(j.error ?? "That didn't save");
    setSaved(p); loadSavedSignature(true); setMode("view"); setPng(null); setMsg("Signature saved!");
  }
  async function remove() {
    if (!confirm("Remove your saved signature? Anything you've already signed keeps its signature.")) return;
    setBusy(true);
    await fetch("/api/me/signature", { method: "DELETE" });
    setBusy(false); setSaved(null); loadSavedSignature(true); setMsg("");
  }
  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) return setMsg("Upload a picture (PNG or JPG) of your signature");
    try { setPng(await fromFile(f)); setMode("check"); setMsg(""); } catch { setMsg("That picture didn't open"); }
  }

  return (
    <div className={card} style={cardStyle}>
      <h2 className="text-sm font-semibold text-white mb-1">My signature</h2>
      <p className="text-xs mb-4" style={muted}>Save your signature once, then sign with one click where it&apos;s you signing: risk assessments, method statements, H&amp;S packs, CPPs, policy and machine inductions. Only you can use it, and you still choose to sign each time.</p>

      {mode === "view" && (
        <>
          {saved === undefined ? <p className="text-sm" style={muted}>Loading…</p> : saved ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={saved} alt="Your saved signature" className="w-full max-w-sm rounded border bg-white" style={{ borderColor: "rgba(255,255,255,0.2)" }} />
          ) : <p className="text-sm" style={muted}>No saved signature yet.</p>}
          <div className="flex flex-wrap gap-2 mt-3">
            <button type="button" className={btn} style={btnStyle} disabled={busy} onClick={() => { setMode("draw"); setPng(null); setMsg(""); }}>Draw {saved ? "a new one" : "it"}</button>
            <button type="button" className={btn} style={btnStyle} disabled={busy} onClick={() => fileRef.current?.click()}>Upload a picture</button>
            {saved && <button type="button" className={btn} style={{ ...btnStyle, color: "#fca5a5" }} disabled={busy} onClick={remove}>Remove</button>}
          </div>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={upload} />
          <p className="text-xs mt-2" style={muted}>For a picture: sign in dark ink on plain white paper and take a close photo, or scan it.</p>
        </>
      )}

      {mode === "draw" && (
        <div className="space-y-3">
          <div className="bg-white p-2 rounded"><SignaturePad label="Sign here with your finger or mouse" onChange={setPng} /></div>
          <div className="flex gap-2">
            <button type="button" className={btn} style={btnStyle} onClick={() => setMode("view")}>Cancel</button>
            <button type="button" className={btn} style={{ background: "#C9D2F0", color: "#000C3B", fontWeight: 700 }} disabled={busy || !png} onClick={() => png && save(png)}>{busy ? "Saving…" : "Save signature"}</button>
          </div>
        </div>
      )}

      {mode === "check" && png && (
        <div className="space-y-3">
          <p className="text-xs" style={muted}>Check it looks right: this is how it will appear on what you sign.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={png} alt="Your uploaded signature" className="w-full max-w-sm rounded border bg-white" style={{ borderColor: "rgba(255,255,255,0.2)" }} />
          <div className="flex gap-2">
            <button type="button" className={btn} style={btnStyle} onClick={() => { setMode("view"); setPng(null); }}>Cancel</button>
            <button type="button" className={btn} style={{ background: "#C9D2F0", color: "#000C3B", fontWeight: 700 }} disabled={busy} onClick={() => save(png)}>{busy ? "Saving…" : "Save signature"}</button>
          </div>
        </div>
      )}
      {msg && <p className="text-xs mt-2" style={{ color: msg.includes("!") ? "#4ade80" : "#f87171" }}>{msg}</p>}
    </div>
  );
}
