// Sales invoice settings (6 Dec 2026): the one shared number run (prefix and next number, to carry on
// from Sage 50), a note printed at the foot of every invoice, and each bank account's details to print.
// GET; PUT { prefix?, next?, footer?, from?: { name, address, phone, email, vatNumber, companyNumber }, banks?: [{ entityId, accountName, sortCode, accountNumber, iban }] }
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireFinanceEditor, requireFinanceStaff } from "@/lib/emailedInvoices";
import { notify } from "@/lib/clientPortal";
import { maskAccount } from "@/lib/wiseCsv";
import { FROM_KEYS, INVOICE_KEYS, invoiceSettings } from "@/lib/salesInvoices";
import { formatNumber } from "@/lib/salesInvoiceCore";

async function banks() {
  const ents = await prisma.entity.findMany({
    where: { archived: false, bankWithId: null },
    select: { id: true, name: true, bankAccountName: true, bankSortCode: true, bankAccountNumber: true, bankIban: true, bankSharers: { select: { name: true } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return ents.map(e => ({ entityId: e.id, name: [e.name, ...e.bankSharers.map(s => s.name)].join(" + "), accountName: e.bankAccountName ?? "", sortCode: e.bankSortCode ?? "", accountNumber: e.bankAccountNumber ?? "", iban: e.bankIban ?? "" }));
}

export async function GET() {
  const who = await requireFinanceStaff();
  if ("error" in who) return who.error;
  const s = await invoiceSettings();
  const last = await prisma.companyInvoice.findFirst({ where: { number: { not: null } }, orderBy: { id: "desc" }, select: { number: true } });
  return NextResponse.json({ ...s, preview: formatNumber(s.prefix, s.next), lastNumber: last?.number ?? null, banks: await banks(), canChangeBanks: who.admin, bankHistory: await bankHistory() });
}

/** The last changes to our own bank details (13 Dec 2026), newest first. */
async function bankHistory() {
  const rows = await prisma.entityBankChange.findMany({ orderBy: { at: "desc" }, take: 10 });
  const [ents, users] = await Promise.all([
    prisma.entity.findMany({ where: { id: { in: rows.map(r => r.entityId) } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: rows.map(r => r.byId).filter((x): x is number => !!x) } }, select: { id: true, name: true } }),
  ]);
  return rows.map(r => ({ at: r.at, company: ents.find(e => e.id === r.entityId)?.name ?? "A company", before: r.before, after: r.after, by: users.find(u => u.id === r.byId)?.name ?? null }));
}
const shown = (sortCode: string | null, accountNumber: string | null, iban: string | null) =>
  [sortCode, accountNumber ? maskAccount(accountNumber) : null, iban ? `IBAN …${iban.replace(/\s/g, "").slice(-4)}` : null].filter(Boolean).join(" ") || "none";

export async function PUT(req: NextRequest) {
  const who = await requireFinanceEditor();
  if ("error" in who) return who.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const cur = await invoiceSettings();
  const prefix = typeof b.prefix === "string" ? b.prefix.trim().slice(0, 12) : cur.prefix;
  if (!/^[A-Za-z0-9\-\/_]*$/.test(prefix)) return NextResponse.json({ error: "The prefix can use letters, numbers, - / and _" }, { status: 400 });
  const next = b.next === undefined ? cur.next : Number(b.next);
  if (!Number.isInteger(next) || next < 1 || next > 99999999) return NextResponse.json({ error: "The next number is a whole number" }, { status: 400 });
  if ((prefix !== cur.prefix || next !== cur.next) && await prisma.companyInvoice.count({ where: { number: formatNumber(prefix, next) } }))
    return NextResponse.json({ error: `${formatNumber(prefix, next)} has been used already: pick a later number` }, { status: 409 });
  const footer = typeof b.footer === "string" ? b.footer.trim().slice(0, 600) : cur.footer;
  // Our details on invoices: checked first, saved with the rest
  const fromWrites: [string, string][] = [];
  if (b.from && typeof b.from === "object") {
    const f = b.from as Record<string, unknown>;
    const limits: Record<keyof typeof FROM_KEYS, number> = { name: 120, address: 300, phone: 40, email: 120, vatNumber: 20, companyNumber: 20 };
    for (const k of Object.keys(FROM_KEYS) as (keyof typeof FROM_KEYS)[]) {
      if (typeof f[k] !== "string") continue;
      const v = (f[k] as string).trim().slice(0, limits[k]);
      if (k === "name" && !v) return NextResponse.json({ error: "The company name on invoices can't be blank" }, { status: 400 });
      if (k === "email" && v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return NextResponse.json({ error: "That email address doesn't look right" }, { status: 400 });
      fromWrites.push([FROM_KEYS[k], v]);
    }
  }
  // Our bank details on invoices (13 Dec 2026): changing them is how a clean invoice gets paid into the
  // wrong account, so only admins can, every change is kept and every admin is told. Checked before anything saves.
  const bankWrites: { id: number; name: string; data: { bankAccountName: string | null; bankSortCode: string | null; bankAccountNumber: string | null; bankIban: string | null }; before: string; after: string }[] = [];
  if (Array.isArray(b.banks)) {
    const now = await prisma.entity.findMany({ where: { bankWithId: null }, select: { id: true, name: true, bankAccountName: true, bankSortCode: true, bankAccountNumber: true, bankIban: true } });
    for (const x of b.banks.slice(0, 20) as Record<string, unknown>[]) {
      const e = now.find(n => n.id === Number(x.entityId));
      if (!e) continue;
      const t = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
      const sortCode = t(x.sortCode, 10), accountNumber = t(x.accountNumber, 12), iban = t(x.iban, 40), accountName = t(x.accountName, 100);
      if (sortCode === e.bankSortCode && accountNumber === e.bankAccountNumber && iban === e.bankIban && accountName === e.bankAccountName) continue;
      if (sortCode && !/^\d{2}-?\d{2}-?\d{2}$/.test(sortCode)) return NextResponse.json({ error: "A sort code is six numbers, like 12-34-56" }, { status: 400 });
      if (accountNumber && !/^\d{6,10}$/.test(accountNumber)) return NextResponse.json({ error: "An account number is 6 to 10 numbers" }, { status: 400 });
      bankWrites.push({ id: e.id, name: e.name, data: { bankAccountName: accountName, bankSortCode: sortCode, bankAccountNumber: accountNumber, bankIban: iban },
        before: `${shown(e.bankSortCode, e.bankAccountNumber, e.bankIban)} (${e.bankAccountName ?? "no name"})`, after: `${shown(sortCode, accountNumber, iban)} (${accountName ?? "no name"})` });
    }
    if (bankWrites.length && !who.admin) return NextResponse.json({ error: "Only an admin can change our bank details on invoices" }, { status: 403 });
  }
  const put = (key: string, value: string) => prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  await Promise.all([put(INVOICE_KEYS.prefix, prefix), put(INVOICE_KEYS.next, String(next)), put(INVOICE_KEYS.footer, footer), ...fromWrites.map(([k, v]) => put(k, v))]);
  if (bankWrites.length) {
    for (const w of bankWrites) {
      await prisma.$transaction([
        prisma.entity.update({ where: { id: w.id }, data: w.data }),
        prisma.entityBankChange.create({ data: { entityId: w.id, before: w.before, after: w.after, byId: who.userId } }),
      ]);
    }
    const me = await prisma.user.findUnique({ where: { id: who.userId }, select: { name: true } });
    const admins = (await prisma.user.findMany({ where: { role: "admin", deactivatedAt: null }, select: { id: true } })).map(a => a.id);
    await notify(admins, {
      title: `${me?.name ?? "Someone"} changed our bank details on invoices`,
      body: bankWrites.map(w => `${w.name}: from ${w.before} to ${w.after}`).join(". ") + ". If you didn't expect this, check it straight away: clients will pay into the new account.",
      link: "/finance?tab=sales", kind: "supplier_bank_changed",
    }).catch(() => {});
  }
  const s = await invoiceSettings();
  return NextResponse.json({ ...s, preview: formatNumber(s.prefix, s.next), banks: await banks() });
}
