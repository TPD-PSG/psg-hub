// Import suppliers from a Sage 50 supplier list (10 Dec 2026). POST { csv, apply? }.
// Without apply it only says what it would do (new, already in the register, skipped); with apply it
// adds the new ones. Existing suppliers are never changed. PSG staff with the Suppliers section;
// Sage account codes are only brought in for people who also have Finance, as Finance sets them.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canAccess, canEditSuppliers, parsePerms } from "@/lib/permissions";
import { readSupplierCsv, planImport } from "@/lib/supplierImportCore";
import { nominalList } from "@/lib/nominalCodes";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const u = session.user as { role?: string; permissions?: string | null };
  const role = u.role ?? "";
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "PSG staff only" }, { status: 403 });
  const perms = parsePerms(u.permissions);
  if (!canEditSuppliers(role, u.permissions)) return NextResponse.json({ error: "You need the Suppliers section for this" }, { status: 403 });
  const finance = canAccess(perms, "finance", role) && (role === "admin" || !perms.financeViewOnly);

  const b = await req.json().catch(() => ({})) as { csv?: unknown; apply?: unknown };
  if (typeof b.csv !== "string" || !b.csv.trim()) return NextResponse.json({ error: "Choose the CSV file exported from Sage" }, { status: 400 });
  if (b.csv.length > 5_000_000) return NextResponse.json({ error: "That file is too big. Export just the supplier list." }, { status: 400 });
  const read = readSupplierCsv(b.csv);
  if ("error" in read) return NextResponse.json({ error: read.error }, { status: 400 });

  const existing = await prisma.supplier.findMany({ select: { id: true, name: true, accountRef: true } });
  const plan = planImport(read.rows, existing);
  // Default nominal codes must be on the Hub's list; others are left off (and said so)
  const nominals = new Set((await nominalList()).map(n => n.code));
  const unknownNominal = plan.add.filter(r => r.nominal && !nominals.has(r.nominal)).map(r => ({ line: r.line, name: r.name, code: r.nominal! }));
  const rows = plan.add.map(r => ({
    ...r,
    nominal: r.nominal && nominals.has(r.nominal) ? r.nominal : null,
    accountRef: finance ? r.accountRef : null,
  }));

  const summary = {
    add: rows.map(r => ({ line: r.line, name: r.name, accountRef: r.accountRef, email: r.email, phone: r.phone, terms: r.paymentTermsDays, nominal: r.nominal })),
    already: plan.already, repeats: plan.repeats, skipped: read.skipped, unknownNominal,
    codesLeftOff: !finance && plan.add.some(r => r.accountRef),
    columns: read.columns, unused: read.unused,
  };
  if (b.apply !== true) return NextResponse.json(summary);

  let added = 0;
  for (const r of rows) {
    await prisma.supplier.create({
      data: {
        name: r.name, category: "other", contactName: r.contactName, email: r.email, phone: r.phone,
        website: r.website, address: r.address, notes: r.notes, paymentTermsDays: r.paymentTermsDays,
        defaultNominal: r.nominal, accountRef: r.accountRef,
      },
    });
    added++;
  }
  return NextResponse.json({ ...summary, added });
}
