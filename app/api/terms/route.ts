// The current terms and conditions, for anyone (the invite page links to them before there's a login).
import { NextResponse } from "next/server";
import { currentTerms } from "@/lib/terms";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ terms: await currentTerms() });
}
