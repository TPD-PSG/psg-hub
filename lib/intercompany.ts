// Inter-company charges (11 Dec 2026): settings and rules in the database. Plain rules are in
// intercompanyCore.ts; the plan is docs/INTERCOMPANY_PLAN.md.
import { prisma } from "@/lib/prisma";
import { changeText, idList, readRule, type Co, type RuleInput } from "@/lib/intercompanyCore";

export type IcSettingsOut = {
  psgEntityId: number | null; twsEntityId: number | null; psgApprovers: number[]; twsApprovers: number[];
  financeUserId: number | null; payByDays: number; noCompanyIsPsg: boolean;
  // stage 7 of Apps development: Ticketnest Ltd, the third company
  tknEntityId: number | null; tknApprovers: number[];
};

/** Who approves for a company of a pair: PSG's, TWS's or Ticketnest Ltd's named approvers. */
export const approversFor = (s: IcSettingsOut, c: Co) => (c === "PSG" ? s.psgApprovers : c === "TWS" ? s.twsApprovers : s.tknApprovers);

/** The settings row, made the first time it's read with PSG and TWS guessed from the company names. */
export async function icSettings(): Promise<IcSettingsOut> {
  let s = await prisma.icSettings.findUnique({ where: { id: 1 } });
  if (!s) {
    const ents = await prisma.entity.findMany({ where: { archived: false }, select: { id: true, name: true, shortName: true } });
    const find = (re: RegExp, short: string) => ents.find(e => e.shortName?.toUpperCase() === short || re.test(e.name))?.id ?? null;
    s = await prisma.icSettings.upsert({
      where: { id: 1 }, update: {},
      create: { id: 1, psgEntityId: find(/^production solutions group/i, "PSG"), twsEntityId: find(/workshop stoke/i, "TWS"), tknEntityId: find(/ticketnest/i, "TKN") },
    });
  }
  return {
    psgEntityId: s.psgEntityId, twsEntityId: s.twsEntityId, psgApprovers: idList(s.psgApprovers), twsApprovers: idList(s.twsApprovers),
    financeUserId: s.financeUserId, payByDays: s.payByDays, noCompanyIsPsg: s.noCompanyIsPsg,
    tknEntityId: s.tknEntityId, tknApprovers: idList(s.tknApprovers),
  };
}

async function who(userId: number) {
  return (await prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } })) ?? null;
}
const nameOf = (u: { name: string | null; email: string } | null) => u?.name || u?.email || null;

/** Names for the change log: a supplier's and a brand's, by id. */
async function namers() {
  const [sups, brands] = await Promise.all([
    prisma.supplier.findMany({ select: { id: true, name: true } }),
    prisma.marketingBrand.findMany({ select: { id: true, name: true } }),
  ]);
  const s = new Map(sups.map(x => [x.id, x.name])), b = new Map(brands.map(x => [x.id, x.name]));
  return { supplier: (id: number | null | undefined) => (id == null ? "none" : s.get(id) ?? `#${id}`), brand: (id: number | null | undefined) => (id == null ? "none" : b.get(id) ?? `#${id}`) };
}

const pick = (r: RuleInput & Record<string, unknown>): RuleInput => ({
  kind: r.kind, name: r.name, detail: r.detail, from: r.from, partner: r.partner, appKey: r.appKey, amount: r.amount, percent: r.percent, supplierId: r.supplierId,
  matchText: r.matchText, brandId: r.brandId, vatRate: r.vatRate, salesNominal: r.salesNominal, purchaseNominal: r.purchaseNominal,
});

export async function createRule(body: Record<string, unknown>, userId: number) {
  const r = readRule(body);
  if ("error" in r) return r;
  const last = await prisma.icRule.aggregate({ _max: { sortOrder: true } });
  const by = await who(userId);
  const rule = await prisma.icRule.create({
    data: { ...r, sortOrder: (last._max.sortOrder ?? 0) + 1, changes: { create: { byId: userId, byName: nameOf(by), text: "Added" } } },
  });
  return { rule };
}

export async function updateRule(id: number, body: Record<string, unknown>, userId: number) {
  const had = await prisma.icRule.findUnique({ where: { id } });
  if (!had || had.archived) return { error: "That rule isn't there any more", status: 404 };
  const before = pick(had as unknown as RuleInput & Record<string, unknown>);
  // the kind never changes: a different kind of charge is a new rule
  const r = readRule({ ...body, kind: had.kind }, before);
  if ("error" in r) return r;
  const text = changeText(before, r, await namers());
  if (!text) return { rule: had };
  const by = await who(userId);
  const rule = await prisma.icRule.update({ where: { id }, data: { ...r, changes: { create: { byId: userId, byName: nameOf(by), text } } } });
  return { rule };
}

/** Removing a rule keeps it, so months already drafted still say where their lines came from. */
export async function removeRule(id: number, userId: number) {
  const had = await prisma.icRule.findUnique({ where: { id } });
  if (!had || had.archived) return { error: "That rule isn't there any more", status: 404 };
  const by = await who(userId);
  await prisma.icRule.update({ where: { id }, data: { archived: true, changes: { create: { byId: userId, byName: nameOf(by), text: "Removed" } } } });
  return { ok: true };
}

/** Saves the settings (admins only, checked by the route), logging what changed. */
export async function saveSettings(b: Record<string, unknown>, userId: number) {
  const cur = await icSettings();
  const next = { ...cur };
  const ent = (v: unknown) => (v === null || v === "" ? null : Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : undefined);
  if (b.psgEntityId !== undefined) { const v = ent(b.psgEntityId); if (v === undefined) return { error: "Pick PSG's company" }; next.psgEntityId = v; }
  if (b.twsEntityId !== undefined) { const v = ent(b.twsEntityId); if (v === undefined) return { error: "Pick TWS's company" }; next.twsEntityId = v; }
  if (b.tknEntityId !== undefined) { const v = ent(b.tknEntityId); if (v === undefined) return { error: "Pick Ticketnest Ltd's company" }; next.tknEntityId = v; }
  if (next.psgEntityId && next.psgEntityId === next.twsEntityId) return { error: "PSG and TWS must be different companies" };
  const set3 = [next.psgEntityId, next.twsEntityId, next.tknEntityId].filter(Boolean);
  if (new Set(set3).size !== set3.length) return { error: "PSG, TWS and Ticketnest Ltd must be different companies" };
  if (b.psgApprovers !== undefined) next.psgApprovers = idList(b.psgApprovers);
  if (b.twsApprovers !== undefined) next.twsApprovers = idList(b.twsApprovers);
  if (b.tknApprovers !== undefined) next.tknApprovers = idList(b.tknApprovers);
  if (b.financeUserId !== undefined) { const v = ent(b.financeUserId); if (v === undefined) return { error: "Pick the finance person" }; next.financeUserId = v; }
  if (b.payByDays !== undefined) {
    const d = Number(b.payByDays);
    if (!Number.isInteger(d) || d < 0 || d > 120) return { error: "Pay-by days must be a whole number from 0 to 120" };
    next.payByDays = d;
  }
  if (b.noCompanyIsPsg !== undefined) next.noCompanyIsPsg = b.noCompanyIsPsg === true;
  // every user picked must be a Hub staff login
  const ids = [...new Set([...next.psgApprovers, ...next.twsApprovers, ...next.tknApprovers, ...(next.financeUserId ? [next.financeUserId] : [])])];
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true, role: true } });
  const uname = new Map(users.map(u => [u.id, u.name || u.email]));
  if (users.some(u => u.role !== "admin" && u.role !== "member") || users.length !== new Set(ids).size) return { error: "Only Hub staff logins can approve or get the task" };
  const ents = await prisma.entity.findMany({ where: { id: { in: [next.psgEntityId, next.twsEntityId, next.tknEntityId].filter((x): x is number => !!x) } }, select: { id: true, name: true } });
  const ename = (id: number | null) => (id == null ? "none" : ents.find(e => e.id === id)?.name ?? `#${id}`);
  const list = (ids: number[]) => (ids.length ? ids.map(i => uname.get(i) ?? `#${i}`).join(", ") : "nobody");
  const parts: string[] = [];
  if (cur.psgEntityId !== next.psgEntityId) parts.push(`PSG is ${ename(next.psgEntityId)}`);
  if (cur.twsEntityId !== next.twsEntityId) parts.push(`TWS is ${ename(next.twsEntityId)}`);
  if (cur.tknEntityId !== next.tknEntityId) parts.push(`Ticketnest Ltd is ${ename(next.tknEntityId)}`);
  if (cur.psgApprovers.join() !== next.psgApprovers.join()) parts.push(`PSG approvers: ${list(next.psgApprovers)}`);
  if (cur.twsApprovers.join() !== next.twsApprovers.join()) parts.push(`TWS approvers: ${list(next.twsApprovers)}`);
  if (cur.tknApprovers.join() !== next.tknApprovers.join()) parts.push(`Ticketnest Ltd approvers: ${list(next.tknApprovers)}`);
  if (cur.financeUserId !== next.financeUserId) parts.push(`finance task to ${next.financeUserId ? uname.get(next.financeUserId) : "nobody"}`);
  if (cur.payByDays !== next.payByDays) parts.push(`pay by ${cur.payByDays} → ${next.payByDays} days`);
  if (cur.noCompanyIsPsg !== next.noCompanyIsPsg) parts.push(next.noCompanyIsPsg ? "bills with no company count as PSG's" : "bills with no company are left out");
  if (!parts.length) return { settings: cur };
  const by = await who(userId);
  await prisma.$transaction([
    prisma.icSettings.update({
      where: { id: 1 },
      data: { psgEntityId: next.psgEntityId, twsEntityId: next.twsEntityId, tknEntityId: next.tknEntityId, psgApprovers: JSON.stringify(next.psgApprovers), twsApprovers: JSON.stringify(next.twsApprovers), tknApprovers: JSON.stringify(next.tknApprovers), financeUserId: next.financeUserId, payByDays: next.payByDays, noCompanyIsPsg: next.noCompanyIsPsg },
    }),
    prisma.icRuleChange.create({ data: { ruleId: null, byId: userId, byName: nameOf(by), text: `Settings: ${parts.join("; ")}` } }),
  ]);
  return { settings: next };
}

/** Everything the Rules page shows. */
export async function rulesPage() {
  const [settings, rules, changes, entities, users, suppliers, brands, apps] = await Promise.all([
    icSettings(),
    prisma.icRule.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    prisma.icRuleChange.findMany({ orderBy: { at: "desc" }, take: 60, include: { rule: { select: { name: true } } } }),
    prisma.entity.findMany({ where: { archived: false }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, shortName: true } }),
    prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, email: { not: { endsWith: "@example.test" } } }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true, role: true } }),
    prisma.supplier.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.marketingBrand.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    prisma.devApp.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { key: true, name: true, company: true } }),
  ]);
  return {
    settings, rules,
    changes: changes.map(c => ({ id: c.id, at: c.at, by: c.byName, rule: c.rule?.name ?? null, text: c.text })),
    entities, users: users.map(u => ({ id: u.id, name: u.name || u.email, admin: u.role === "admin" })), suppliers, brands, apps,
  };
}
