// Finance › Projections stage 2 (13 Dec 2026): checks for a line's Sage code and part of the company.
import { nominalList } from "@/lib/nominalCodes";
import { projectionCompanies } from "@/lib/projectionsData";
import { codeFits, type Section } from "@/lib/projectionsCore";

export async function checkCode(section: Section, raw: unknown): Promise<{ code: string } | { error: string }> {
  const code = String(raw ?? "").trim();
  const list = await nominalList(true);
  if (!list.some(n => n.code === code)) return { error: "Choose a Sage code from the list" };
  if (!codeFits(section, code)) return { error: `${code} doesn't suit this section: choose another Sage code` };
  return { code };
}

/** null = no part (the company itself); undefined = not sent. */
export async function checkPart(entityId: number, raw: unknown): Promise<{ part: number | null | undefined } | { error: string }> {
  if (raw === undefined) return { part: undefined };
  if (raw === null || raw === "") return { part: null };
  const id = Number(raw);
  const parts = (await projectionCompanies()).find(c => c.id === entityId)?.parts ?? [];
  if (!parts.some(p => p.id === id)) return { error: "Choose a part of this company" };
  return { part: id };
}
