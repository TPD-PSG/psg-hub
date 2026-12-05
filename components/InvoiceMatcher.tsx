"use client";

// Invoice matching (Dec 2026): drop a supplier invoice, Claude reads it and suggests the budget line
// and spend item it pays for; check the details, pick, and file it. Used on a show's Budget tab
// (that show only) and in Finance → Match invoices (every live show you can see).
import { useEffect, useMemo, useRef, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import { FileDrop } from "@/components/FileDrop";
import { fmtMoney } from "@/lib/format";
import { invoiceNet, overFlags, type Duplicate, type InvoiceFacts, type LineOption, type Suggestion } from "@/lib/invoiceMatchCore";

type ReadResult = { facts: InvoiceFacts; suggestions: Suggestion[]; duplicate: Duplicate | null; lines: LineOption[]; readError?: string };
type Saved = { label: string; flags: string[]; productionId: number; gross: number };
type Fields = { supplier: string; invoiceNumber: string; poNumber: string; issueDate: string; dueDate: string; net: string; vat: string; gross: string; description: string; issued: boolean };

const inp = "w-full rounded px-2.5 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const CONF = { high: { label: "Strong match", color: "rgb(74,222,128)" }, medium: { label: "Likely", color: "rgb(250,204,21)" }, low: { label: "A guess", color: "rgb(148,163,184)" } };

const toFields = (f: InvoiceFacts): Fields => ({
  supplier: f.supplier ?? "", invoiceNumber: f.invoiceNumber ?? "", poNumber: f.poNumber ?? "",
  issueDate: f.issueDate ?? "", dueDate: f.dueDate ?? "",
  net: f.net != null ? String(f.net) : "", vat: f.vat != null ? String(f.vat) : "", gross: f.gross != null ? String(f.gross) : "",
  description: f.summary ?? "", issued: false,
});
const n = (s: string) => (s.trim() && Number.isFinite(Number(s)) ? Number(s) : null);

// initialFile (emailed invoices, 5 Dec 2026): start reading this file straight away, with no drop zone
export default function InvoiceMatcher({ productionId, onFiled, initialFile }: {
  productionId?: number; onFiled?: (filed: { expenseId: number; productionId: number }) => void; initialFile?: File;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<"" | "reading" | "filing">("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReadResult | null>(null);
  const [fields, setFields] = useState<Fields | null>(null);
  // The choice: a suggestion's index, or "other" with a line and item picked by hand
  const [choice, setChoice] = useState<number | "other">(0);
  const [otherLine, setOtherLine] = useState<number | null>(null);
  const [otherItem, setOtherItem] = useState<number | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);

  const started = useRef(false);
  useEffect(() => {
    if (!initialFile || started.current) return;
    started.current = true;
    void read(initialFile); // once, for the file handed in
  });
  function reset() { setFile(null); setResult(null); setFields(null); setError(""); setSaved(null); setChoice(0); setOtherLine(null); setOtherItem(null); }

  async function read(f: File) {
    reset();
    if (f.type !== "application/pdf" && !f.type.startsWith("image/")) { setError("Upload the invoice as a PDF or a photo"); return; }
    setFile(f); setBusy("reading");
    const fd = new FormData(); fd.append("file", f);
    if (productionId) fd.append("productionId", String(productionId));
    try {
      const res = await fetch("/api/invoice-match/read", { method: "POST", body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setError(j.error ?? "Couldn't read this invoice"); setFile(null); return; }
      setResult(j); setFields(toFields(j.facts));
      setChoice(j.suggestions.length ? 0 : "other");
    } catch { setError("Couldn't reach the Hub. Check your connection and try again."); setFile(null); }
    finally { setBusy(""); }
  }

  const lineById = useMemo(() => new Map((result?.lines ?? []).map(l => [l.lineId, l])), [result]);
  const target = useMemo((): { lineId: number; expenseId: number | null } | null => {
    if (!result) return null;
    if (choice !== "other") { const s = result.suggestions[choice]; return s ? { lineId: s.lineId, expenseId: s.expenseId } : null; }
    return otherLine ? { lineId: otherLine, expenseId: otherItem } : null;
  }, [result, choice, otherLine, otherItem]);

  const net = fields ? invoiceNet({ net: n(fields.net), vat: n(fields.vat), gross: n(fields.gross) }) : 0;
  const targetLine = target ? lineById.get(target.lineId) ?? null : null;
  const targetItem = targetLine && target?.expenseId ? targetLine.items.find(x => x.expenseId === target.expenseId) ?? null : null;
  const flags = targetLine ? overFlags(targetLine, targetItem, net) : [];
  const set = (patch: Partial<Fields>) => setFields(f => (f ? { ...f, ...patch } : f));

  async function fileIt(confirmDuplicate = false) {
    if (!file || !fields || !target || !result) return;
    if (!fields.gross.trim() && !fields.net.trim()) { setError("Fill in the invoice total"); return; }
    if (!target.expenseId && !fields.description.trim()) { setError("Say what the new spend item is for"); return; }
    setBusy("filing"); setError("");
    const fd = new FormData();
    fd.append("file", file);
    fd.append("lineId", String(target.lineId));
    if (target.expenseId) fd.append("expenseId", String(target.expenseId));
    for (const k of ["supplier", "invoiceNumber", "poNumber", "issueDate", "dueDate", "net", "vat", "gross", "description"] as const) fd.append(k, fields[k]);
    fd.append("issuedForPayment", String(fields.issued));
    const top = result.suggestions[0];
    if (top) { fd.append("topLineId", String(top.lineId)); if (top.expenseId) fd.append("topExpenseId", String(top.expenseId)); }
    fd.append("rank", String(result.suggestions.findIndex(s => s.lineId === target.lineId && s.expenseId === target.expenseId)));
    if (confirmDuplicate) fd.append("confirmDuplicate", "true");
    try {
      const res = await fetch("/api/invoice-match/attach", { method: "POST", body: fd });
      const j = await res.json().catch(() => ({}));
      if (res.status === 409 && j.duplicate) {
        setBusy("");
        if (await confirmDialog(j.error, { confirmLabel: "File it again" })) return fileIt(true);
        return;
      }
      if (!res.ok) { setError(j.error ?? "Couldn't file the invoice"); return; }
      const l = lineById.get(target.lineId)!;
      setSaved({
        label: `${productionId ? "" : `${l.productionName} › `}${l.department}: ${l.description} › ${j.expense.description}`,
        flags: j.flags ?? [], productionId: j.productionId, gross: j.expense.spent,
      });
      onFiled?.({ expenseId: j.expense.id, productionId: j.productionId });
    } catch { setError("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(""); }
  }

  if (saved) {
    return (
      <div className="space-y-3">
        <div className="rounded-lg p-3 text-sm" style={{ backgroundColor: "rgba(74,222,128,0.08)", border: "1px solid rgba(74,222,128,0.3)" }}>
          <p className="text-white font-medium">Filed on {saved.label}</p>
          <p className="text-xs mt-0.5" style={muted}>Its gross cost is now {fmtMoney(saved.gross)}.</p>
        </div>
        <FlagList flags={saved.flags} />
        <div className="flex gap-3 flex-wrap">
          {!initialFile && <button onClick={reset} className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90" style={{ backgroundColor: "var(--psg-blue)" }}>Match another invoice</button>}
          {!productionId && <a href={`/productions/${saved.productionId}?section=budget`} className="px-4 py-2 rounded text-sm border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", ...muted }}>Open the show&apos;s budget</a>}
        </div>
      </div>
    );
  }

  if ((!result || !fields) && initialFile) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-white">{busy === "reading" ? <>Reading {initialFile.name} against the show budgets… <span style={muted}>this takes about 15 seconds</span></> : error ? null : "Getting ready…"}</p>
        {error && <><p role="alert" className="text-sm text-red-400">{error}</p>
          <button type="button" onClick={() => read(initialFile)} className="text-xs px-3 py-1.5 rounded border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", ...muted }}>Try again</button></>}
      </div>
    );
  }
  if (!result || !fields) {
    return (
      <div className="space-y-3">
        <FileDrop onFiles={fs => fs[0] && read(fs[0])} disabled={!!busy} label="Drop the invoice to read it"
          className="rounded-lg border-2 border-dashed py-8 px-4 text-center" style={{ borderColor: "var(--psg-card-border)" }}>
          {busy === "reading" ? (
            <p className="text-sm text-white">Reading {file?.name}… <span style={muted}>this takes about 15 seconds</span></p>
          ) : (
            <>
              <p className="text-sm text-white">Drop a supplier invoice here (PDF or photo)</p>
              <p className="text-xs mt-1" style={muted}>The Hub reads it and suggests the {productionId ? "" : "show, "}budget line and spend item it pays for. Nothing is saved until you file it.</p>
              <label className="inline-block mt-3 cursor-pointer text-xs px-3 py-1.5 rounded border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", ...muted }}>
                Choose a file
                <input type="file" className="sr-only" accept="application/pdf,image/*" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) read(f); }} />
              </label>
            </>
          )}
        </FileDrop>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      </div>
    );
  }

  const shows = [...new Set(result.lines.map(l => l.productionName))];
  const pickLine = lineById.get(otherLine ?? -1);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="truncate" style={muted}>📄 {file?.name}</span>
        <button onClick={reset} className="shrink-0 underline" style={muted}>Use a different file</button>
      </div>
      {result.readError && <p className="text-sm rounded p-2" style={{ color: "rgb(250,204,21)", backgroundColor: "rgba(250,204,21,0.08)" }}>{result.readError}</p>}
      {result.duplicate && (
        <p role="alert" className="text-sm rounded p-2" style={{ color: "rgb(251,146,60)", backgroundColor: "rgba(251,146,60,0.1)", border: "1px solid rgba(251,146,60,0.3)" }}>
          ⚠ Invoice {result.duplicate.invoiceNumber} is already filed on {productionId ? "" : `${result.duplicate.productionName} › `}{result.duplicate.lineLabel} › {result.duplicate.expenseLabel}. Check it isn&apos;t being paid twice.
        </p>
      )}

      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold uppercase tracking-wider mb-1" style={muted}>The invoice: check what was read</legend>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Supplier"><input className={inp} style={inpStyle} value={fields.supplier} onChange={e => set({ supplier: e.target.value })} /></Field>
          <Field label="Invoice no."><input className={inp} style={inpStyle} value={fields.invoiceNumber} onChange={e => set({ invoiceNumber: e.target.value })} /></Field>
          <Field label="Our PO no."><input className={inp} style={inpStyle} value={fields.poNumber} onChange={e => set({ poNumber: e.target.value })} /></Field>
          <Field label="Payment due"><input type="date" className={inp} style={inpStyle} value={fields.dueDate} onChange={e => set({ dueDate: e.target.value })} /></Field>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Net (£)"><input type="number" step="0.01" className={inp} style={inpStyle} value={fields.net} onChange={e => set({ net: e.target.value })} /></Field>
          <Field label="VAT (£)"><input type="number" step="0.01" className={inp} style={inpStyle} value={fields.vat} onChange={e => set({ vat: e.target.value })} /></Field>
          <Field label="Gross (£)"><input type="number" step="0.01" className={inp} style={inpStyle} value={fields.gross} onChange={e => set({ gross: e.target.value })} /></Field>
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold uppercase tracking-wider mb-1" style={muted}>Where it goes</legend>
        {result.suggestions.length === 0 && !result.readError && <p className="text-xs" style={muted}>No budget line looked right. Pick one below.</p>}
        {result.suggestions.map((s, i) => (
          <label key={`${s.lineId}-${s.expenseId}`} className="flex gap-2.5 rounded-lg p-2.5 cursor-pointer border"
            style={{ borderColor: choice === i ? "var(--psg-blue)" : "var(--psg-card-border)", backgroundColor: choice === i ? "rgba(59,130,246,0.08)" : "transparent" }}>
            <input type="radio" name="invoice-target" className="mt-1" checked={choice === i} onChange={() => setChoice(i)} />
            <span className="min-w-0 space-y-0.5">
              <span className="block text-sm text-white">
                {!productionId && <span style={muted}>{s.productionName} › </span>}{s.lineLabel} › {s.expenseLabel ?? <em>a new spend item</em>}
              </span>
              <span className="block text-xs"><span style={{ color: CONF[s.confidence].color }}>{CONF[s.confidence].label}</span>{s.reasons.length > 0 && <span style={muted}> · {s.reasons.join(" · ")}</span>}</span>
            </span>
          </label>
        ))}
        <label className="flex gap-2.5 rounded-lg p-2.5 cursor-pointer border"
          style={{ borderColor: choice === "other" ? "var(--psg-blue)" : "var(--psg-card-border)", backgroundColor: choice === "other" ? "rgba(59,130,246,0.08)" : "transparent" }}>
          <input type="radio" name="invoice-target" className="mt-1" checked={choice === "other"} onChange={() => setChoice("other")} />
          <span className="text-sm text-white">{result.suggestions.length ? "Somewhere else" : "Pick the line"}</span>
        </label>
        {choice === "other" && (
          <div className="grid gap-2 pl-7">
            <select aria-label="Budget line" className={inp} style={inpStyle} value={otherLine ?? ""} onChange={e => { setOtherLine(e.target.value ? Number(e.target.value) : null); setOtherItem(null); }}>
              <option value="">Choose a budget line…</option>
              {shows.map(show => (
                <optgroup key={show} label={show}>
                  {result.lines.filter(l => l.productionName === show).map(l => <option key={l.lineId} value={l.lineId}>{l.department}: {l.description}</option>)}
                </optgroup>
              ))}
            </select>
            {pickLine && (
              <select aria-label="Spend item" className={inp} style={inpStyle} value={otherItem ?? ""} onChange={e => setOtherItem(e.target.value ? Number(e.target.value) : null)}>
                <option value="">A new spend item</option>
                {pickLine.items.map(x => <option key={x.expenseId} value={x.expenseId}>{x.description}{x.supplier ? ` (${x.supplier})` : ""}</option>)}
              </select>
            )}
          </div>
        )}
        {target && !target.expenseId && (
          <Field label="New spend item: what it's for"><input className={inp} style={inpStyle} value={fields.description} onChange={e => set({ description: e.target.value })} placeholder="e.g. Moving light hire, tech week" /></Field>
        )}
      </fieldset>

      <FlagList flags={flags} />

      <label className="flex items-center gap-2 text-xs text-white cursor-pointer">
        <input type="checkbox" checked={fields.issued} onChange={e => set({ issued: e.target.checked })} /> Issued for payment
      </label>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <button onClick={() => fileIt()} disabled={!target || !!busy} className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90 disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>
        {busy === "filing" ? "Filing…" : "File the invoice"}
      </button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="block text-xs mb-0.5" style={muted}>{label}</span>{children}</label>;
}

function FlagList({ flags }: { flags: string[] }) {
  if (!flags.length) return null;
  return (
    <ul className="space-y-1">
      {flags.map(f => <li key={f} className="text-sm rounded px-2 py-1.5" style={{ color: "rgb(248,113,113)", backgroundColor: "rgba(248,113,113,0.08)" }}>▲ {f}</li>)}
    </ul>
  );
}
