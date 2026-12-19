"use client";

// Events stage 4.4 (mock-up "Income"): sponsors (what they get, value, invoice, logo approval), traders and
// concessions (pitch, fee or share, paperwork) and, for charity events, fundraising against a target.
import { useEffect, useState } from "react";
import { Paperclip, Plus } from "lucide-react";
import { Button, Chip, Panel, StatTile } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { FUNDRAISE_KINDS, PAPERS, SPONSOR_STATUS, TRADER_KINDS, TRADER_STATUS, gbp, type Paper, type Tone } from "@/lib/eventIncomeCore";
import { inputStyle } from "../eventUi";

type Sponsor = { id: number; name: string; contact: string | null; email: string | null; benefits: string | null; value: number | null; status: string; invoiceRef: string | null; logoName: string | null; logoStatus: string; logoBy: string | null; logoNote: string | null; notes: string | null; show: { label: string; tone: Tone } };
type Trader = { id: number; name: string; kind: string; kindLabel: string; contact: string | null; email: string | null; pitch: string | null; size: string | null; fee: number | null; percent: number | null; gas: boolean; status: string; notes: string | null; feeLabel: string; papers: Partial<Record<Paper, boolean>>; needed: Paper[]; paperwork: { text: string; tone: Tone } };
type Line = { id: number; kind: string; kindLabel: string; label: string; donor: string | null; winner: string | null; amount: number; paid: boolean };
type Data = {
  canEdit: boolean; charity: boolean;
  totals: { sponsors: number; sponsorsPaid: number; sponsorCount: number; traders: number; traderCount: number; raised: number; toCollect: number; target: number | null; toTarget: number | null };
  sponsors: Sponsor[]; traders: Trader[]; fundraising: Line[]; byKind: { kind: string; label: string; amount: number; count: number }[];
};
const muted = { color: "var(--nl-text-muted)" } as const;
const line = { borderTop: "1px solid var(--nl-border)" } as const;
const link = { background: "none", border: 0, padding: 0, color: "var(--nl-text)", cursor: "pointer", fontWeight: 600, textAlign: "left" } as const;
const chip = (s: { label?: string; text?: string; tone: Tone }) => (s.tone === "plain" ? <Chip>{s.label ?? s.text}</Chip> : <Chip tone={s.tone}>{s.label ?? s.text}</Chip>);
const toDataUrl = (file: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(file); });
const s = (v: unknown) => (v == null ? "" : String(v));

export default function IncomePanel({ eventId }: { eventId: number }) {
  const base = `/api/event-records/${eventId}/income`;
  const [d, setD] = useState<Data | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [modal, setModal] = useState<null | { kind: "sponsor" | "trader" | "fundraise"; id?: number }>(null);
  const [showFund, setShowFund] = useState(false);
  useEffect(() => {
    fetch(base).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setMsg(j.error ?? "Couldn't load income"); }).catch(() => null);
  }, [base]);
  async function call(url: string, method: string, body?: unknown): Promise<boolean> {
    setMsg(null);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "That didn't save"); return false; }
    setD(j);
    return true;
  }
  if (!d) return <Panel title="Income"><p className="text-sm m-0" style={muted}>{msg ?? "Loading…"}</p></Panel>;
  const t = d.totals;
  const close = () => { setModal(null); setMsg(null); };
  const fundOn = d.charity || showFund;
  const editSponsor = modal?.kind === "sponsor" ? d.sponsors.find(x => x.id === modal.id) ?? null : null;
  const editTrader = modal?.kind === "trader" ? d.traders.find(x => x.id === modal.id) ?? null : null;
  const editLine = modal?.kind === "fundraise" ? d.fundraising.find(x => x.id === modal.id) ?? null : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" }}>
        <StatTile label="Sponsors" value={gbp(t.sponsors)} line={`${t.sponsorCount} agreed · ${gbp(t.sponsorsPaid)} paid`} />
        <StatTile label="Traders" value={gbp(t.traders)} line={`${t.traderCount} confirmed, in pitch fees`} />
        {fundOn && <StatTile label="Raised" value={gbp(t.raised)} line={t.target != null ? (t.toTarget ? `${gbp(t.toTarget)} to the ${gbp(t.target)} target` : `target ${gbp(t.target)} reached`) : "no target set"} tone={t.target != null && !t.toTarget ? "good" : undefined} />}
      </div>
      {msg && !modal && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{msg}</p>}

      <Panel title="Sponsors">
        {d.canEdit && <div className="flex justify-end mb-2"><Button icon={Plus} onClick={() => setModal({ kind: "sponsor" })}>Add sponsor</Button></div>}
        {d.sponsors.length === 0 ? <p className="text-sm m-0" style={muted}>No sponsors yet.</p> : (
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <thead><tr className="nl-caps text-left"><th className="py-1 font-normal">Sponsor</th><th className="py-1 font-normal">What they get</th><th className="py-1 pr-3 font-normal text-right">Value</th><th className="py-1 font-normal">Status</th></tr></thead>
            <tbody>{d.sponsors.map(x => (
              <tr key={x.id} style={line}>
                <td className="py-2 pr-2">{d.canEdit ? <button type="button" className="nl-focus" style={link} onClick={() => setModal({ kind: "sponsor", id: x.id })}>{x.name}</button> : <span className="font-semibold">{x.name}</span>}{x.logoName && <a href={`${base}/sponsors/${x.id}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs" style={{ color: "var(--nl-accent)" }}><Paperclip size={12} />Logo</a>}</td>
                <td className="py-2 pr-2">{x.benefits ?? "–"}</td>
                <td className="py-2 pr-3 text-right whitespace-nowrap">{x.value != null ? gbp(x.value) : "–"}</td>
                <td className="py-2">{chip(x.show)}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Panel>

      <Panel title="Traders and concessions">
        <div className="flex justify-between items-center mb-2 gap-2"><span className="text-xs" style={muted}>Pitch List (a PSG app) will run trader applications later; for now they&apos;re kept here.</span>{d.canEdit && <Button icon={Plus} onClick={() => setModal({ kind: "trader" })}>Add trader</Button>}</div>
        {d.traders.length === 0 ? <p className="text-sm m-0" style={muted}>No traders yet.</p> : (
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <thead><tr className="nl-caps text-left"><th className="py-1 font-normal">Trader</th><th className="py-1 font-normal">Pitch</th><th className="py-1 pr-3 font-normal text-right">Fee</th><th className="py-1 font-normal">Paperwork</th><th className="py-1 font-normal">Status</th></tr></thead>
            <tbody>{d.traders.map(x => (
              <tr key={x.id} style={line}>
                <td className="py-2 pr-2">{d.canEdit ? <button type="button" className="nl-focus" style={link} onClick={() => setModal({ kind: "trader", id: x.id })}>{x.name}</button> : <span className="font-semibold">{x.name}</span>}<div className="text-xs" style={muted}>{x.kindLabel}{x.gas ? " · gas" : ""}</div></td>
                <td className="py-2 pr-2">{[x.pitch, x.size].filter(Boolean).join(" · ") || "–"}</td>
                <td className="py-2 pr-3 text-right whitespace-nowrap">{x.feeLabel}</td>
                <td className="py-2 pr-2">{chip(x.paperwork)}</td>
                <td className="py-2">{x.status === "cancelled" ? <Chip>Cancelled</Chip> : x.status === "paid" ? <Chip tone="good">Paid</Chip> : x.status === "confirmed" ? <Chip tone="good">Confirmed</Chip> : <Chip>{TRADER_STATUS[x.status as keyof typeof TRADER_STATUS]}</Chip>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Panel>

      {fundOn ? (
        <Panel title="Fundraising">
          <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
            <div className="flex flex-wrap gap-2 text-xs">{d.byKind.map(k => <span key={k.kind} className="px-2 py-1" style={{ border: "1px solid var(--nl-border)" }}>{`${k.label}: ${gbp(k.amount)}`}</span>)}{t.toCollect > 0 && <span className="px-2 py-1" style={{ border: "1px solid var(--nl-warn)", color: "var(--nl-warn)" }}>{`${gbp(t.toCollect)} still to collect`}</span>}</div>
            {d.canEdit && <div className="flex gap-2"><Button kind="outline" onClick={() => { const v = window.prompt("Fundraising target (£), blank for none:", t.target != null ? String(t.target) : ""); if (v != null) void call(base, "PUT", { fundraiseTarget: v.replace(/[£,\s]/g, "") }); }}>Set target</Button><Button icon={Plus} onClick={() => setModal({ kind: "fundraise" })}>Add</Button></div>}
          </div>
          {d.fundraising.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing raised yet. Add donations, raffle takings and auction lots as they come in.</p> : (
            <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
              <thead><tr className="nl-caps text-left"><th className="py-1 font-normal">What</th><th className="py-1 font-normal">Kind</th><th className="py-1 font-normal">Given by / won by</th><th className="py-1 pr-3 font-normal text-right">Amount</th><th className="py-1 font-normal" /></tr></thead>
              <tbody>{d.fundraising.map(x => (
                <tr key={x.id} style={line}>
                  <td className="py-2 pr-2">{d.canEdit ? <button type="button" className="nl-focus" style={link} onClick={() => setModal({ kind: "fundraise", id: x.id })}>{x.label}</button> : <span className="font-semibold">{x.label}</span>}</td>
                  <td className="py-2 pr-2">{x.kindLabel}</td>
                  <td className="py-2 pr-2">{[x.donor, x.winner ? `won by ${x.winner}` : null].filter(Boolean).join(" · ") || "–"}</td>
                  <td className="py-2 pr-3 text-right whitespace-nowrap">{gbp(x.amount)}</td>
                  <td className="py-2">{x.paid ? <Chip tone="good">In</Chip> : <Chip tone="warn">To collect</Chip>}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Panel>
      ) : d.canEdit && <div><Button kind="outline" onClick={() => setShowFund(true)}>Add fundraising (charity, raffle, auction)</Button></div>}

      {modal?.kind === "sponsor" && <SponsorModal x={editSponsor} base={base} msg={msg} call={call} onClose={close} />}
      {modal?.kind === "trader" && <TraderModal x={editTrader} base={base} msg={msg} call={call} onClose={close} />}
      {modal?.kind === "fundraise" && <FundraiseModal x={editLine} base={base} msg={msg} call={call} onClose={close} />}
    </div>
  );
}

type Call = (url: string, method: string, body?: unknown) => Promise<boolean>;
function Err({ msg }: { msg: string | null }) { return msg ? <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{msg}</p> : null; }
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="flex flex-col text-xs gap-1">{label}{children}</label>; }
function Foot({ onClose, onRemove, what }: { onClose: () => void; onRemove?: () => void; what: string }) {
  return <div className="flex gap-2 justify-end">{onRemove && <Button kind="outline" onClick={() => { if (window.confirm(`Take this ${what} off?`)) onRemove(); }}>Remove</Button>}<Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Save</Button></div>;
}

function SponsorModal({ x, base, msg, call, onClose }: { x: Sponsor | null; base: string; msg: string | null; call: Call; onClose: () => void }) {
  const [f, setF] = useState({ name: s(x?.name), contact: s(x?.contact), email: s(x?.email), benefits: s(x?.benefits), value: s(x?.value), status: x?.status ?? "talking", invoiceRef: s(x?.invoiceRef), notes: s(x?.notes) });
  const url = x ? `${base}/sponsors/${x.id}` : base;
  return (
    <Modal title={x ? x.name : "Add sponsor"} onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={async e => { e.preventDefault(); if (await call(url, x ? "PUT" : "POST", x ? f : { sponsor: f })) onClose(); }}>
        <div className="grid gap-2" style={{ gridTemplateColumns: "2fr 1fr" }}><Field label="Sponsor"><input style={inputStyle} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required /></Field><Field label="Value (£)"><input inputMode="decimal" style={inputStyle} value={f.value} onChange={e => setF({ ...f, value: e.target.value })} /></Field></div>
        <Field label="What they get"><input style={inputStyle} value={f.benefits} onChange={e => setF({ ...f, benefits: e.target.value })} placeholder="Stage naming, logo on screens" /></Field>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr" }}><Field label="Contact"><input style={inputStyle} value={f.contact} onChange={e => setF({ ...f, contact: e.target.value })} /></Field><Field label="Email"><input type="email" style={inputStyle} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field></div>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr" }}><Field label="Status"><select style={inputStyle} value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>{Object.entries(SPONSOR_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field><Field label="Invoice no."><input style={inputStyle} value={f.invoiceRef} onChange={e => setF({ ...f, invoiceRef: e.target.value })} /></Field></div>
        <Field label="Notes"><textarea style={inputStyle} rows={2} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></Field>
        {x && (
          <div className="flex flex-col gap-2 p-2" style={{ border: "1px solid var(--nl-border)" }}>
            <span className="nl-caps">Logo</span>
            {x.logoName ? <a href={`${base}/sponsors/${x.id}`} target="_blank" rel="noreferrer" className="text-sm" style={{ color: "var(--nl-accent)" }}>{x.logoName}</a> : <span className="text-sm" style={muted}>No logo yet.</span>}
            {x.logoStatus === "approved" && <span className="text-xs" style={{ color: "var(--nl-good)" }}>{`Approved${x.logoBy ? ` by ${x.logoBy}` : ""}`}</span>}
            {x.logoStatus === "changes" && <span className="text-xs" style={{ color: "var(--nl-warn)" }}>{`Changes asked: ${x.logoNote ?? ""}`}</span>}
            {x.logoStatus === "to_approve" && <div className="flex gap-2"><Button onClick={() => void call(url, "PUT", { logoDecision: "approved" })}>Approve logo</Button><Button kind="outline" onClick={() => { const n = window.prompt("What needs changing?"); if (n?.trim()) void call(url, "PUT", { logoDecision: "changes", note: n }); }}>Ask for changes</Button></div>}
            <label className="text-xs flex items-center gap-2">{x.logoName ? "New logo" : "Upload logo"}<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={async e => { const fl = e.target.files?.[0]; if (fl) await call(url, "PUT", { logo: { name: fl.name, dataUrl: await toDataUrl(fl) } }); }} /></label>
          </div>
        )}
        <Err msg={msg} />
        <Foot what="sponsor" onClose={onClose} onRemove={x ? async () => { if (await call(url, "DELETE")) onClose(); } : undefined} />
      </form>
    </Modal>
  );
}

function TraderModal({ x, base, msg, call, onClose }: { x: Trader | null; base: string; msg: string | null; call: Call; onClose: () => void }) {
  const [f, setF] = useState({ name: s(x?.name), kind: x?.kind ?? "food", contact: s(x?.contact), email: s(x?.email), pitch: s(x?.pitch), size: s(x?.size), fee: s(x?.fee), percent: s(x?.percent), gas: x?.gas ?? false, status: x?.status ?? "applied", notes: s(x?.notes), paperwork: { ...(x?.papers ?? {}) } as Partial<Record<Paper, boolean>> });
  const need: Paper[] = (() => { const b: Paper[] = f.kind === "food" ? ["hygiene", "pli", "ra"] : f.kind === "bar" ? ["pli", "licence", "ra"] : ["pli"]; return f.gas ? [...b, "gas"] : b; })();
  const url = x ? `${base}/traders/${x.id}` : base;
  return (
    <Modal title={x ? x.name : "Add trader"} onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={async e => { e.preventDefault(); if (await call(url, x ? "PUT" : "POST", x ? f : { trader: f })) onClose(); }}>
        <div className="grid gap-2" style={{ gridTemplateColumns: "2fr 1fr" }}><Field label="Trader"><input style={inputStyle} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required /></Field><Field label="Kind"><select style={inputStyle} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>{Object.entries(TRADER_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field></div>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr 1fr 1fr" }}><Field label="Pitch"><input style={inputStyle} value={f.pitch} onChange={e => setF({ ...f, pitch: e.target.value })} placeholder="F1" /></Field><Field label="Size"><input style={inputStyle} value={f.size} onChange={e => setF({ ...f, size: e.target.value })} placeholder="6 × 3 m" /></Field><Field label="Fee (£)"><input inputMode="decimal" style={inputStyle} value={f.fee} onChange={e => setF({ ...f, fee: e.target.value })} /></Field><Field label="+ % takings"><input inputMode="decimal" style={inputStyle} value={f.percent} onChange={e => setF({ ...f, percent: e.target.value })} /></Field></div>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}><Field label="Contact"><input style={inputStyle} value={f.contact} onChange={e => setF({ ...f, contact: e.target.value })} /></Field><Field label="Email"><input type="email" style={inputStyle} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field><Field label="Status"><select style={inputStyle} value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>{Object.entries(TRADER_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field></div>
        <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={f.gas} onChange={e => setF({ ...f, gas: e.target.checked })} />Cooks with gas</label>
        <fieldset className="flex flex-wrap gap-3 p-2" style={{ border: "1px solid var(--nl-border)" }}><legend className="nl-caps px-1">Paperwork in</legend>{need.map(p => <label key={p} className="text-sm flex items-center gap-1"><input type="checkbox" checked={!!f.paperwork[p]} onChange={e => setF({ ...f, paperwork: { ...f.paperwork, [p]: e.target.checked } })} />{PAPERS[p]}</label>)}</fieldset>
        <Field label="Notes"><textarea style={inputStyle} rows={2} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></Field>
        <Err msg={msg} />
        <Foot what="trader" onClose={onClose} onRemove={x ? async () => { if (await call(url, "DELETE")) onClose(); } : undefined} />
      </form>
    </Modal>
  );
}

function FundraiseModal({ x, base, msg, call, onClose }: { x: Line | null; base: string; msg: string | null; call: Call; onClose: () => void }) {
  const [f, setF] = useState({ kind: x?.kind ?? "donation", label: s(x?.label), donor: s(x?.donor), winner: s(x?.winner), amount: s(x?.amount), paid: x?.paid ?? true });
  const url = x ? `${base}/fundraise/${x.id}` : base;
  return (
    <Modal title={x ? x.label : "Add fundraising"} onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={async e => { e.preventDefault(); if (await call(url, x ? "PUT" : "POST", x ? f : { fundraise: f })) onClose(); }}>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 2fr 1fr" }}><Field label="Kind"><select style={inputStyle} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>{Object.entries(FUNDRAISE_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field><Field label="What"><input style={inputStyle} value={f.label} onChange={e => setF({ ...f, label: e.target.value })} placeholder={f.kind === "auction" ? "Lot 4: signed shirt" : f.kind === "raffle" ? "Raffle tickets" : "Bucket collection"} required /></Field><Field label="Amount (£)"><input inputMode="decimal" style={inputStyle} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} required /></Field></div>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr" }}><Field label={f.kind === "auction" || f.kind === "raffle" ? "Prize given by" : "Given by"}><input style={inputStyle} value={f.donor} onChange={e => setF({ ...f, donor: e.target.value })} /></Field>{(f.kind === "auction" || f.kind === "raffle") && <Field label="Won by"><input style={inputStyle} value={f.winner} onChange={e => setF({ ...f, winner: e.target.value })} /></Field>}</div>
        <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={f.paid} onChange={e => setF({ ...f, paid: e.target.checked })} />The money is in (untick for pledges and winners still to pay)</label>
        <Err msg={msg} />
        <Foot what="line" onClose={onClose} onRemove={x ? async () => { if (await call(url, "DELETE")) onClose(); } : undefined} />
      </form>
    </Modal>
  );
}
