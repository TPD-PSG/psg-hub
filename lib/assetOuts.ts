// Assets stage 8 (15 Dec 2026): company kit scanned out to a show (or another site) and back at the
// get-out. Shown on the show's Close-down; anything not back by its get-out goes to the show's PM (its
// team on the Hub, else whoever sent it out) in Waiting on you.
import { prisma } from "@/lib/prisma";
import { londonToday } from "@/lib/today";
import { onRegister } from "@/lib/assetsCore";
import { logEvent, type AssetViewer } from "@/lib/assetsServer";
import { OutInputError, outOverdue, parseNumbers, parseOutTarget } from "@/lib/assetOutsCore";

type Result = { number: string; ok: boolean; name?: string; message: string };
const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });

async function byNumber(n: string) {
  return prisma.asset.findUnique({ where: { number: n }, select: { id: true, number: true, name: true, status: true, issues: { where: { returnedAt: null }, select: { personName: true } }, outs: { where: { backAt: null }, select: { id: true, site: true, production: { select: { name: true } } } } } });
}

/** Scan kit out: { numbers, productionId | site, dueBack }. Each number gets its own answer. */
export async function sendOut(b: Record<string, unknown>, v: AssetViewer): Promise<{ results: Result[]; where: string }> {
  const t = parseOutTarget(b);
  const numbers = parseNumbers(b.numbers);
  if (!numbers.length) throw new OutInputError("Scan or type an asset number");
  let where = t.site ?? "";
  let dueBack = t.dueBack;
  if (t.productionId) {
    const p = await prisma.production.findUnique({ where: { id: t.productionId }, select: { name: true, endDate: true, archived: true } });
    if (!p || p.archived) throw new OutInputError("That show isn't on the Hub (or it's archived)");
    where = p.name;
    dueBack ??= p.endDate;
  }
  const results: Result[] = [];
  for (const n of numbers) {
    const a = await byNumber(n);
    if (!a) { results.push({ number: n, ok: false, message: "No asset with that number" }); continue; }
    const why = !onRegister(a.status) || a.status === "lost" ? `it's ${a.status === "lost" ? "lost or stolen" : a.status === "moved" ? "moved to Kit and stock" : "disposed of"}`
      : a.status === "repair" ? "it's in repair"
      : a.issues.length ? `${a.issues[0].personName} has it: mark it back first`
      : a.outs.length ? `it's already out on ${a.outs[0].production?.name ?? a.outs[0].site}` : null;
    if (why) { results.push({ number: a.number, ok: false, name: a.name, message: `Not sent: ${why}` }); continue; }
    await prisma.assetOut.create({ data: { assetId: a.id, productionId: t.productionId, site: t.site, dueBack, outById: v.userId, outByName: v.name } });
    await prisma.asset.update({ where: { id: a.id }, data: { status: "in_use" } });
    await logEvent(a.id, "out", `Out to ${where}${dueBack ? `, due back ${fmt(dueBack)}` : ""}`, v);
    results.push({ number: a.number, ok: true, name: a.name, message: `Out to ${where}` });
  }
  return { results, where };
}

/** Scan kit back at the get-out: { numbers, notes }. */
export async function bringBack(b: Record<string, unknown>, v: AssetViewer): Promise<{ results: Result[] }> {
  const numbers = parseNumbers(b.numbers);
  if (!numbers.length) throw new OutInputError("Scan or type an asset number");
  const notes = typeof b.notes === "string" ? b.notes.trim().slice(0, 500) || null : null;
  const results: Result[] = [];
  for (const n of numbers) {
    const a = await byNumber(n);
    if (!a) { results.push({ number: n, ok: false, message: "No asset with that number" }); continue; }
    const o = a.outs[0];
    if (!o) { results.push({ number: a.number, ok: false, name: a.name, message: "It wasn't down as out" }); continue; }
    await prisma.assetOut.update({ where: { id: o.id }, data: { backAt: new Date(), backById: v.userId, backByName: v.name, backNotes: notes } });
    await prisma.asset.update({ where: { id: a.id }, data: { status: "spare" } });
    await logEvent(a.id, "back", `Back from ${o.production?.name ?? o.site}${notes ? `: ${notes}` : ""}`, v);
    results.push({ number: a.number, ok: true, name: a.name, message: `Back from ${o.production?.name ?? o.site}` });
  }
  return { results };
}

/** Everything out now, or on one show (back too, when asked), with the overdue ones marked. */
export async function outList(opts: { productionId?: number; withBack?: boolean } = {}) {
  const today = londonToday();
  const rows = await prisma.assetOut.findMany({
    where: { ...(opts.productionId ? { productionId: opts.productionId } : {}), ...(opts.withBack ? {} : { backAt: null }) },
    orderBy: [{ backAt: "asc" }, { dueBack: "asc" }, { id: "asc" }],
    select: { id: true, site: true, outAt: true, outByName: true, dueBack: true, backAt: true, backByName: true, backNotes: true, production: { select: { id: true, name: true } }, asset: { select: { id: true, number: true, name: true, type: true } } },
  });
  return rows.map(r => ({ ...r, where: r.production?.name ?? r.site ?? "", overdue: !r.backAt && outOverdue(r.dueBack, today) }));
}

/** Waiting on you: kit not back after its get-out, to the show's team (else whoever sent it out). */
export async function outsWaitingFor(userId: number) {
  const today = londonToday();
  const rows = await prisma.assetOut.findMany({
    where: { backAt: null, dueBack: { not: null } },
    select: { outAt: true, outById: true, outByName: true, dueBack: true, site: true, productionId: true, production: { select: { name: true, team: { select: { userId: true } } } }, asset: { select: { number: true, name: true } } },
  });
  return rows.filter(r => outOverdue(r.dueBack, today)).filter(r => {
    const team = r.production?.team.map(t => t.userId) ?? [];
    return team.length ? team.includes(userId) : r.outById === userId;
  }).map(r => ({
    text: `Not back from ${r.production?.name ?? r.site}: ${r.asset.number} ${r.asset.name}`,
    detail: `Due back at the get-out on ${fmt(r.dueBack!)} · sent out by ${r.outByName ?? "someone"}. Scan it back, or report it lost.`,
    href: r.productionId ? `/assets/out?show=${r.productionId}` : "/assets/out",
    at: r.dueBack!.toISOString(),
  }));
}

export const openOutCount = (productionId: number) => prisma.assetOut.count({ where: { productionId, backAt: null } });
