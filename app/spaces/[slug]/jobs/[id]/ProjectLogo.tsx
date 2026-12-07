"use client";

// The build's project logo, at the top of the build page (8 Dec 2026, Toby). It goes on the build's
// quotes, variations, collection pack and all its labels; not on purchase orders. Without one of
// its own, the production's logo is used.
import { useCallback, useEffect, useRef, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { muted } from "@/lib/twsUi";

type Info = { url: string | null; own: boolean; canChange: boolean };

export default function ProjectLogo({ jobId }: { jobId: number }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => { const r = await fetch(`/api/build-packages/${jobId}/logo`).catch(() => null); if (r?.ok) setInfo(await r.json()); }, [jobId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the logo once the page shows
  useEffect(() => { load(); }, [load]);

  async function send(method: "POST" | "DELETE", f?: File) {
    let body: FormData | undefined;
    if (f) { body = new FormData(); body.append("artwork", f); }
    setBusy(true);
    const r = await fetch(`/api/build-packages/${jobId}/artwork`, { method, body }).catch(() => null);
    setBusy(false);
    if (!r) return alertDialog("Couldn't reach the Hub. Check your connection and try again.");
    if (!r.ok) return alertDialog((await r.json().catch(() => ({}))).error ?? "That didn't work");
    load();
  }
  async function remove() {
    if (await confirmDialog("Remove this build's project logo? Its production's logo is used instead, if it has one.")) send("DELETE");
  }

  if (!info) return null;
  return (
    <div className="flex items-center gap-3 shrink-0">
      <div className="w-20 h-20 flex items-center justify-center overflow-hidden" style={{ border: "1px solid var(--tws-line)", background: "#fff" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- our own API */}
        {info.url ? <img src={info.url} alt="Project logo" className="max-w-full max-h-full object-contain" /> : <span className="text-[11px] text-center px-1" style={{ color: "#6b6f76" }}>No project logo</span>}
      </div>
      <div className="flex flex-col gap-1 text-xs">
        <span className="font-bold">Project logo</span>
        <span style={muted}>{info.own ? "On its quotes, variations, collection pack and labels" : info.url ? "The production's logo, until you upload one" : "Goes on its quotes, variations, collection pack and labels"}</span>
        {info.canChange && (
          <span className="flex gap-2">
            <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Project logo image" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) send("POST", f); }} />
            <button type="button" disabled={busy} className="font-bold underline" style={{ color: "var(--tws-accent-ink)" }} onClick={() => file.current?.click()}>{info.own ? "Change" : "Upload"}</button>
            {info.own && <button type="button" disabled={busy} className="font-bold underline" style={{ color: "var(--tws-accent-ink)" }} onClick={remove}>Remove</button>}
          </span>
        )}
      </div>
    </div>
  );
}
