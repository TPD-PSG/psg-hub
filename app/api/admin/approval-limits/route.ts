// Approval limits (13 Dec 2026), admins only. GET: everyone who could approve money (admins and staff with
// Finance), with their limit and whether they can pay alone. PUT { payAlone: number[], limits: { [userId]: number | null }, ownerLimit }.
// Every change is kept (the last 30, shown on the page) and the other admins are told.
import { NextRequest, NextResponse } from "next/server";
import { audit } from "@/lib/audit";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import { KEYS, loadRules } from "@/lib/approvalLimits";
import { paysAlone, money } from "@/lib/approvalLimitsCore";
import { notify } from "@/lib/clientPortal";

async function admin() {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (u.role !== "admin") return { error: NextResponse.json({ error: "Admins only" }, { status: 403 }) };
  return { userId: Number(u.id) };
}

async function people() {
  const users = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, name: true, role: true, permissions: true }, orderBy: { name: "asc" } });
  return users.filter(u => u.role === "admin" || canAccess(parsePerms(u.permissions), "finance", u.role)).map(u => {
    const p = parsePerms(u.permissions);
    return { id: u.id, name: u.name ?? `#${u.id}`, admin: u.role === "admin", viewOnly: u.role !== "admin" && !!p.financeViewOnly };
  });
}

const LOG_KEY = "finance.approvalLimitsLog";
async function history(): Promise<{ at: string; by: string; what: string }[]> {
  try { const v = JSON.parse((await prisma.setting.findUnique({ where: { key: LOG_KEY } }))?.value ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}

async function view() {
  const rules = await loadRules();
  const list = await people();
  return {
    listSet: rules.payAlone !== null, ownerLimit: rules.ownerLimit, history: (await history()).slice(0, 10),
    people: list.map(p => ({ ...p, payAlone: paysAlone(rules, { id: p.id, role: p.admin ? "admin" : "member" }), limit: rules.limits[String(p.id)] ?? null })),
  };
}

export async function GET() {
  const a = await admin();
  if ("error" in a) return a.error;
  return NextResponse.json(await view());
}

export async function PUT(req: NextRequest) {
  const a = await admin();
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const list = await people();
  const ids = new Set(list.map(p => p.id));
  const payAlone = (Array.isArray(b.payAlone) ? b.payAlone : []).map(Number).filter(n => ids.has(n));
  if (!payAlone.length) return NextResponse.json({ error: "Someone has to be able to pay alone, or no money can ever move" }, { status: 400 });
  const limits: Record<string, number> = {};
  if (b.limits && typeof b.limits === "object") {
    for (const [k, v] of Object.entries(b.limits as Record<string, unknown>)) {
      if (!ids.has(Number(k)) || v === null || v === "" || v === undefined) continue;
      const n = Number(v);
      if (!isFinite(n) || n < 0 || n > 10_000_000) return NextResponse.json({ error: "A limit is an amount in pounds" }, { status: 400 });
      limits[k] = Math.round(n * 100) / 100;
    }
  }
  const owner = Number(b.ownerLimit);
  if (!isFinite(owner) || owner < 0 || owner > 10_000_000) return NextResponse.json({ error: "The budget-owner limit is an amount in pounds" }, { status: 400 });
  const before = await loadRules();
  const put = (key: string, value: string) => prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  await Promise.all([put(KEYS.payAlone, JSON.stringify([...new Set(payAlone)])), put(KEYS.limits, JSON.stringify(limits)), put(KEYS.ownerLimit, String(Math.round(owner * 100) / 100))]);

  // Say what changed, in words, to the other admins
  const name = (id: number) => list.find(p => p.id === id)?.name ?? `#${id}`;
  const was = (id: number) => paysAlone(before, { id, role: list.find(p => p.id === id)?.admin ? "admin" : "member" });
  const lines: string[] = [];
  for (const p of list) {
    const nowAlone = payAlone.includes(p.id);
    if (nowAlone !== was(p.id)) lines.push(`${p.name} ${nowAlone ? "can now pay alone" : "can no longer pay alone"}`);
    const l0 = before.limits[String(p.id)], l1 = limits[String(p.id)];
    if (l0 !== l1) lines.push(`${p.name}: limit ${l0 === undefined ? "not set" : money(l0)} → ${l1 === undefined ? "not set" : money(l1)}`);
  }
  if (before.ownerLimit !== owner) lines.push(`Budget owners: ${money(before.ownerLimit)} → ${money(owner)}`);
  if (lines.length) {
    const admins = (await prisma.user.findMany({ where: { role: "admin", deactivatedAt: null, id: { not: a.userId } }, select: { id: true } })).map(x => x.id);
    await notify(admins, { title: `${name(a.userId)} changed the approval limits`, body: lines.join(". "), link: "/admin/settings", kind: "supplier_bank_changed" }).catch(() => {});
    const log = await history();
    await put(LOG_KEY, JSON.stringify([{ at: new Date().toISOString(), by: name(a.userId), what: lines.join("; ").slice(0, 1000) }, ...log].slice(0, 30)));
    await audit({ area: "limits", action: "approval limits changed", targetType: "user", label: "Approval limits", detail: lines.join("; ") });
  }
  return NextResponse.json(await view());
}
