// Finance › Projections stage 2 (13 Dec 2026): checks for a line's Sage code and part of the company.
import { bookOfEntity, nominalList } from "@/lib/nominalCodes";
import { projectionCompanies } from "@/lib/projectionsData";
import { codeFits, type Section } from "@/lib/projectionsCore";

/** entityId: the projection's company, whose Sage list the code must be on (13 Dec 2026: TWS has its own). */
export async function checkCode(section: Section, raw: unknown, entityId?: number | null): Promise<{ code: string } | { error: string }> {
  const code = String(raw ?? "").trim();
  const list = await nominalList(await bookOfEntity(entityId), true);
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

/** 13 Dec 2026: the other group company a line's money goes to or comes from (any other company with its own
 *  books in Projections; not this one or its parts). null takes it off. */
export async function checkOther(entityId: number, raw: unknown): Promise<{ other: number | null | undefined } | { error: string }> {
  if (raw === undefined) return { other: undefined };
  if (raw === null || raw === "") return { other: null };
  const id = Number(raw);
  const others = (await projectionCompanies()).filter(c => c.id !== entityId);
  if (!others.some(c => c.id === id)) return { error: "Choose another company in the group" };
  return { other: id };
}

// ── stage 4 (13 Dec 2026): checking a staff plan row sent from the page ──
export type StaffData = { role?: string; name?: string | null; entityId?: number | null; company?: string | null; office?: string | null; salary?: number; director?: boolean; months?: string; niOverride?: number | null; pensionOverride?: number | null; reviewedSalary?: number | null };

/** `full` = adding (role and salary needed). Employers can be any company or part in the Hub. */
export async function checkStaff(b: Record<string, unknown>, full: boolean): Promise<{ data: StaffData } | { error: string }> {
  const data: StaffData = {};
  const pay = (v: unknown) => { const n = Number(v); return v !== null && v !== "" && Number.isFinite(n) && n >= 0 && n <= 1e7 ? Math.round(n * 100) / 100 : null; };
  if (full || b.role !== undefined) {
    const role = String(b.role ?? "").trim().slice(0, 200);
    if (!role) return { error: "Give the role" };
    data.role = role;
  }
  if (b.name !== undefined) data.name = String(b.name ?? "").trim().slice(0, 200) || null;
  if (b.office !== undefined) data.office = String(b.office ?? "").trim().slice(0, 200) || null;
  if (full || b.salary !== undefined) {
    const n = pay(b.salary);
    if (n == null) return { error: "Give the yearly salary as £0 or more" };
    data.salary = n;
  }
  if (b.director !== undefined) data.director = b.director === true;
  if (b.months !== undefined) {
    if (!Array.isArray(b.months) || b.months.length !== 12 || b.months.some(m => typeof m !== "boolean")) return { error: "Tick the months they're paid (April to March)" };
    data.months = JSON.stringify(b.months);
  } else if (full) data.months = JSON.stringify(Array(12).fill(true));
  for (const k of ["niOverride", "pensionOverride", "reviewedSalary"] as const) {
    if (b[k] === undefined) continue;
    if (b[k] === null || b[k] === "") { data[k] = null; continue; }
    const n = pay(b[k]);
    if (n == null && k === "reviewedSalary") return { error: "Give their salary from 1 April as £0 or more (or leave it blank for the review %)" };
    if (n == null) return { error: k === "niOverride" ? "Give their NI for the year as £0 or more (or leave it blank to work it out)" : "Give their pension for the year as £0 or more (or leave it blank to work it out)" };
    data[k] = n;
  }
  if (b.entityId !== undefined) {
    if (b.entityId === null || b.entityId === "") data.entityId = null;
    else {
      const id = Number(b.entityId);
      const all = (await projectionCompanies()).flatMap(c => c.parts.map(p => ({ id: p.id, name: p.name })));
      const e = all.find(p => p.id === id);
      if (!e) return { error: "Choose the company that employs them" };
      data.entityId = id;
      data.company = e.name;
    }
  }
  return { data };
}
