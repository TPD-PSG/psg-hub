// Assets (15 Dec 2026): bulk import from a spreadsheet. { name, dataUrl, companyId?, save? }: without
// save it only reads the sheet and shows what would come in; with save it adds the good rows.
import { NextRequest, NextResponse } from "next/server";
import { readImport } from "@/lib/assetsCore";
import { readSheet } from "@/lib/assetsImport";
import { assetCompanies, assetViewer, importAssets, inputError } from "@/lib/assetsServer";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const b = (await req.json().catch(() => ({}))) as { name?: unknown; dataUrl?: unknown; companyId?: unknown; save?: unknown };
  const m = typeof b.dataUrl === "string" ? /^data:[^;]*;base64,([\s\S]+)$/.exec(b.dataUrl) : null;
  if (!m) return NextResponse.json({ error: "Pick a spreadsheet (.xlsx or .csv)" }, { status: 400 });
  try {
    const companies = await assetCompanies();
    const def = Number(b.companyId) || null;
    const read = readImport(await readSheet(String(b.name ?? ""), Buffer.from(m[1], "base64")), companies, def && companies.some(c => c.id === def) ? def : null);
    if (read.error && !read.rows.length) return NextResponse.json({ error: read.error }, { status: 400 });
    // Numbers already on an asset or a kit label
    const nums = read.rows.map(r => r.number).filter((x): x is string => !!x);
    if (nums.length) {
      const [a, k] = await Promise.all([
        prisma.asset.findMany({ where: { number: { in: nums } }, select: { number: true } }),
        prisma.rentalUnit.findMany({ where: { barcode: { in: nums } }, select: { barcode: true } }),
      ]);
      const used = new Set([...a.map(x => x.number), ...k.map(x => x.barcode)]);
      for (const r of read.rows) if (r.number && used.has(r.number) && !r.error) r.error = `${r.number} is already on an asset or a kit label`;
    }
    if (!b.save) return NextResponse.json({ rows: read.rows, warning: read.error });
    const done = await importAssets(read.rows, v);
    return NextResponse.json(done, { status: 201 });
  } catch (e) { return inputError(e); }
}
