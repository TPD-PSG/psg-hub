// Audit log (14 Dec 2026, roadmap quick win): who changed what in the parts that matter most. Writing an entry
// never stops the change it records: a failure is logged and ignored.
import type { Session } from "next-auth";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";

export type AuditArea = "users" | "limits" | "companies" | "budget" | "productions" | "privacy" | "assets";

export type AuditInput = {
  area: AuditArea;
  action: string;
  targetType: "user" | "entity" | "budgetLine" | "production" | "person" | "asset";
  targetId?: number | null;
  label: string;
  detail?: string | null;
  productionId?: number | null;
};

/** Record a change, by the signed-in person (or the session given). */
export async function audit(entry: AuditInput, session?: Session | null) {
  try {
    const s = session === undefined ? await auth() : session;
    const u = s?.user as { id?: string; name?: string | null; email?: string | null } | undefined;
    const byId = u?.id ? Number(u.id) : null;
    await prisma.auditEntry.create({
      data: {
        byId: Number.isInteger(byId) ? byId : null,
        byName: (u?.name || u?.email || "Someone").slice(0, 120),
        area: entry.area,
        action: entry.action.slice(0, 80),
        targetType: entry.targetType,
        targetId: entry.targetId ?? null,
        label: entry.label.slice(0, 200),
        detail: entry.detail ? entry.detail.slice(0, 2000) : null,
        productionId: entry.productionId ?? null,
      },
    });
  } catch (e) {
    console.error("[audit]", e instanceof Error ? e.message : e);
  }
}

export { describeChanges, permissionChanges } from "@/lib/auditCore";
