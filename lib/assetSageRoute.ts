// Assets stage 10 (15 Dec 2026): what the Sage page loads, reading an uploaded Sage report, and a route's answer to bad input.
import ExcelJS from "exceljs";
import { SageAssetError } from "@/lib/assetSageCore";
import { AssetInputError } from "@/lib/assetsCore";
import { csvRows } from "@/lib/projectionsSageCore";
import { canRunCount } from "@/lib/assetCount";
import { canSageFinance, draftsList, needSageRef } from "@/lib/assetSage";
import type { AssetViewer } from "@/lib/assetsServer";

export async function sagePage(v: AssetViewer) {
  const [drafts, recent, refs, canRun, isFinance] = await Promise.all([draftsList("pending"), draftsList("all"), needSageRef(), canRunCount(v), canSageFinance(v)]);
  return { drafts, recent: recent.filter(d => d.status !== "pending").slice(0, 20), needSageRef: refs, canRun, isFinance };
}

/** A Sage report uploaded as { name, dataUrl }: CSV or Excel, as rows of cells. */
export async function reportRows(f: unknown): Promise<unknown[][]> {
  const file = f as { name?: unknown; dataUrl?: unknown } | null;
  const m = typeof file?.dataUrl === "string" ? /^data:([^;,]*)(?:;base64)?,([\s\S]*)$/.exec(file.dataUrl) : null;
  if (!m) throw new SageAssetError("Choose the report file (CSV or Excel)");
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > 10 * 1024 * 1024) throw new SageAssetError("10 MB at most");
  const name = typeof file!.name === "string" ? file!.name.toLowerCase() : "";
  if (name.endsWith(".xlsx") || /spreadsheetml/.test(m[1])) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    const rows: unknown[][] = [];
    ws?.eachRow({ includeEmpty: false }, r => { rows.push((r.values as unknown[]).slice(1).map(c => (c && typeof c === "object" && "result" in (c as object) ? (c as { result: unknown }).result : c && typeof c === "object" && "text" in (c as object) ? (c as { text: unknown }).text : c))); });
    return rows;
  }
  return csvRows(buf.toString("utf8").replace(/^﻿/, ""));
}

export function sageError(e: unknown) {
  if (e instanceof SageAssetError || e instanceof AssetInputError) return Response.json({ error: e.message }, { status: 400 });
  throw e;
}
