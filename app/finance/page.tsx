// Server side of Finance: invoices, expenses, productions and invoice to-dos arrive with the page
// (same API and checks as the browser). Production spend still loads when its tab is opened.
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { serverApi } from "@/lib/serverApi";
import { financeLevel, projectionsLevel } from "@/lib/permissions";
import FinanceView, { type Invoice, type Expense, type Production } from "./FinanceView";

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const t = (await searchParams).tab;
  // Only people with the Finance section (6 Dec 2026); "view only" sees it all but changes nothing
  const u = (await auth())?.user as { role?: string; permissions?: string | null } | undefined;
  const level = financeLevel(u?.role, u?.permissions);
  if (!level) redirect("/");
  const [invoices, expenses, productions, todos] = await Promise.all([
    serverApi<Invoice[]>("/api/invoices"),
    serverApi<Expense[]>("/api/expenses"),
    serverApi<Production[]>("/api/productions"),
    serverApi<unknown[]>("/api/invoice-todos"),
  ]);
  const ok = [invoices, expenses, productions, todos].every(Array.isArray);
  // The tab in the link, so the first paint is already the right tab (13 Dec 2026)
  return <FinanceView startTab={typeof t === "string" ? t : undefined} viewOnly={level === "view"} projections={!!projectionsLevel(u?.role, u?.permissions)} initial={ok ? { invoices: invoices!, expenses: expenses!, productions: productions!, todos: todos! } : null} />;
}
