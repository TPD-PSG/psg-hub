// Replacing TeamTrack, stage 0 (7 Dec 2026): the crew pay-day rules, kept as settings an admin can change.
// The maths is in lib/crewCore.ts.
import { prisma } from "@/lib/prisma";
import { readPayRules, type PayRules } from "@/lib/crewCore";

export const PAY_KEYS = { cutoffDay: "crewPayCutoffDay", bankHoliday: "crewPayBankHoliday" } as const;

export async function payRules(): Promise<PayRules> {
  const rows = await prisma.setting.findMany({ where: { key: { in: Object.values(PAY_KEYS) } } });
  const get = (k: string) => rows.find(r => r.key === k)?.value;
  return readPayRules({ cutoffDay: get(PAY_KEYS.cutoffDay), bankHoliday: get(PAY_KEYS.bankHoliday) });
}

export async function savePayRules(rules: PayRules) {
  for (const [key, value] of [[PAY_KEYS.cutoffDay, String(rules.cutoffDay)], [PAY_KEYS.bankHoliday, rules.bankHoliday]] as const) {
    await prisma.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
  }
}
