"use client";

// Events stage 2.5 (19 Dec 2026, mock-up "Contract and insurance"): the event's contract from the PSG Event T&Cs,
// signed online by the client; variations after signing; insurance; cancellation terms from the T&Cs.
import { useEffect, useState } from "react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { CLIENT_COVER_STATUS, INSURANCE_STATUS, type EventInsurance } from "@/lib/eventsCore";
import { inputStyle } from "../eventUi";

type Tone = "good" | "warn" | "bad" | null;
type Row = { id: number; kind: string; number: number; title: string; body: string; amount: number | null; termsVersion: number | null; status: string; sentAt: string | null; sentTo: string | null; partySignedName: string | null; partyPosition: string | null; signedOn: string | null; link: string | null; show: { label: string; tone: Tone } };
type Data = {
  contracts: Row[]; contract: { id: number; status: string; signedOn: string | null; signedBy: string | null; termsVersion: number | null } | null; fee: string | null;
  insurance: EventInsurance; insuranceRows: { cover: string; detail: string; status: string; tone: Tone }[]; cancellation: { when: string; pays: string }[];
  terms: { version: number; starter: boolean }; canEdit: boolean;
};
const muted = { color: "var(--nl-text-muted)" } as const;
const line = { borderTop: "1px solid var(--nl-border)" } as const;
const tone = (t: Tone) => t ?? undefined;
const money = (n: number) => `£${Math.abs(n).toLocaleString("en-GB")}`;

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex gap-3 py-2 text-sm" style={line}><span className="nl-caps shrink-0" style={{ width: 110 }}>{label}</span><span className="flex-1">{children}</span></div>;
}

export default function ContractPanel({ eventId }: { eventId: number }) {
  const base = `/api/event-records/${eventId}`;
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<{ kind: "send" | "edit"; row: Row } | "variation" | "insurance" | null>(null);
  useEffect(() => {
    fetch(`${base}/contracts`).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setError(j.error ?? "Couldn't load the contract"); }).catch(() => setError("Couldn't load the contract"));
  }, [base]);
  async function send(url: string, method: string, body?: unknown) {
    setError("");
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error ?? "That didn't save"); return null; }
    setD(j); return j as Data;
  }
  if (!d) return error ? <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p> : <p className="text-sm m-0">Loading…</p>;
  const contract = d.contracts.find(c => c.kind === "contract" && c.status !== "cancelled") ?? null;
  const variations = d.contracts.filter(c => c.kind === "variation");
  const copy = (link: string) => void navigator.clipboard?.writeText(`${window.location.origin}${link}`);

  return (
    <div className="flex flex-col gap-4">
      {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
        <Panel title="Contract">
          <div className="flex items-center gap-2 mb-2">
            {contract ? <Chip tone={tone(contract.show.tone)}>{contract.status === "signed" && contract.signedOn ? `Signed ${contract.signedOn}` : contract.show.label}</Chip> : <Chip tone="bad">No contract yet</Chip>}
          </div>
          <Item label="Terms">{`PSG Event T&Cs ${contract?.termsVersion != null ? (contract.termsVersion ? `v${contract.termsVersion}` : "(starter wording)") : d.terms.starter ? "(starter wording)" : `v${d.terms.version}`}`}</Item>
          <Item label="Signed by">{contract?.status === "signed" ? `${contract.partySignedName}${contract.partyPosition ? `, ${contract.partyPosition}` : ""}, online` : contract?.status === "sent" ? `Sent to ${contract.sentTo} to sign` : "–"}</Item>
          <Item label="Fee">{d.fee ?? "–"}</Item>
          <Item label="Client funds">Held as the client&apos;s agent</Item>
          {d.terms.starter && !contract && <p className="text-xs m-0 mt-2" style={muted}>The T&amp;Cs are still the starter wording: a director checks them in Events › Set up before the first contract goes out.</p>}
          {d.canEdit && (
            <div className="flex flex-wrap gap-2 mt-3">
              {!contract && <Button onClick={() => void send(`${base}/contracts`, "POST", { kind: "contract" })}>Make the contract</Button>}
              {contract?.status === "draft" && <><Button kind="outline" onClick={() => setModal({ kind: "edit", row: contract })}>Check the wording</Button><Button onClick={() => setModal({ kind: "send", row: contract })}>Send to sign</Button><Button kind="outline" onClick={() => void send(`${base}/contracts/${contract.id}`, "DELETE")}>Remove</Button></>}
              {contract?.status === "sent" && contract.link && <><Button kind="outline" onClick={() => copy(contract.link!)}>Copy signing link</Button><Button kind="outline" onClick={() => setModal({ kind: "send", row: contract })}>Send again</Button><Button kind="outline" onClick={() => void send(`${base}/contracts/${contract.id}`, "PUT", { action: "withdraw" })}>Take back</Button></>}
              {contract?.status === "signed" && <Button kind="outline" onClick={() => setModal("variation")}>Send variation</Button>}
            </div>
          )}
          {contract?.status === "signed" && contract.link && <div className="mt-2"><Button kind="outline" href={contract.link}>View signed contract</Button></div>}
        </Panel>

        <Panel title="Insurance">
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <thead><tr className="nl-caps text-left">{["Cover", "Detail", "Status"].map(h => <th key={h} className="py-1 pr-2 font-normal">{h}</th>)}</tr></thead>
            <tbody>{d.insuranceRows.map(r => <tr key={r.cover} style={line}><td className="py-2 pr-2 font-semibold">{r.cover}</td><td className="py-2 pr-2">{r.detail}</td><td className="py-2"><Chip tone={tone(r.tone)}>{r.status}</Chip></td></tr>)}</tbody>
          </table>
          {d.canEdit && <div className="mt-3"><Button kind="outline" onClick={() => setModal("insurance")}>Edit insurance</Button></div>}
        </Panel>
      </div>

      {variations.length > 0 && (
        <Panel title="Variations">
          {variations.map(v => (
            <div key={v.id} className="flex flex-wrap items-center gap-2 py-2 text-sm" style={line}>
              <span className="flex-1 font-semibold">{v.title}{v.amount ? <span className="font-normal" style={muted}>{` · fee ${v.amount > 0 ? "+" : "−"}${money(v.amount)}`}</span> : null}</span>
              <Chip tone={tone(v.show.tone)}>{v.status === "signed" && v.signedOn ? `Signed ${v.signedOn}` : v.show.label}</Chip>
              {d.canEdit && v.status === "draft" && <><Button kind="outline" onClick={() => setModal({ kind: "edit", row: v })}>Wording</Button><Button onClick={() => setModal({ kind: "send", row: v })}>Send to sign</Button></>}
              {d.canEdit && v.status === "sent" && v.link && <><Button kind="outline" onClick={() => copy(v.link!)}>Copy link</Button><Button kind="outline" onClick={() => void send(`${base}/contracts/${v.id}`, "PUT", { action: "withdraw" })}>Take back</Button></>}
              {v.status === "signed" && v.link && <Button kind="outline" href={v.link}>View</Button>}
            </div>
          ))}
        </Panel>
      )}

      <Panel title="Cancellation terms">
        <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
          <thead><tr className="nl-caps text-left"><th className="py-1 pr-2 font-normal">If cancelled</th><th className="py-1 font-normal">Client pays</th></tr></thead>
          <tbody>
            {d.cancellation.map(r => <tr key={r.when} style={line}><td className="py-2 pr-2">{r.when}</td><td className="py-2">{r.pays}</td></tr>)}
            <tr style={line}><td className="py-2 pr-2">Weather</td><td className="py-2">Covered by event cancellation insurance</td></tr>
          </tbody>
        </table>
        <p className="text-xs m-0 mt-2" style={muted}>Terms set in the PSG Event T&amp;Cs. Client funds on cancellation: costs already committed are paid, the rest is refunded.</p>
      </Panel>
      <p className="text-xs m-0" style={muted}>Event contracts are signed online, like other PSG sign-offs. Changes after signing go out as variations.</p>

      {modal && typeof modal === "object" && modal.kind === "send" && <SendModal row={modal.row} onClose={() => setModal(null)} onSend={async b => { if (await send(`${base}/contracts/${modal.row.id}`, "PUT", { action: "send", ...b })) setModal(null); }} />}
      {modal && typeof modal === "object" && modal.kind === "edit" && <WordingModal row={modal.row} onClose={() => setModal(null)} onSave={async body => { if (await send(`${base}/contracts/${modal.row.id}`, "PUT", { body })) setModal(null); }} />}
      {modal === "variation" && <VariationModal onClose={() => setModal(null)} onSave={async b => { if (await send(`${base}/contracts`, "POST", { kind: "variation", ...b })) setModal(null); }} />}
      {modal === "insurance" && <InsuranceModal value={d.insurance} onClose={() => setModal(null)} onSave={async v => { if (await send(`${base}/insurance`, "PUT", v)) setModal(null); }} />}
    </div>
  );
}

function SendModal({ row, onClose, onSend }: { row: Row; onClose: () => void; onSend: (b: { to: string; email: boolean; message: string }) => void }) {
  const [to, setTo] = useState(row.sentTo ?? "");
  const [email, setEmail] = useState(true);
  const [message, setMessage] = useState(`Hello,\n\nHere is the ${row.kind === "contract" ? "event management contract" : row.title.toLowerCase()} to read and sign online. It takes a couple of minutes, on a phone or computer.\n\nAny questions, just reply to this email.\n\nKind regards`);
  return (
    <Modal title={`Send ${row.title.toLowerCase()} to sign`} onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={e => { e.preventDefault(); onSend({ to, email, message }); }}>
        <label className="flex flex-col text-xs gap-1">Client&apos;s email<input type="email" required style={inputStyle} value={to} onChange={e => setTo(e.target.value)} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={email} onChange={e => setEmail(e.target.checked)} />Email them the signing link from the Hub</label>
        {email && <label className="flex flex-col text-xs gap-1">Message<textarea rows={7} style={inputStyle} value={message} onChange={e => setMessage(e.target.value)} /></label>}
        {!email && <p className="text-xs m-0" style={muted}>The link is made and you copy it to send yourself.</p>}
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">{email ? "Send" : "Make the link"}</Button></div>
      </form>
    </Modal>
  );
}

function WordingModal({ row, onClose, onSave }: { row: Row; onClose: () => void; onSave: (body: string) => void }) {
  const [body, setBody] = useState(row.body);
  return (
    <Modal title={`${row.title}: wording`} onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={e => { e.preventDefault(); onSave(body); }}>
        <textarea rows={22} style={{ ...inputStyle, width: "100%", boxSizing: "border-box", fontSize: 13, lineHeight: 1.5 }} value={body} onChange={e => setBody(e.target.value)} />
        <p className="text-xs m-0" style={muted}>Changes here are for this event only. To change the T&amp;Cs for every event, a director edits them in Events › Set up.</p>
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Save</Button></div>
      </form>
    </Modal>
  );
}

function VariationModal({ onClose, onSave }: { onClose: () => void; onSave: (b: { description: string; amount: string }) => void }) {
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  return (
    <Modal title="Send a variation" onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={e => { e.preventDefault(); onSave({ description, amount }); }}>
        <label className="flex flex-col text-xs gap-1">What changes<textarea rows={5} required style={inputStyle} value={description} onChange={e => setDescription(e.target.value)} placeholder="Add a second stage on the Saturday, with its crew and power." /></label>
        <label className="flex flex-col text-xs gap-1">Change to our fee (£, before VAT; minus for less, empty for none)<input type="number" step="0.01" style={inputStyle} value={amount} onChange={e => setAmount(e.target.value)} /></label>
        <p className="text-xs m-0" style={muted}>It&apos;s made as a draft: check it, then send it to sign.</p>
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Make the variation</Button></div>
      </form>
    </Modal>
  );
}

function InsuranceModal({ value, onClose, onSave }: { value: EventInsurance; onClose: () => void; onSave: (v: unknown) => void }) {
  const [c, setC] = useState({ ...value.cancellation, amount: value.cancellation.amount == null ? "" : String(value.cancellation.amount) });
  const [k, setK] = useState({ ...value.client, expires: value.client.expires ?? "" });
  return (
    <Modal title="Insurance" onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={e => { e.preventDefault(); onSave({ cancellation: c, client: k }); }}>
        <h3 className="nl-caps m-0">Event cancellation</h3>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <label className="flex flex-col text-xs gap-1">Status<select style={inputStyle} value={c.status} onChange={e => setC({ ...c, status: e.target.value as typeof c.status })}>{Object.entries(INSURANCE_STATUS).map(([x, l]) => <option key={x} value={x}>{l}</option>)}</select></label>
          <label className="flex flex-col text-xs gap-1">Insurer<input style={inputStyle} value={c.insurer} onChange={e => setC({ ...c, insurer: e.target.value })} /></label>
          <label className="flex flex-col text-xs gap-1">Cover (£)<input type="number" min={0} style={inputStyle} value={c.amount} onChange={e => setC({ ...c, amount: e.target.value })} /></label>
          <label className="flex flex-col text-xs gap-1">Policy number<input style={inputStyle} value={c.policy} onChange={e => setC({ ...c, policy: e.target.value })} /></label>
        </div>
        <h3 className="nl-caps m-0">Client&apos;s own cover</h3>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
          <label className="flex flex-col text-xs gap-1">Status<select style={inputStyle} value={k.status} onChange={e => setK({ ...k, status: e.target.value as typeof k.status })}>{Object.entries(CLIENT_COVER_STATUS).map(([x, l]) => <option key={x} value={x}>{l}</option>)}</select></label>
          <label className="flex flex-col text-xs gap-1">Insurer<input style={inputStyle} value={k.insurer} onChange={e => setK({ ...k, insurer: e.target.value })} /></label>
          <label className="flex flex-col text-xs gap-1">Expires<input type="date" style={inputStyle} value={k.expires} onChange={e => setK({ ...k, expires: e.target.value })} /></label>
        </div>
        <p className="text-xs m-0" style={muted}>PSG&apos;s public liability is set once for every event in Events › Set up. Put certificates in Documents.</p>
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Save</Button></div>
      </form>
    </Modal>
  );
}
