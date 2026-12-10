"use client";

// Import suppliers from a Sage 50 supplier list (10 Dec 2026): choose the CSV, see what it would do,
// then add the new ones. Suppliers already in the register are left as they are.
import { useState } from "react";
import { alertDialog } from "@/components/Dialogs";

type Plan = {
  add: { line: number; name: string; accountRef: string | null; email: string | null; phone: string | null; terms: number | null; nominal: string | null }[];
  already: { line: number; name: string; matches: string; by: "code" | "name" }[];
  repeats: { line: number; name: string }[];
  skipped: { line: number; why: string }[];
  unknownNominal: { line: number; name: string; code: string }[];
  codesLeftOff: boolean;
  columns: string[]; unused: string[];
  added?: number;
};

const COLUMN_LABEL: Record<string, string> = {
  name: "Name", accountRef: "Sage code", contactName: "Contact", phone: "Phone", email: "Email", website: "Website",
  street1: "Address", street2: "Address 2", town: "Town", county: "County", postcode: "Postcode", terms: "Payment terms",
  nominal: "Default nominal", vat: "VAT number",
};

export default function SupplierImport({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [csv, setCsv] = useState<string | null>(null);
  const [file, setFile] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAlready, setShowAlready] = useState(false);

  async function send(text: string, apply: boolean) {
    setBusy(true);
    try {
      const r = await fetch("/api/suppliers/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv: text, apply }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { await alertDialog(d.error ?? "Couldn't read that file"); return; }
      setPlan(d);
      if (apply) onDone();
    } finally { setBusy(false); }
  }

  async function choose(f: File | undefined) {
    if (!f) return;
    if (f.size > 5_000_000) { await alertDialog("That file is too big. Export just the supplier list."); return; }
    const text = await f.text();
    setFile(f.name); setCsv(text); setPlan(null);
    await send(text, false);
  }

  const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
  const muted = { color: "var(--psg-muted)" };
  const done = plan?.added !== undefined;

  return (
    <div className="rounded-xl border p-6 space-y-4" style={card}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-white">Import suppliers from Sage</h2>
          <p className="text-xs mt-1 max-w-2xl" style={muted}>
            In Sage 50, export your supplier list as a CSV file (with the headings row) and choose it here. You&apos;ll see what will be added before anything changes.
            Suppliers already in the register, by Sage code or by name, are left as they are.
          </p>
        </div>
        <button type="button" onClick={onClose} className="text-sm px-2" style={muted} aria-label="Close import">✕</button>
      </div>

      {!done && (
        <label className="inline-flex items-center gap-2 text-sm px-4 py-2 rounded-lg border cursor-pointer hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "white" }}>
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={e => void choose(e.target.files?.[0])} disabled={busy} />
          {busy && !plan ? "Reading…" : file ? `Choose a different file (${file})` : "Choose the CSV file"}
        </label>
      )}

      {plan && (
        <div className="space-y-3 text-sm">
          {done ? (
            <p className="text-white font-semibold" role="status">Added {plan.added} supplier{plan.added === 1 ? "" : "s"} to the register.</p>
          ) : (
            <p className="text-white">
              <strong>{plan.add.length}</strong> new supplier{plan.add.length === 1 ? "" : "s"} to add
              {plan.already.length > 0 && <> · <strong>{plan.already.length}</strong> already in the register</>}
              {plan.repeats.length > 0 && <> · <strong>{plan.repeats.length}</strong> repeated in the file</>}
              {plan.skipped.length > 0 && <> · <strong>{plan.skipped.length}</strong> without a name</>}
            </p>
          )}
          <p className="text-xs" style={muted}>
            Read from the file: {plan.columns.map(c => COLUMN_LABEL[c] ?? c).join(", ")}.
            {plan.unused.length > 0 && <> Not used: {plan.unused.slice(0, 12).join(", ")}{plan.unused.length > 12 ? "…" : ""}.</>}
          </p>
          {plan.codesLeftOff && <p className="text-xs" style={{ color: "#fbbf24" }}>Sage account codes are left off: only people with Finance can set them. Finance can add them later on the Sage export screen.</p>}
          {plan.unknownNominal.length > 0 && <p className="text-xs" style={{ color: "#fbbf24" }}>Default nominal left off for {plan.unknownNominal.length} supplier{plan.unknownNominal.length === 1 ? "" : "s"}, as {Array.from(new Set(plan.unknownNominal.map(u => u.code))).slice(0, 6).join(", ")} {plan.unknownNominal.length === 1 ? "isn't" : "aren't"} on the Hub&apos;s nominal list.</p>}

          {!done && plan.add.length > 0 && (
            <div className="overflow-x-auto rounded border max-h-80 overflow-y-auto" style={{ borderColor: "var(--psg-card-border)" }}>
              <table className="w-full text-xs">
                <thead className="sticky top-0" style={{ backgroundColor: "var(--psg-card-bg)" }}>
                  <tr style={muted}>{["Name", "Sage code", "Email", "Phone", "Terms", "Nominal"].map(h => <th key={h} className="text-left font-medium px-3 py-2">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {plan.add.map(r => (
                    <tr key={r.line} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                      <td className="px-3 py-1.5 text-white">{r.name}</td>
                      <td className="px-3 py-1.5" style={muted}>{r.accountRef ?? ""}</td>
                      <td className="px-3 py-1.5" style={muted}>{r.email ?? ""}</td>
                      <td className="px-3 py-1.5" style={muted}>{r.phone ?? ""}</td>
                      <td className="px-3 py-1.5" style={muted}>{r.terms != null ? `${r.terms} days` : ""}</td>
                      <td className="px-3 py-1.5" style={muted}>{r.nominal ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {plan.already.length > 0 && (
            <div>
              <button type="button" className="text-xs underline" style={muted} onClick={() => setShowAlready(v => !v)}>
                {showAlready ? "Hide" : "Show"} the {plan.already.length} already in the register
              </button>
              {showAlready && (
                <ul className="mt-2 text-xs space-y-0.5 max-h-48 overflow-y-auto" style={muted}>
                  {plan.already.map(a => <li key={a.line}>{a.name}{a.matches !== a.name ? ` (matches ${a.matches}` : " ("}{a.by === "code" ? " by Sage code)" : a.matches !== a.name ? ")" : "same name)"}</li>)}
                </ul>
              )}
            </div>
          )}

          <div className="flex gap-2 pt-1">
            {!done && plan.add.length > 0 && csv && (
              <button type="button" disabled={busy} onClick={() => void send(csv, true)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>
                {busy ? "Adding…" : `Add ${plan.add.length} supplier${plan.add.length === 1 ? "" : "s"}`}
              </button>
            )}
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>{done ? "Done" : "Cancel"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
