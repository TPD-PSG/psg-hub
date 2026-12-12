// Repeating invoices (13 Dec 2026): checking what Finance typed, shared by create and edit.
import { prisma } from "@/lib/prisma";
import { cleanLines } from "@/lib/salesInvoiceCore";
import { toDate } from "@/lib/parse";
import { isEvery } from "@/lib/recurringCore";

export async function recurringFields(b: Record<string, unknown>, partial: boolean) {
  const out: Record<string, unknown> = {};
  if (!partial || b.clientId !== undefined) {
    const c = Number(b.clientId) > 0 ? await prisma.client.findUnique({ where: { id: Number(b.clientId) }, select: { id: true } }) : null;
    if (!c) return { error: "Pick the client" };
    out.clientId = c.id;
  }
  if (!partial || b.description !== undefined) {
    const d = typeof b.description === "string" ? b.description.trim().slice(0, 300) : "";
    if (!d) return { error: "Add a description" };
    out.description = d;
  }
  if (!partial || b.lines !== undefined) {
    const lines = cleanLines(b.lines);
    if ("error" in lines) return { error: lines.error };
    if (!lines.length) return { error: "Add at least one line" };
    out.lines = JSON.stringify(lines);
  }
  if (!partial || b.every !== undefined) {
    if (!isEvery(b.every)) return { error: "Say how often" };
    out.every = b.every;
  }
  if (!partial || b.nextDate !== undefined) {
    const d = toDate(b.nextDate);
    if (!d) return { error: "Say when the next one is made" };
    out.nextDate = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    out.dayOfMonth = d.getUTCDate(); // kept, so the 31st stays the 31st after a short month
  }
  if (b.endDate !== undefined) out.endDate = b.endDate ? toDate(b.endDate) : null;
  for (const k of ["reference", "production", "notes"] as const) if (b[k] !== undefined) out[k] = typeof b[k] === "string" && (b[k] as string).trim() ? (b[k] as string).trim().slice(0, 300) : null;
  if (b.entityId !== undefined) out.entityId = Number(b.entityId) > 0 ? Number(b.entityId) : null;
  if (b.active !== undefined) out.active = !!b.active;
  if (out.endDate && out.nextDate && (out.endDate as Date) < (out.nextDate as Date)) return { error: "The end date is before the next one" };
  return { data: out };
}
