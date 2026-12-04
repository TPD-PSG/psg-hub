// Fill the bid's forms again from the Hub (after the company profile or register has changed).
// Fields a person has filled in are left alone.
import { NextRequest, NextResponse } from "next/server";
import { bidFor } from "@/lib/bid";
import { formsData, refill } from "@/lib/bidForms";

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  const changed = await refill(b.tender.id);
  return NextResponse.json({ ...(await formsData(b)), changed });
}
