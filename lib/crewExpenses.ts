// Crew expenses (6 Dec 2026): the Hub's two rates, kept as settings an admin can change (Crew
// expenses page): pence a mile, and the recharge percentage added for the client.
import { prisma } from "@/lib/prisma";
import { DEFAULT_MILE_RATE, DEFAULT_RECHARGE_PCT } from "@/lib/crewExpensesCore";

export const RATE_KEYS = { mile: "crewExpenseMileRate", recharge: "crewExpenseRechargePct" } as const;

export async function expenseRates() {
  const rows = await prisma.setting.findMany({ where: { key: { in: [RATE_KEYS.mile, RATE_KEYS.recharge] } } });
  const get = (k: string, d: number) => { const n = Number(rows.find(r => r.key === k)?.value); return Number.isFinite(n) && n >= 0 ? n : d; };
  return { mileRate: get(RATE_KEYS.mile, DEFAULT_MILE_RATE), rechargePct: get(RATE_KEYS.recharge, DEFAULT_RECHARGE_PCT) };
}
