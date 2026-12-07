// Replacing TeamTrack, stage 0 (7 Dec 2026): the crew pay-day rules, kept as settings an admin can change.
// The maths is in lib/crewCore.ts.
import { prisma } from "@/lib/prisma";
import { readPayRules, type PayRules } from "@/lib/crewCore";
import { readUplift, readSafe, type SafeRules } from "@/lib/crewPayRules";
import { cleanBriefing } from "@/lib/crewBriefingCore";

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

/** Crew's overnight uplift: £ an hour on top for hours worked 23:00 to 08:00 (Toby, 7 Dec 2026). 0 until set. */
export const UPLIFT_KEY = "crewOvernightUplift";
export async function overnightUplift(): Promise<number> {
  const s = await prisma.setting.findUnique({ where: { key: UPLIFT_KEY } });
  return readUplift(s?.value) ?? 0;
}
export async function saveOvernightUplift(n: number) {
  await prisma.setting.upsert({ where: { key: UPLIFT_KEY }, update: { value: String(n) }, create: { key: UPLIFT_KEY, value: String(n) } });
}

/** Safe-working settings: longest day, rest between shifts, and the unpaid break (7 Dec 2026). */
export const SAFE_KEY = "crewSafeWorking";
export async function safeRules(): Promise<SafeRules> {
  const s = await prisma.setting.findUnique({ where: { key: SAFE_KEY } });
  return readSafe(s?.value);
}
export async function saveSafeRules(r: SafeRules) {
  const value = JSON.stringify(r);
  await prisma.setting.upsert({ where: { key: SAFE_KEY }, update: { value }, create: { key: SAFE_KEY, value } });
}

/** The standard briefing crew sign before clocking in, every day (stage 5c). Empty until written. */
export const BRIEFING_KEY = "crewBriefing";
export async function standardBriefing(): Promise<string> {
  const s = await prisma.setting.findUnique({ where: { key: BRIEFING_KEY } });
  return cleanBriefing(s?.value);
}
export async function saveStandardBriefing(text: string) {
  const value = cleanBriefing(text);
  await prisma.setting.upsert({ where: { key: BRIEFING_KEY }, update: { value }, create: { key: BRIEFING_KEY, value } });
}
