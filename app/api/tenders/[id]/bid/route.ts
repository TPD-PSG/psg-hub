// A bid's documents from the buyer and its questions (stage 3): anyone who can see the tender.
import { NextResponse } from "next/server";
import { bidData, bidFor } from "@/lib/bid";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await bidFor((await params).id);
  if ("error" in b) return b.error;
  return NextResponse.json(await bidData(b));
}
