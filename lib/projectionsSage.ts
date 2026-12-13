// Finance › Projections (13 Dec 2026): the year's uploaded Sage figures set against this version's P&L
// (lib/projectionsSageCore.ts does the sums), with the Sage code names. null when nothing's been uploaded.
import { bookOfEntity, nominalList } from "@/lib/nominalCodes";
import { sageCompare, type SageMonths } from "@/lib/projectionsSageCore";
import { accountsOf, gridOf, type LoadedVersion } from "@/lib/projectionsVersion";

type Stored = { file?: string; at?: string; by?: string | null; from?: string; to?: string; rows?: number; byCode?: SageMonths };

export async function sageFor(v: LoadedVersion, grid = gridOf(v)) {
  let s: Stored = {};
  try { s = JSON.parse(v.projection.sageActuals || "{}") as Stored; } catch { /* nothing kept */ }
  if (!s.byCode || !s.to) return null;
  const { pl } = await accountsOf(v, grid);
  const cmp = sageCompare(pl.all, { byCode: s.byCode, to: s.to }, v.projection.yearEnd.toISOString().slice(0, 10));
  const names = new Map((await nominalList(await bookOfEntity(v.projection.entityId), true)).map(n => [n.code, n.name]));
  return {
    file: s.file ?? "Sage export", at: s.at ?? null, by: s.by ?? null, from: s.from ?? null, to: s.to, transactions: s.rows ?? 0,
    ...cmp, rows: cmp.rows.map(r => ({ ...r, name: names.get(r.code) ?? null })),
  };
}
export type SageView = NonNullable<Awaited<ReturnType<typeof sageFor>>>;
