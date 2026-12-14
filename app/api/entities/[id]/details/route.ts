// Company details (14 Dec 2026): one place for a company's legal name, numbers, addresses and contact
// details (the profile the tender forms and invoices read), plus its logo and bank details to see.
// Admins change them. Bank details are shown only: they change in Finance › Invoice settings, where
// every change is kept and all admins are told.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { cleanDetails, maskBank } from "@/lib/companyDetailsCore";

async function admin() {
  const role = ((await auth())?.user as { role?: string } | undefined)?.role;
  return role === "admin" ? null : NextResponse.json({ error: "Only an admin can see and change company details" }, { status: 403 });
}

async function load(id: number) {
  const e = await prisma.entity.findUnique({ where: { id }, select: { id: true, name: true, address: true, phone: true, logoMime: true, bankWith: { select: { name: true, bankAccountName: true, bankSortCode: true, bankAccountNumber: true, bankIban: true } }, bankAccountName: true, bankSortCode: true, bankAccountNumber: true, bankIban: true, companyProfile: true } });
  if (!e) return null;
  const bank = e.bankWith ?? e;
  const p = e.companyProfile;
  return {
    id: e.id, name: e.name, hasLogo: !!e.logoMime, documentAddress: e.address ?? "", phone: e.phone ?? p?.phone ?? "",
    legalName: p?.legalName ?? "", companyNumber: p?.companyNumber ?? "", vatNumber: p?.vatNumber ?? "", registeredAddress: p?.registeredAddress ?? "",
    email: p?.email ?? "", website: p?.website ?? "",
    bank: { sharedWith: e.bankWith?.name ?? null, ...maskBank({ accountName: bank.bankAccountName, sortCode: bank.bankSortCode, accountNumber: bank.bankAccountNumber, iban: bank.bankIban }) },
  };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const no = await admin(); if (no) return no;
  const d = await load(Number((await params).id) || 0);
  return d ? NextResponse.json(d) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const no = await admin(); if (no) return no;
  const id = Number((await params).id) || 0;
  if (!(await prisma.entity.count({ where: { id } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const c = cleanDetails(await req.json().catch(() => ({})));
  if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
  const { documentAddress, phone, ...profile } = c.data;
  await prisma.$transaction([
    prisma.entity.update({ where: { id }, data: { address: documentAddress, phone } }),
    prisma.companyProfile.upsert({ where: { entityId: id }, create: { entityId: id, ...profile, phone }, update: { ...profile, phone } }),
  ]);
  return NextResponse.json(await load(id));
}
