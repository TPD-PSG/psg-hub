// Finance › Projections stage 5 (13 Dec 2026): gathering what the Hub knows for a version (Cash flow's
// money due in and out, the weighted pipeline, the bank balances) — the rules are in projectionsHubCore.
import { prisma } from "@/lib/prisma";
import { cashFlowLines } from "@/lib/cashFlowData";
import { isOpen, weightPct } from "@/lib/bdPipeline";
import { projectionCompanies } from "@/lib/projectionsData";
import { bankCheck, hubSources, pipelineFlows } from "@/lib/projectionsHubCore";
import { londonToday } from "@/lib/today";

export async function hubFiguresFor(v: { projection: { entityId: number }; }, dates: string[], opening: number[], today = londonToday()) {
  const company = (await projectionCompanies()).find(c => c.id === v.projection.entityId);
  const members = company ? company.parts.map(p => p.id) : [v.projection.entityId];
  if (!dates.length) return { sources: [], from: null, unassigned: 0, parts: company?.parts ?? [], bank: { nearStart: null, now: null } };
  const last = new Date(new Date(`${dates[dates.length - 1]}T00:00:00Z`).getTime() + 6 * 86400e3).toISOString().slice(0, 10);
  const [flows, deals, balances] = await Promise.all([
    today <= last ? cashFlowLines({ to: last }) : Promise.resolve([]),
    prisma.opportunity.findMany({ where: { closeDate: { not: null }, value: { gt: 0 } }, select: { title: true, value: true, stage: true, probability: true, closeDate: true, entityId: true } }),
    prisma.bankBalance.findMany({ where: { entityId: { in: members } }, select: { amount: true, asOf: true } }),
  ]);
  const pipeline = pipelineFlows(deals.filter(d => isOpen(d.stage)).map(d => ({ title: d.title, value: d.value, weight: weightPct(d), closeDate: d.closeDate!.toISOString().slice(0, 10), entityId: d.entityId })));
  const { sources, from, unassigned } = hubSources([...flows, ...pipeline], dates, today, members);
  const bank = bankCheck(balances.map(b => ({ amount: b.amount, asOf: b.asOf.toISOString().slice(0, 10) })), dates, opening, today);
  return { sources, from, unassigned, parts: company?.parts ?? [], bank };
}
