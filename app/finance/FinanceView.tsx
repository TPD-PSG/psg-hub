"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { fmtMoney as fmt } from "@/lib/format";
import type { Expense, FinanceInitial, FinanceTab, Invoice, Production } from "./financeTypes";
import { BLANK_EXP, BLANK_INV, EXPENSE_STATUSES, PURCHASE_STATUSES, SALES_STATUSES, isOverdue } from "./financeTypes";
import { useExpenseDocs, useInvoiceTodos, useProdSpend } from "./financeHooks";
import InvoiceTodoTab from "./InvoiceTodoTab";
import RentalsFlagsTab from "./RentalsFlagsTab";
import PmBillingTab from "./PmBillingTab";
import RechargeTab from "./RechargeTab";
import TwsFlagsTab from "./TwsFlagsTab";
import RecurringTab from "./RecurringTab";
import { fromGbp } from "@/lib/currencyCore";
import VatTab from "./VatTab";
import AppRevenueTab from "./AppRevenueTab";
import BankTab from "./BankTab";
import SupplierStatementTab from "./SupplierStatementTab";
import SageReceipts from "./SageReceipts";
import FinanceSummaryTab, { type FinanceSummary } from "./FinanceSummaryTab";
import MatchInvoicesTab from "./MatchInvoicesTab";
import EmailedInvoicesTab from "./EmailedInvoicesTab";
import MoneyOwedTab from "./MoneyOwedTab";
import CashFlowTab from "./CashFlowTab";
import ProjectionsTab from "./ProjectionsTab";
import InvoiceList from "./InvoiceList";
import PaymentRunsTab from "./PaymentRunsTab";
import SentDocumentsTab from "./SentDocumentsTab";
import PurchaseOrdersTab from "./PurchaseOrdersTab";
import SelfBillsTab from "./SelfBillsTab";
import SageExportTab from "./SageExportTab";
import AgedTab from "./AgedTab";
import IntercompanyTab from "./IntercompanyTab";
import { alertDialog, promptDialog } from "@/components/Dialogs";

// Tabs with their own content (no invoice table, status filter or "+ New" button)
const OWN_TABS = new Set<FinanceTab>(["summary", "sage-receipts", "todo", "rentals", "pmfees", "recharges", "tws", "prod-spend", "match", "emailed", "owed", "cashflow", "payruns", "selfbills", "sage", "debtors", "creditors", "pos", "intercompany", "recurring", "vat", "bank", "statements-in", "projections", "app-revenue", "sent"]);
// The tabs, grouped by which way the money goes, with checking one record against another in
// Reconciliation (regrouped 13 Dec 2026, Toby). Tab keys (the ?tab= in links) never change.
const TAB_GROUPS: { label: string; tabs: { key: FinanceTab; label: string; count?: "bank" | "emailed" | "payruns" | "todos" }[] }[] = [
  { label: "Summary", tabs: [{ key: "summary", label: "Summary" }, { key: "todo", label: "To-do", count: "todos" }] },
  { label: "Money in", tabs: [{ key: "sales", label: "Sales invoices" }, { key: "rentals", label: "Rentals & Crew" }, { key: "pmfees", label: "Production Management" }, { key: "recharges", label: "Expense recharges" }, { key: "tws", label: "TWS" }, { key: "recurring", label: "Repeating" }, { key: "owed", label: "Money owed" }, { key: "debtors", label: "Aged debtors" }] },
  { label: "Money out", tabs: [{ key: "purchase", label: "Supplier invoices" }, { key: "emailed", label: "Emailed in", count: "emailed" }, { key: "selfbills", label: "Crew self-bills" }, { key: "payruns", label: "Payment runs", count: "payruns" }, { key: "creditors", label: "Aged creditors" }] },
  { label: "Spending", tabs: [{ key: "pos", label: "Purchase orders" }, { key: "expenses", label: "Expenses" }, { key: "prod-spend", label: "Production expenses" }] },
  { label: "Reconciliation", tabs: [{ key: "bank", label: "Bank (Wise)", count: "bank" }, { key: "statements-in", label: "Supplier statements" }, { key: "sage-receipts", label: "Payments from Sage" }, { key: "match", label: "Match to budgets" }] },
  { label: "Reports & Sage", tabs: [{ key: "cashflow", label: "Cash flow" }, { key: "projections", label: "Projections" }, { key: "vat", label: "VAT summary" }, { key: "app-revenue", label: "App revenue" }, { key: "intercompany", label: "Inter-company" }, { key: "sage", label: "Sage 50 export" }, { key: "sent", label: "Sent documents" }] },
];
// A tab the address can ask for (sales, purchase and expenses are the invoice and expense lists)
const isTab = (t: string | null | undefined): t is FinanceTab => !!t && (t === "sales" || t === "purchase" || t === "expenses" || OWN_TABS.has(t as FinanceTab));
import InvoicesTable from "./InvoicesTable";
import ExpensesTable from "./ExpensesTable";
import ProdSpendTab from "./ProdSpendTab";
import InvoiceDetailPanel from "./InvoiceDetailPanel";
import ExpenseDetailPanel from "./ExpenseDetailPanel";
import InvoiceFormModal from "./InvoiceFormModal";
import { HaulageDetailPanel, PsgExpenseDetailPanel } from "./ProdSpendDetailPanels";
import ExpenseFormModal from "./ExpenseFormModal";
import { FinanceViewOnly } from "./viewOnly";

export type { Invoice, Expense, Production, FinanceInitial } from "./financeTypes";

function FinancePageInner({ initial, viewOnly, startTab, projections }: { initial: FinanceInitial; viewOnly: boolean; startTab?: string; projections: boolean }) {
  // Projections (12 Dec 2026): only admins and people with the Projections tick see its tab
  const groups = projections ? TAB_GROUPS : TAB_GROUPS.map(g => ({ ...g, tabs: g.tabs.filter(t => t.key !== "projections") }));
  // Admins and full Finance members handle everyone's claims; "view only" just looks (6 Dec 2026)
  const handlesExpenses = !viewOnly;
  const searchParams = useSearchParams();
  const [invoices, setInvoices] = useState<Invoice[]>(initial?.invoices ?? []);
  const [expenses, setExpenses] = useState<Expense[]>(initial?.expenses ?? []);
  const [productions, setProductions] = useState<Production[]>(initial?.productions ?? []);
  // Start on the tab the link asks for, so the right group shows from the first paint
  const [tab, setTab] = useState<FinanceTab>(() => {
    const t = searchParams.get("tab") ?? startTab;
    return isTab(t) ? t : "summary";
  });

  // Sync tab with URL search param so sidebar nav links work
  useEffect(() => {
    const t = searchParams.get("tab");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- follows the ?tab= in the address when the sidebar link changes it
    setTab(isTab(t) ? t : "summary");
  }, [searchParams]);

  // Summary figures and the waiting counts on the tabs, fresh on each change of tab
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/finance/summary", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(j => { if (live && j) setSummary(j); }).catch(() => {});
    return () => { live = false; };
  }, [tab]);

  // Production Expenses (budget spend)
  const prodSpend = useProdSpend(tab);
  const { setSelectedPsgExpense, setSelectedHaulage } = prodSpend;

  // Invoice To-Do list
  const todo = useInvoiceTodos(initial);
  const { reloadTodos } = todo;
  const [filterStatus, setFilterStatus] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [invForm, setInvForm] = useState<typeof BLANK_INV & { id?: number }>(BLANK_INV);
  const [expForm, setExpForm] = useState<typeof BLANK_EXP & { id?: number }>(BLANK_EXP);
  const [selectedInv, setSelectedInv] = useState<Invoice | null>(null);
  const [selectedExp, setSelectedExp] = useState<Expense | null>(null);
  const expDocState = useExpenseDocs(selectedExp);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [invFile, setInvFile] = useState<File | null>(null);
  // Bumped after any invoice change so the searched list loads again (6 Dec 2026)
  const [listKey, setListKey] = useState(0);

  useEffect(() => {
    if (initial) return; // already loaded on the server
    reloadAll();
    reloadTodos();
    fetch("/api/productions").then(r => r.json()).then(d => { if (Array.isArray(d)) setProductions(d); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function reloadAll() {
    setListKey(k => k + 1);
    const [invData, expData] = await Promise.all([
      fetch("/api/invoices").then(r => r.json()),
      fetch("/api/expenses").then(r => r.json()),
    ]);
    if (Array.isArray(invData)) {
      setInvoices(invData);
      if (selectedInv) {
        const fresh = invData.find((x: Invoice) => x.id === selectedInv.id);
        if (fresh) setSelectedInv(fresh);
      }
    }
    if (Array.isArray(expData)) {
      setExpenses(expData);
      if (selectedExp) {
        const fresh = expData.find((x: Expense) => x.id === selectedExp.id);
        if (fresh) setSelectedExp(fresh);
      }
    }
  }

  // Invoice CRUD
  async function saveInv(e: React.FormEvent) {
    e.preventDefault();
    // Prices typed in another currency are turned into pounds by the Hub (13 Dec 2026)
    const form = { ...invForm, foreignPrices: invForm.type === "sales" && !!invForm.currency && invForm.currency !== "GBP" };
    const put = (extra: object = {}) => fetch(`/api/invoices/${invForm.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, ...extra }) });
    let r = invForm.id
      ? await put()
      : await fetch("/api/invoices", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    // Emailed, in Sage or in the closed books: say why, then it saves (13 Dec 2026)
    if (invForm.id && r.status === 409) {
      const j = await r.clone().json().catch(() => ({}));
      if (j.needsReason) {
        const reason = await promptDialog(j.error, { confirmLabel: "Save the change", placeholder: "Why" });
        if (!reason) return;
        r = await put({ reason });
      }
    }
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't save the invoice"); return; }
    // The supplier's own invoice, if Finance picked one (6 Dec 2026)
    if (!invForm.id && invForm.type === "purchase" && invFile) {
      const made = await r.json().catch(() => null) as { id?: number } | null;
      const fd = new FormData(); fd.append("file", invFile);
      const u = made?.id ? await fetch(`/api/invoices/${made.id}/file`, { method: "POST", body: fd }) : null;
      if (!u?.ok) await alertDialog(`The invoice is saved, but its file didn't upload${u ? `: ${(await u.json().catch(() => ({}))).error ?? "try again"}` : ""}. Add it from the invoice.`);
    }
    setInvFile(null);
    setShowForm(false);
    setInvForm({ ...BLANK_INV, type: tab === "purchase" ? "purchase" : "sales" });
    reloadAll();
  }
  async function delInv(id: number) {
    const r = await fetch(`/api/invoices/${id}`, { method: "DELETE" });
    if (!r.ok) { setConfirmDelete(null); await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't delete it"); return; }
    if (selectedInv?.id === id) setSelectedInv(null);
    setConfirmDelete(null);
    reloadAll();
  }
  async function setInvStatus(inv: Invoice, status: string) {
    const r = await fetch(`/api/invoices/${inv.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    if (!r.ok) await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't change it");
    reloadAll();
  }

  // Expense CRUD
  async function saveExp(e: React.FormEvent) {
    e.preventDefault();
    if (expForm.id) {
      await fetch(`/api/expenses/${expForm.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(expForm) });
    } else {
      await fetch("/api/expenses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(expForm) });
    }
    setShowForm(false);
    setExpForm({ ...BLANK_EXP });
    reloadAll();
  }
  async function delExp(id: number) {
    await fetch(`/api/expenses/${id}`, { method: "DELETE" });
    if (selectedExp?.id === id) setSelectedExp(null);
    setConfirmDelete(null);
    reloadAll();
  }
  async function setExpStatus(exp: Expense, status: string) {
    await fetch(`/api/expenses/${exp.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    reloadAll();
  }

  function openNew() {
    if (tab === "expenses") {
      setExpForm({ ...BLANK_EXP });
    } else {
      setInvForm({ ...BLANK_INV, type: tab, status: tab === "sales" ? "draft" : "received" });
    }
    setShowForm(true);
  }

  function openEditInv(inv: Invoice) {
    setInvForm({
      id: inv.id, type: inv.type, reference: inv.reference ?? "", description: inv.description,
      party: inv.party, production: inv.production ?? "",
      netAmount: inv.netAmount, vatAmount: inv.vatAmount,
      issueDate: inv.issueDate ? inv.issueDate.slice(0, 10) : "",
      dueDate: inv.dueDate ? inv.dueDate.slice(0, 10) : "",
      status: inv.status, notes: inv.notes ?? "", entityId: inv.entityId ?? null,
      clientId: inv.clientId ?? null, supplierId: inv.supplierId ?? null, nominalCode: inv.nominalCode ?? null,
      // Another currency (13 Dec 2026): shown and typed in it; the Hub keeps pounds
      currency: inv.currency ?? "GBP", exchangeRate: inv.exchangeRate ?? null,
      ...(inv.currency && inv.currency !== "GBP" && inv.exchangeRate ? { netAmount: fromGbp(inv.netAmount, inv.exchangeRate), vatAmount: fromGbp(inv.vatAmount, inv.exchangeRate) } : {}),
    });
    setShowForm(true);
  }

  function openEditExp(exp: Expense) {
    setExpForm({
      id: exp.id, production: exp.production ?? "", productionId: exp.productionId ?? null,
      productionLink: exp.productionLink, submittedByUser: exp.submittedByUser,
      category: exp.category, description: exp.description, supplier: exp.supplier ?? "",
      netAmount: exp.netAmount, vatAmount: exp.vatAmount,
      date: exp.date ? exp.date.slice(0, 10) : "",
      paymentMethod: exp.paymentMethod ?? "to_pay",
      status: exp.status, reference: exp.reference ?? "", notes: exp.notes ?? "", nominalCode: exp.nominalCode ?? null,
    });
    setShowForm(true);
  }

  function switchTab(t: FinanceTab) {
    setTab(t);
    setFilterStatus("all");
    setSelectedInv(null);
    setSelectedExp(null);
    setSelectedPsgExpense(null);
    setSelectedHaulage(null);
  }

  const visibleExp = expenses
    .filter(i => filterStatus === "all" || i.status === filterStatus);

  const invStatuses = tab === "purchase" ? PURCHASE_STATUSES : SALES_STATUSES;

  // Drafts and voids aren't owed either way (13 Dec 2026: matches the Summary page)
  const live = (s: string) => s !== "paid" && s !== "void" && s !== "draft";
  const outstanding = invoices.filter(i => i.type === "sales" && i.kind !== "credit" && live(i.status)).reduce((s, i) => s + i.netAmount + i.vatAmount - (i.paidAmount ?? 0), 0);
  const owed = invoices.filter(i => i.type === "purchase" && i.kind !== "credit" && live(i.status)).reduce((s, i) => s + i.netAmount + i.vatAmount - (i.paidAmount ?? 0), 0);
  const expTotal = expenses.filter(e => e.status !== "paid").reduce((s, e) => s + e.netAmount + e.vatAmount, 0);
  const overdueCount = invoices.filter(i => i.status !== "paid" && isOverdue(i.dueDate, i.status)).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-white">Finance</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--psg-muted)" }}>
            {fmt(outstanding)} outstanding · {fmt(owed)} to pay · {fmt(expTotal)} in expenses
            {overdueCount > 0 && <span className="ml-2 text-red-400">{overdueCount} overdue</span>}
          </p>
        </div>
        {!OWN_TABS.has(tab) && (!viewOnly || tab === "expenses") && (
          <button onClick={openNew} className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90 transition-opacity" style={{ backgroundColor: "var(--psg-blue)" }}>
            + {tab === "sales" ? "Sales Invoice" : tab === "purchase" ? "Purchase Invoice" : "Expense"}
          </button>
        )}
      </div>

      {viewOnly && (
        <p className="rounded border px-4 py-2.5 text-sm" style={{ borderColor: "rgba(245,158,11,0.35)", backgroundColor: "rgba(245,158,11,0.08)", color: "#fbbf24" }}>
          You have view-only access to Finance: you can look at everything and download, but not change anything. You can still put in your own expense claims.
        </p>
      )}

      {/* Tabs, in four groups so the bar isn't one long strip (tidied 6 Dec 2026, split 13 Dec 2026) */}
      <div className="space-y-3">
        <div role="tablist" aria-label="Finance area" className="inline-flex flex-wrap rounded-lg border p-0.5 gap-0.5 max-w-full" style={{ borderColor: "var(--psg-card-border)" }}>
          {groups.map(g => {
            const on = g.tabs.some(x => x.key === tab);
            return (
              <button key={g.label} role="tab" aria-selected={on} onClick={() => { if (!on) switchTab(g.tabs[0].key); }} className="px-4 py-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0" style={{ backgroundColor: on ? "var(--psg-blue)" : "transparent", color: on ? "#fff" : "var(--psg-muted)" }}>
                {g.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-end gap-x-6 gap-y-2 flex-wrap border-b" style={{ borderColor: "var(--psg-card-border)" }}>
          {/* Wraps onto a second line rather than cutting tabs off or showing a scroll bar (round 4 audit; wraps since 13 Dec 2026) */}
          <div role="tablist" aria-label="Finance" className="flex flex-wrap gap-x-5 gap-y-1 max-w-full">
            {(groups.find(g => g.tabs.some(x => x.key === tab)) ?? groups[0]).tabs.map(t => (
              <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => switchTab(t.key)} className="pb-2 -mb-px text-sm transition-colors whitespace-nowrap shrink-0 border-b-2" style={{ borderColor: tab === t.key ? "var(--psg-blue)" : "transparent", color: tab === t.key ? "#fff" : "var(--psg-muted)", fontWeight: tab === t.key ? 600 : 400 }}>
                {t.label}
                {t.count && (summary?.waiting[t.count] ?? 0) > 0 && <span className="ml-1.5 rounded-full px-1.5 text-[11px] font-semibold" style={{ backgroundColor: "rgba(245,158,11,0.15)", color: "#fbbf24" }} aria-label={`${summary!.waiting[t.count]} waiting`}>{summary!.waiting[t.count]}</span>}
              </button>
            ))}
          </div>
          {tab === "expenses" && (
            <div className="flex gap-1 flex-wrap ml-auto pb-1.5" aria-label="Show">
              <button onClick={() => setFilterStatus("all")} className="px-3 py-1 rounded text-xs transition-colors" style={{ backgroundColor: filterStatus === "all" ? "rgba(255,255,255,0.1)" : "transparent", color: "var(--psg-muted)" }}>All</button>
              {(tab === "expenses" ? EXPENSE_STATUSES : invStatuses).map(s => (
                <button key={s.key} onClick={() => setFilterStatus(s.key)} className="px-3 py-1 rounded text-xs transition-colors" style={{ backgroundColor: filterStatus === s.key ? s.color + "33" : "transparent", color: filterStatus === s.key ? s.color : "var(--psg-muted)" }}>
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── INVOICE TO-DO TAB ─────────────────────────────────────────── */}
      {tab === "todo" && (
        <InvoiceTodoTab {...todo} productions={productions} />
      )}

      {/* ── RENTALS & CREW: flagged to invoice or pay (3 Dec 2026) ───────── */}
      {tab === "rentals" && <RentalsFlagsTab />}
      {/* ── PRODUCTION MANAGEMENT: PM fee stages and retainers to invoice (12 Dec 2026) ── */}
      {tab === "pmfees" && <PmBillingTab />}
      {tab === "recharges" && <RechargeTab />}
      {tab === "tws" && <TwsFlagsTab />}
      {tab === "recurring" && <RecurringTab />}
      {tab === "vat" && <VatTab />}
      {tab === "app-revenue" && <AppRevenueTab />}
      {tab === "projections" && projections && <ProjectionsTab />}
      {tab === "bank" && <BankTab />}
      {tab === "statements-in" && <SupplierStatementTab />}
      {tab === "sage-receipts" && <SageReceipts />}
      {tab === "summary" && <FinanceSummaryTab s={summary} go={switchTab} />}

      {/* Invoice Table */}
      {(tab === "sales" || tab === "purchase") && (
        <InvoiceList key={tab} type={tab} reloadKey={listKey} invStatuses={invStatuses} onChanged={reloadAll}>
          {(items, filtered, pick) => <InvoicesTable tab={tab} filtered={filtered} pick={pick} visibleInv={items} invStatuses={invStatuses} setSelectedInv={setSelectedInv} setSelectedExp={setSelectedExp} openEditInv={openEditInv} confirmDelete={confirmDelete} setConfirmDelete={setConfirmDelete} delInv={delInv}
            selectedId={selectedInv?.id ?? null}
            detail={inline => selectedInv && <InvoiceDetailPanel key={selectedInv.id} inline={inline} selectedInv={selectedInv} setSelectedInv={setSelectedInv} invStatuses={invStatuses} setInvStatus={setInvStatus} openEditInv={openEditInv} confirmDelete={confirmDelete} setConfirmDelete={setConfirmDelete} delInv={delInv} onChanged={reloadAll} />} />}
        </InvoiceList>
      )}

      {/* Expenses Table */}
      {tab === "expenses" && (
        <ExpensesTable visibleExp={visibleExp} setSelectedInv={setSelectedInv} setSelectedExp={setSelectedExp} openEditExp={openEditExp} confirmDelete={confirmDelete} setConfirmDelete={setConfirmDelete} delExp={delExp}
          selectedId={selectedExp?.id ?? null}
          detail={selectedExp && <ExpenseDetailPanel key={selectedExp.id} inline {...expDocState} handles={handlesExpenses} selectedExp={selectedExp} setSelectedExp={setSelectedExp} setExpStatus={setExpStatus} openEditExp={openEditExp} confirmDelete={confirmDelete} setConfirmDelete={setConfirmDelete} delExp={delExp} />} />
      )}

      {/* Production Expenses Tab */}
      {tab === "prod-spend" && <ProdSpendTab {...prodSpend} />}

      {/* ── MATCH INVOICES: supplier invoices onto show budgets (Dec 2026) ── */}
      {tab === "match" && <MatchInvoicesTab />}

      {/* ── EMAILED INVOICES: from finance@, project.invoices@, workshop.invoices@ (5 Dec 2026) ── */}
      {tab === "emailed" && <EmailedInvoicesTab onFiled={reloadAll} />}

      {/* ── MONEY OWED and CASH FLOW (5 Dec 2026) ── */}
      {tab === "owed" && <MoneyOwedTab onChanged={reloadAll} />}
      {tab === "payruns" && <PaymentRunsTab onChanged={reloadAll} />}
      {tab === "sent" && <SentDocumentsTab />}
      {tab === "pos" && <PurchaseOrdersTab viewOnly={viewOnly} />}
      {tab === "selfbills" && <SelfBillsTab onChanged={reloadAll} />}
      {tab === "sage" && <SageExportTab />}
      {tab === "debtors" && <AgedTab key="debtors" side="debtors" />}
      {tab === "creditors" && <AgedTab key="creditors" side="creditors" />}
      {tab === "cashflow" && <CashFlowTab />}
      {tab === "intercompany" && <IntercompanyTab />}

      {/* Invoice details: under its row in the Sales and Purchase tables (above); a side panel anywhere else */}
      {selectedInv && tab !== "sales" && tab !== "purchase" && (
        <InvoiceDetailPanel selectedInv={selectedInv} setSelectedInv={setSelectedInv} invStatuses={invStatuses} setInvStatus={setInvStatus} openEditInv={openEditInv} confirmDelete={confirmDelete} setConfirmDelete={setConfirmDelete} delInv={delInv} onChanged={reloadAll} />
      )}

      {/* Expense details: under its row in the Expenses table (above); a side panel anywhere else */}
      {selectedExp && tab !== "expenses" && (
        <ExpenseDetailPanel {...expDocState} handles={handlesExpenses} selectedExp={selectedExp} setSelectedExp={setSelectedExp} setExpStatus={setExpStatus} openEditExp={openEditExp} confirmDelete={confirmDelete} setConfirmDelete={setConfirmDelete} delExp={delExp} />
      )}

      {/* Invoice form modal */}
      {showForm && tab !== "expenses" && (
        <InvoiceFormModal invForm={invForm} setInvForm={setInvForm} setShowForm={setShowForm} saveInv={saveInv} file={invFile} setFile={setInvFile} />
      )}

      {/* PSG Expense detail panel */}
      {/* Production expenses details now open under their row (ProdSpendTab) */}
      {tab !== "prod-spend" && prodSpend.selectedPsgExpense && (
        <PsgExpenseDetailPanel selectedPsgExpense={prodSpend.selectedPsgExpense} setSelectedPsgExpense={setSelectedPsgExpense} />
      )}

      {/* Rechargeable Haulage detail panel */}
      {tab !== "prod-spend" && prodSpend.selectedHaulage && (
        <HaulageDetailPanel selectedHaulage={prodSpend.selectedHaulage} setSelectedHaulage={setSelectedHaulage} />
      )}

      {/* Expense form modal */}
      {showForm && tab === "expenses" && (
        <ExpenseFormModal role={handlesExpenses ? "admin" : "member"} productions={productions} expForm={expForm} setExpForm={setExpForm} setShowForm={setShowForm} saveExp={saveExp} />
      )}
    </div>
  );
}

// Invoices, expenses, productions and to-dos arrive with the page (loaded on the server by page.tsx)
export default function FinanceView({ initial, viewOnly = false, startTab, projections = false }: { initial: FinanceInitial; viewOnly?: boolean; startTab?: string; projections?: boolean }) {
  return <FinanceViewOnly.Provider value={viewOnly}><Suspense><FinancePageInner initial={initial} viewOnly={viewOnly} startTab={startTab} projections={projections} /></Suspense></FinanceViewOnly.Provider>;
}
