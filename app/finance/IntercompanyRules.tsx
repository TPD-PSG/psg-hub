"use client";
// Inter-company rules (stage 1, 11 Dec 2026): what PSG and TWS charge each other each month. Set once;
// the Hub drafts each month from these. A change applies from the next draft; approved months never change.
// Apps development stage 7 (15 Dec 2026): rules between PSG and Ticketnest Ltd too, and build weeks from the dev schedule.
import { useCallback, useEffect, useState } from "react";
import { fmtDateTime, fmtMoney } from "@/lib/format";
import { confirmDialog } from "@/components/Dialogs";
import { Modal } from "@/components/Modal";
import { CO_NAME, CO_SHORT as S, GROUPS, KIND_INFO, RULE_KINDS, monthlyAmount, other, ruleTerms, type Co, type Partner, type RuleKind } from "@/lib/intercompanyCore";

type Rule = { id: number; kind: RuleKind; name: string; detail: string | null; from: Co; partner: Partner; appKey: string | null; amount: number | null; percent: number | null; supplierId: number | null; matchText: string | null; brandId: number | null; vatRate: number; salesNominal: string | null; purchaseNominal: string | null };
type Settings = { psgEntityId: number | null; twsEntityId: number | null; tknEntityId: number | null; psgApprovers: number[]; twsApprovers: number[]; tknApprovers: number[]; financeUserId: number | null; payByDays: number; noCompanyIsPsg: boolean };
type Page = {
  settings: Settings; rules: Rule[]; changes: { id: number; at: string; by: string | null; rule: string | null; text: string }[];
  entities: { id: number; name: string; shortName: string | null }[]; users: { id: number; name: string; admin: boolean }[];
  suppliers: { id: number; name: string }[]; brands: { id: number; name: string }[]; apps: { key: string; name: string; company: string | null }[]; canEdit: boolean; canAdmin: boolean;
};

const inp = "w-full rounded px-2.5 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const btn = "px-3 py-1.5 rounded text-sm font-medium border disabled:opacity-50";
const primary = { backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" };
const errOf = async (r: Response) => (await r.json().catch(() => ({}))).error ?? "That didn't work";

export default function IntercompanyRules() {
  const [page, setPage] = useState<Page | null>(null);
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState<{ rule?: Rule; kind: RuleKind } | null>(null);
  const load = useCallback(() => {
    fetch("/api/finance/intercompany/rules").then(async r => { if (!r.ok) setErr(await errOf(r)); else setPage(await r.json()); }).catch(() => setErr("Couldn't load the rules"));
  }, []);
  useEffect(() => { load(); }, [load]);
  if (err && !page) return <p role="alert" className="text-sm text-red-400">{err}</p>;
  if (!page) return <p className="text-sm" style={muted}>Loading…</p>;

  const supplier = (id: number | null) => page.suppliers.find(s => s.id === id)?.name;
  const brand = (id: number | null) => page.brands.find(b => b.id === id)?.name;
  const source = (r: Rule) => {
    if (r.kind === "ads") return `Marketing · ${brand(r.brandId) ?? "brand gone"}`;
    if (r.kind === "bill" || r.kind === "mkt_tool") return [supplier(r.supplierId), r.matchText && `“${r.matchText}”`].filter(Boolean).join(" or ");
    if (r.kind === "dev") return [`Apps dev schedule · ${page.apps.find(a => a.key === r.appKey)?.name ?? r.appKey}`, r.detail].filter(Boolean).join(" · ");
    return r.detail ?? "";
  };
  const remove = async (r: Rule) => {
    if (!(await confirmDialog(`Remove "${r.name}"? It stops being charged from the next draft. Months already drafted keep it.`, { confirmLabel: "Remove", danger: true }))) return;
    const res = await fetch(`/api/finance/intercompany/rules/${r.id}`, { method: "DELETE" });
    if (!res.ok) setErr(await errOf(res)); else load();
  };

  return (
    <div className="space-y-4">
      <p className="text-sm max-w-3xl" style={muted}>Set once: the Hub drafts each month&apos;s charges between PSG and TWS, and between PSG and Ticketnest Ltd, from these. Each pair has its own months. A change applies from the next draft; approved months never change.</p>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] items-start">
        <div className="space-y-4">
          {GROUPS.map(g => {
            const rows = page.rules.filter(r => KIND_INFO[r.kind].group === g.key);
            const kinds = RULE_KINDS.filter(k => KIND_INFO[k].group === g.key);
            return (
              <section key={g.key} className="rounded-lg border p-4" style={card} aria-labelledby={`ic-${g.key}`}>
                <h3 id={`ic-${g.key}`} className="font-semibold text-white">{g.title}</h3>
                <p className="text-xs mt-1 mb-3" style={muted}>{g.blurb}</p>
                {rows.length === 0 && <p className="text-sm" style={muted}>None yet.</p>}
                {rows.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-xs uppercase tracking-wider" style={muted}>
                        <th className="py-1.5 pr-3">Charge</th><th className="py-1.5 pr-3">Charged</th><th className="py-1.5 pr-3">Rule</th><th className="py-1.5 pr-3 text-right">A month</th><th className="py-1.5" />
                      </tr></thead>
                      <tbody>
                        {rows.map(r => {
                          const m = monthlyAmount(r);
                          return (
                            <tr key={r.id} className="border-t align-top" style={{ borderColor: "var(--psg-card-border)" }}>
                              <td className="py-2 pr-3"><span className="text-white font-medium">{r.name}</span>{source(r) && <span className="block text-xs" style={muted}>{source(r)}</span>}</td>
                              <td className="py-2 pr-3 whitespace-nowrap text-white">{S[r.from]} → {S[other(r.from, r.partner)]}</td>
                              <td className="py-2 pr-3" style={muted}>{ruleTerms(r)}<span className="block text-xs">VAT {r.vatRate}%{(r.salesNominal || r.purchaseNominal) && <> · Sage {r.salesNominal ?? "—"} / {r.purchaseNominal ?? "—"}</>}</span></td>
                              <td className="py-2 pr-3 text-right text-white whitespace-nowrap">{m == null ? (r.kind === "dev" ? (r.amount == null ? "no rate yet" : "by weeks") : "varies") : fmtMoney(m)}</td>
                              <td className="py-2 text-right whitespace-nowrap">
                                {page.canEdit && <>
                                  <button type="button" className="text-sm font-medium hover:underline text-white" onClick={() => setEditing({ rule: r, kind: r.kind })} aria-label={`Edit ${r.name}`}>Edit</button>
                                  <button type="button" className="block ml-auto text-xs underline mt-1" style={muted} onClick={() => remove(r)} aria-label={`Remove ${r.name}`}>Remove</button>
                                </>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                {page.canEdit && (
                  <div className="flex flex-wrap gap-3 mt-3">
                    {kinds.map(k => <button key={k} type="button" className="text-sm font-medium hover:underline" style={{ color: "var(--psg-blue-light, #8fb4ff)" }} onClick={() => setEditing({ kind: k })}>+ {KIND_INFO[k].label}</button>)}
                  </div>
                )}
              </section>
            );
          })}
        </div>
        <div className="space-y-4">
          <SettingsCard page={page} onSaved={load} />
          <section className="rounded-lg border p-4" style={card} aria-labelledby="ic-changes">
            <h3 id="ic-changes" className="font-semibold text-white mb-2">Changes</h3>
            {page.changes.length === 0 && <p className="text-sm" style={muted}>No changes yet.</p>}
            <ul className="space-y-2 text-sm max-h-96 overflow-y-auto">
              {page.changes.map(c => (
                <li key={c.id} className="border-t pt-2" style={{ borderColor: "var(--psg-card-border)" }}>
                  <span className="text-white">{c.rule ? `${c.rule}: ` : ""}{c.text}</span>
                  <span className="block text-xs" style={muted}>{fmtDateTime(c.at)}{c.by ? ` · ${c.by}` : ""}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      {editing && <RuleForm page={page} rule={editing.rule} kind={editing.kind} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

function RuleForm({ page, rule, kind, onClose, onSaved }: { page: Page; rule?: Rule; kind: RuleKind; onClose: () => void; onSaved: () => void }) {
  const info = KIND_INFO[kind];
  const defaults: Partial<Record<RuleKind, string>> = { mgmt: "Directors' management time", storage: "Storage", ads: "TWS ads", mkt_team: "Marketing person", mkt_tool: "Marketing tools", dev: "Ticketnest build time" };
  // build weeks start as Ticketnest's, charged by PSG to Ticketnest Ltd (the app Toby named in the build plan)
  const firstApp = kind === "dev" ? (page.apps.find(a => a.key === "ticketnest")?.key ?? page.apps[0]?.key ?? "") : "";
  const [f, setF] = useState({
    name: rule?.name ?? defaults[kind] ?? "", detail: rule?.detail ?? "", from: rule?.from ?? "PSG" as Co,
    partner: rule?.partner ?? (kind === "dev" ? "TKN" : "TWS") as Partner, appKey: rule?.appKey ?? firstApp,
    amount: rule?.amount?.toString() ?? "", percent: rule?.percent?.toString() ?? (kind === "mkt_team" || kind === "mkt_tool" ? "30" : ""),
    supplierId: rule?.supplierId?.toString() ?? "", matchText: rule?.matchText ?? "", brandId: rule?.brandId?.toString() ?? "",
    vatRate: String(rule?.vatRate ?? 20), salesNominal: rule?.salesNominal ?? "", purchaseNominal: rule?.purchaseNominal ?? "",
  });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr("");
    const body = { ...f, from: f.from === "PSG" ? "PSG" : f.partner, appKey: info.app ? f.appKey : null, kind, supplierId: f.supplierId ? Number(f.supplierId) : null, brandId: f.brandId ? Number(f.brandId) : null, vatRate: Number(f.vatRate) };
    const r = await fetch(rule ? `/api/finance/intercompany/rules/${rule.id}` : "/api/finance/intercompany/rules", { method: rule ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    if (!r.ok) setErr(await errOf(r)); else onSaved();
  };
  const fromLabel = kind === "staff" || kind === "mkt_team" ? "Employed by (charges the other)" : "Charged by";
  return (
    <Modal title={`${rule ? "Edit" : "Add"}: ${info.label}`} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <Field label={kind === "staff" ? "Person or role" : "Name"}><input className={inp} style={inpStyle} value={f.name} onChange={set("name")} required maxLength={120} /></Field>
        <Field label="Between PSG and">
          <select className={inp} style={inpStyle} value={f.partner} onChange={e => { const p = e.target.value as Partner; setF(x => ({ ...x, partner: p, from: x.from === "PSG" ? "PSG" : p })); }} disabled={!!rule}>
            <option value="TWS">{CO_NAME.TWS}</option><option value="TKN">{CO_NAME.TKN}</option>
          </select>
        </Field>
        <Field label={fromLabel}>
          <select className={inp} style={inpStyle} value={f.from} onChange={set("from")}>
            <option value="PSG">PSG charges {S[f.partner]}</option><option value={f.partner}>{S[f.partner]} charges PSG</option>
          </select>
        </Field>
        {info.app && (
          <Field label="App (its planned weeks on the Apps dev schedule)">
            <select className={inp} style={inpStyle} value={f.appKey} onChange={set("appKey")} required>
              <option value="">—</option>
              {page.apps.map(a => <option key={a.key} value={a.key}>{a.name}{a.company ? ` · ${a.company}` : ""}</option>)}
            </select>
          </Field>
        )}
        {info.amount && <Field label={`${info.amount} (£)${kind === "dev" ? ", optional: nothing is charged until it's filled in" : ""}`}><input className={inp} style={inpStyle} inputMode="decimal" value={f.amount} onChange={set("amount")} required={kind !== "dev"} /></Field>}
        {info.percent && <Field label={`Share charged to ${S[other(f.from, f.partner)]} (%)`}><input className={inp} style={inpStyle} inputMode="decimal" value={f.percent} onChange={set("percent")} required /></Field>}
        {info.match && <>
          <Field label="Supplier (bills filed in the Hub)">
            <select className={inp} style={inpStyle} value={f.supplierId} onChange={set("supplierId")}>
              <option value="">—</option>
              {page.suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="…or the name the bills come under (matches the start of the supplier name, in the Hub or a Sage upload)"><input className={inp} style={inpStyle} value={f.matchText} onChange={set("matchText")} maxLength={120} /></Field>
        </>}
        {info.brand && (
          <Field label="Marketing brand">
            <select className={inp} style={inpStyle} value={f.brandId} onChange={set("brandId")} required>
              <option value="">—</option>
              {page.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
        )}
        <Field label="Details (optional, e.g. the unit or what it covers)"><input className={inp} style={inpStyle} value={f.detail} onChange={set("detail")} maxLength={200} /></Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="VAT">
            <select className={inp} style={inpStyle} value={f.vatRate} onChange={set("vatRate")}><option value="20">20%</option><option value="5">5%</option><option value="0">0%</option></select>
          </Field>
          <Field label={`Sales code (${S[f.from]} Sage)`}><input className={inp} style={inpStyle} inputMode="numeric" value={f.salesNominal} onChange={set("salesNominal")} placeholder="e.g. 4900" /></Field>
          <Field label={`Purchase code (${S[other(f.from, f.partner)]} Sage)`}><input className={inp} style={inpStyle} inputMode="numeric" value={f.purchaseNominal} onChange={set("purchaseNominal")} placeholder="e.g. 7100" /></Field>
        </div>
        {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btn} style={{ borderColor: "var(--psg-card-border)", color: "#fff" }} onClick={onClose}>Cancel</button>
          <button type="submit" className={btn} style={primary} disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block text-xs" style={muted}><span className="block mb-1">{label}</span>{children}</label>;
}

function SettingsCard({ page, onSaved }: { page: Page; onSaved: () => void }) {
  const [s, setS] = useState(page.settings);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const can = page.canAdmin;
  const ent = (id: number | null) => page.entities.find(e => e.id === id)?.name ?? "not set";
  const uname = (id: number) => page.users.find(u => u.id === id)?.name ?? `#${id}`;
  const toggle = (k: "psgApprovers" | "twsApprovers" | "tknApprovers", id: number) => setS(x => ({ ...x, [k]: x[k].includes(id) ? x[k].filter(i => i !== id) : [...x[k], id] }));
  const save = async () => {
    setBusy(true); setErr(""); setSaved(false);
    const r = await fetch("/api/finance/intercompany/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s) });
    setBusy(false);
    if (!r.ok) setErr(await errOf(r)); else { setSaved(true); onSaved(); }
  };
  const row = "flex justify-between gap-3 border-t py-2 text-sm";
  const bd = { borderColor: "var(--psg-card-border)" };
  if (!can) {
    return (
      <section className="rounded-lg border p-4" style={card} aria-labelledby="ic-run">
        <h3 id="ic-run" className="font-semibold text-white mb-2">How it runs</h3>
        <div className={row} style={bd}><span style={muted}>PSG</span><strong className="text-right text-white">{ent(page.settings.psgEntityId)}</strong></div>
        <div className={row} style={bd}><span style={muted}>TWS</span><strong className="text-right text-white">{ent(page.settings.twsEntityId)}</strong></div>
        <div className={row} style={bd}><span style={muted}>Ticketnest Ltd</span><strong className="text-right text-white">{ent(page.settings.tknEntityId)}</strong></div>
        <div className={row} style={bd}><span style={muted}>Draft</span><strong className="text-right text-white">1st of the month</strong></div>
        <div className={row} style={bd}><span style={muted}>PSG approvers</span><strong className="text-right text-white">{page.settings.psgApprovers.map(uname).join(", ") || "not set"}</strong></div>
        <div className={row} style={bd}><span style={muted}>TWS approvers</span><strong className="text-right text-white">{page.settings.twsApprovers.map(uname).join(", ") || "not set"}</strong></div>
        <div className={row} style={bd}><span style={muted}>Ticketnest Ltd approvers</span><strong className="text-right text-white">{page.settings.tknApprovers.map(uname).join(", ") || "not set"}</strong></div>
        <div className={row} style={bd}><span style={muted}>Finance task to</span><strong className="text-right text-white">{page.settings.financeUserId ? uname(page.settings.financeUserId) : "not set"}</strong></div>
        <div className={row} style={bd}><span style={muted}>Pay by</span><strong className="text-right text-white">{page.settings.payByDays} days after both approve</strong></div>
        <p className="text-xs mt-2" style={muted}>Only an admin can change these.</p>
      </section>
    );
  }
  return (
    <section className="rounded-lg border p-4 space-y-3" style={card} aria-labelledby="ic-run">
      <h3 id="ic-run" className="font-semibold text-white">How it runs</h3>
      <div className="grid grid-cols-3 gap-2">
        <Field label="PSG is">
          <select className={inp} style={inpStyle} value={s.psgEntityId ?? ""} onChange={e => setS(x => ({ ...x, psgEntityId: e.target.value ? Number(e.target.value) : null }))}>
            <option value="">—</option>{page.entities.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </Field>
        <Field label="TWS is">
          <select className={inp} style={inpStyle} value={s.twsEntityId ?? ""} onChange={e => setS(x => ({ ...x, twsEntityId: e.target.value ? Number(e.target.value) : null }))}>
            <option value="">—</option>{page.entities.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </Field>
        <Field label="Ticketnest Ltd is">
          <select className={inp} style={inpStyle} value={s.tknEntityId ?? ""} onChange={e => setS(x => ({ ...x, tknEntityId: e.target.value ? Number(e.target.value) : null }))}>
            <option value="">— (not in the Hub yet)</option>{page.entities.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </Field>
      </div>
      {(["psgApprovers", "twsApprovers", "tknApprovers"] as const).map(k => {
        const who = k === "psgApprovers" ? "PSG" : k === "twsApprovers" ? "TWS" : "Ticketnest Ltd";
        return (
        <fieldset key={k}>
          <legend className="text-xs mb-1" style={muted}>{who} approvers (any one approves for {who})</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1 max-h-32 overflow-y-auto">
            {page.users.map(u => (
              <label key={u.id} className="text-sm text-white flex items-center gap-1.5">
                <input type="checkbox" checked={s[k].includes(u.id)} onChange={() => toggle(k, u.id)} />{u.name}
              </label>
            ))}
          </div>
        </fieldset>
        );
      })}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Finance task goes to">
          <select className={inp} style={inpStyle} value={s.financeUserId ?? ""} onChange={e => setS(x => ({ ...x, financeUserId: e.target.value ? Number(e.target.value) : null }))}>
            <option value="">—</option>{page.users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </Field>
        <Field label="Pay by (days after both approve)"><input className={inp} style={inpStyle} inputMode="numeric" value={s.payByDays} onChange={e => setS(x => ({ ...x, payByDays: Number(e.target.value.replace(/\D/g, "")) || 0 }))} /></Field>
      </div>
      <label className="text-sm text-white flex items-start gap-2">
        <input type="checkbox" className="mt-1" checked={s.noCompanyIsPsg} onChange={e => setS(x => ({ ...x, noCompanyIsPsg: e.target.checked }))} />
        <span>Supplier bills with no company set count as PSG&apos;s</span>
      </label>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {saved && <p role="status" className="text-sm text-green-400">Saved</p>}
      <button type="button" className={btn} style={primary} disabled={busy} onClick={save}>{busy ? "Saving…" : "Save settings"}</button>
    </section>
  );
}
