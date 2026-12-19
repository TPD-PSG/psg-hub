"use client";

// Events stage 2.4 (19 Dec 2026, mock-up "Safety and licensing" › Sign-off pack): one PDF for the SAG or venue — the
// EMP, numbers, licences, supplier certificates and site plans, then the H&S pack's RAs and method statements.
// Preview, download, or send it from the Hub (the H&S pack must be countersigned first).
import { useEffect, useState } from "react";
import { Button, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import type { SignoffExport, SignoffSend } from "@/lib/eventSignoff";
import type { PackExport } from "@/lib/hsPackParts";
import { inputStyle } from "../eventUi";

const muted = { color: "var(--nl-text-muted)" } as const;
const when = (v: string) => new Date(v).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

async function makePdf(eventId: number) {
  const r = await fetch(`/api/event-records/${eventId}/signoff`);
  const x = (await r.json().catch(() => null)) as SignoffExport | { error?: string } | null;
  if (!r.ok || !x || !("event" in x)) throw new Error((x as { error?: string } | null)?.error ?? "Couldn't get the pack");
  let hs: PackExport | null = null;
  if (x.pack) { const h = await fetch(`/api/hs/show-packs/${x.pack.id}/export?venue=own`); if (h.ok) hs = (await h.json()) as PackExport; }
  const { buildSignoffPdf } = await import("@/lib/eventSignoffPdf");
  return { doc: await buildSignoffPdf(x, hs), x, name: `${x.event.name} sign-off pack`.replace(/[\\/:*?"<>|]+/g, "-"), missedHs: !!x.pack && !hs };
}

export default function SignoffPack({ eventId, canEdit, refreshKey }: { eventId: number; canEdit: boolean; refreshKey: number }) {
  const [info, setInfo] = useState<SignoffExport | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  useEffect(() => {
    fetch(`/api/event-records/${eventId}/signoff`).then(r => (r.ok ? r.json() : null)).then(d => setInfo(d)).catch(() => setInfo(null));
  }, [eventId, refreshKey]);
  async function open(download: boolean) {
    setError(""); setBusy(download ? "download" : "preview");
    try {
      const { doc, name, missedHs } = await makePdf(eventId);
      if (download) doc.save(`${name}.pdf`); else window.open(URL.createObjectURL(doc.output("blob")), "_blank", "noopener");
      if (missedHs) setError("The H&S pack's RAs aren't in it: only Hub staff with H&S access can add them.");
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't make the pack"); }
    setBusy(null);
  }
  const signed = !!info?.pack?.countersigned;
  return (
    <Panel title="Sign-off pack">
      <p className="text-sm m-0">One PDF for the SAG or venue: EMP, RAs, plans, certificates, licences.</p>
      {info && !info.pack && <p className="text-xs m-0 mt-1" style={muted}>There&apos;s no H&amp;S pack yet: start it below, so the risk assessments go in.</p>}
      {info?.pack && !signed && <p className="text-xs m-0 mt-1" style={muted}>The H&amp;S pack isn&apos;t countersigned yet, so the PDF says DRAFT and it can&apos;t be sent from the Hub.</p>}
      {info && <p className="text-xs m-0 mt-1" style={muted}>{`${info.sitePlans.length} site plan${info.sitePlans.length === 1 ? "" : "s"} from Documents can go with it.`}</p>}
      {error && <p role="alert" className="text-sm m-0 mt-2" style={{ color: "var(--nl-bad)" }}>{error}</p>}
      <div className="flex flex-wrap gap-2 mt-3">
        <Button kind="outline" disabled={!!busy} onClick={() => void open(false)}>{busy === "preview" ? "Making it…" : "Preview pack"}</Button>
        <Button kind="outline" disabled={!!busy} onClick={() => void open(true)}>{busy === "download" ? "Making it…" : "Download"}</Button>
        {canEdit && <Button disabled={!signed} title={signed ? undefined : "The H&S pack needs a director's countersign first"} onClick={() => setSending(true)}>Send to SAG</Button>}
      </div>
      {!!info?.sends.length && (
        <div className="mt-3 text-xs" style={muted}>{info.sends.slice().reverse().slice(0, 5).map((s, i) => <div key={i}>{`Sent to ${s.to} ${when(s.at)}${s.by ? ` by ${s.by}` : ""}${s.plans ? ` with ${s.plans} plan${s.plans === 1 ? "" : "s"}` : ""}`}</div>)}</div>
      )}
      {sending && info && <SendModal eventId={eventId} info={info} onClose={() => setSending(false)} onSent={sends => { setInfo({ ...info, sends }); setSending(false); }} />}
    </Panel>
  );
}

function SendModal({ eventId, info, onClose, onSent }: { eventId: number; info: SignoffExport; onClose: () => void; onSent: (s: SignoffSend[]) => void }) {
  const [to, setTo] = useState("");
  const [plans, setPlans] = useState(info.sitePlans.length > 0);
  const [message, setMessage] = useState(`Hello,\n\nPlease find attached the event sign-off pack for ${info.event.name} (${info.event.dates}): the event management plan, risk assessments, method statements, supplier certificates and licences${info.sitePlans.length ? ", with the site plans" : ""}.\n\nAny questions, just reply to this email.\n\nKind regards`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const { doc } = await makePdf(eventId);
      const pdf = doc.output("datauristring");
      const r = await fetch(`/api/event-records/${eventId}/signoff/send`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to, message, pdf, plans }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setError(d.error ?? "It didn't send"); else onSent(d.sends);
    } catch (err) { setError(err instanceof Error ? err.message : "It didn't send"); }
    setBusy(false);
  }
  return (
    <Modal title="Send the sign-off pack" onClose={onClose}>
      <form onSubmit={send} className="nl-scope flex flex-col gap-3">
        <label className="flex flex-col text-xs gap-1">To (the SAG or venue)<input type="email" required style={inputStyle} value={to} onChange={e => setTo(e.target.value)} /></label>
        <label className="flex flex-col text-xs gap-1">Message<textarea rows={8} style={inputStyle} value={message} onChange={e => setMessage(e.target.value)} /></label>
        {info.sitePlans.length > 0 && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={plans} onChange={e => setPlans(e.target.checked)} />{`Attach the site plans (${info.sitePlans.map(s => s.name).join(", ")})`}</label>}
        <p className="text-xs m-0" style={muted}>It goes from the Hub with replies to you. The Hub keeps a record of when and who it went to.</p>
        {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? "Sending…" : "Send"}</Button></div>
      </form>
    </Modal>
  );
}
