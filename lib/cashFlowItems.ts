// Cash flow: checking a regular item from a form (create = every field needed; else only those sent).
import { prisma } from "@/lib/prisma";
import { money, toDate } from "@/lib/parse";

export const EVERY = ["once", "week", "month", "quarter"] as const;

export async function itemData(b: Record<string, unknown>, create: boolean): Promise<{ data: Record<string, unknown> } | { error: string }> {
  const data: Record<string, unknown> = {};
  const has = (k: string) => create || k in b;
  if (has("entityId")) {
    const id = Number(b.entityId);
    if (!Number.isInteger(id) || !(await prisma.entity.count({ where: { id } }))) return { error: "Choose the company" };
    data.entityId = id;
  }
  if (has("label")) {
    const l = typeof b.label === "string" ? b.label.trim() : "";
    if (!l) return { error: "Say what it is, e.g. Wages or Rent" };
    data.label = l.slice(0, 120);
  }
  if (has("direction")) {
    if (b.direction !== "in" && b.direction !== "out") return { error: "Is it money in or out?" };
    data.direction = b.direction;
  }
  if (has("amount")) {
    const a = money(b.amount);
    if (a == null || a <= 0) return { error: "Put in the amount" };
    data.amount = a;
  }
  if (has("every")) {
    if (!EVERY.includes(b.every as (typeof EVERY)[number])) return { error: "How often: once, weekly, monthly or quarterly" };
    data.every = b.every;
  }
  if (has("startDate")) {
    const d = typeof b.startDate === "string" ? toDate(b.startDate) : null;
    if (!d) return { error: "When is the first one?" };
    data.startDate = d;
  }
  if ("endDate" in b) {
    const d = typeof b.endDate === "string" && b.endDate ? toDate(b.endDate) : null;
    if (b.endDate && !d) return { error: "That end date isn't a date" };
    data.endDate = d;
  }
  if (data.startDate && data.endDate && (data.endDate as Date) < (data.startDate as Date)) return { error: "It can't end before it starts" };
  return { data };
}
