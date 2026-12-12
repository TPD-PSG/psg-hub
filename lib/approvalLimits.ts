// Approval limits (13 Dec 2026): the saved rules, and who can approve an amount. See approvalLimitsCore.ts.
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import { limitOf, paysAlone, rulesFrom, type Person, type Rules } from "./approvalLimitsCore.ts";

export const KEYS = { payAlone: "finance.payAlone", limits: "finance.approvalLimits", ownerLimit: "finance.ownerLimit" } as const;

export async function loadRules(): Promise<Rules> {
  const rows = await prisma.setting.findMany({ where: { key: { in: Object.values(KEYS) } } });
  const get = (k: string) => rows.find(r => r.key === k)?.value ?? null;
  return rulesFrom({ payAlone: get(KEYS.payAlone), limits: get(KEYS.limits), ownerLimit: get(KEYS.ownerLimit) });
}

export async function canPayAlone(p: Person) { return paysAlone(await loadRules(), p); }

/** Staff with full Finance (admins included) whose limit covers `amount`, leaving some out. */
export async function approversFor(amount: number, leaveOut: (number | null | undefined)[] = []) {
  const [rules, users] = await Promise.all([
    loadRules(),
    prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, role: true, permissions: true } }),
  ]);
  const skip = new Set(leaveOut.filter((x): x is number => !!x));
  return users.filter(u => {
    if (skip.has(u.id)) return false;
    const p = parsePerms(u.permissions);
    if (u.role !== "admin" && (!canAccess(p, "finance", u.role) || p.financeViewOnly)) return false;
    return limitOf(rules, u) >= amount - 0.004;
  }).map(u => u.id);
}
