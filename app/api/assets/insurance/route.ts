// Assets stage 7–9 (15 Dec 2026): the insurance list, everything still held. ?company=<id> for one
// company; ?format=xlsx downloads the spreadsheet (the PDF is drawn in the browser from the JSON).
import { NextRequest, NextResponse } from "next/server";
import { assetCompanies, assetViewer } from "@/lib/assetsServer";
import { insuranceList } from "@/lib/assetCare";
import { insuranceRows, insuranceXlsx } from "@/lib/assetInsurance";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const company = Number(req.nextUrl.searchParams.get("company")) || null;
  const format = req.nextUrl.searchParams.get("format");
  if (format === "xlsx") {
    const co = company ? (await assetCompanies()).find(c => c.id === company) : null;
    const buf = await insuranceXlsx(company, `Insurance list${co ? `: ${co.name}` : ""}`);
    const name = `insurance-list${co ? `-${(co.shortName ?? co.name).replace(/[^\w-]+/g, "-")}` : ""}-${new Date().toISOString().slice(0, 10)}.xlsx`;
    return new NextResponse(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
  }
  const [list, sheet, companies] = await Promise.all([insuranceList(company), insuranceRows(company), assetCompanies()]);
  return NextResponse.json({ list, ...sheet, companies: companies.map(c => ({ id: c.id, name: c.name, shortName: c.shortName })) });
}
