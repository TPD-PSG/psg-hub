// Rentals website stage 3 (11 Dec 2026): a client's final-price link. Public: the long random token is
// the key. GET shows the quote as last sent; POST accepts it ({ name, agree }), which confirms the hire
// if the kit is free (else the team is told). Each address may try 10 times an hour.
import { NextRequest, NextResponse } from "next/server";
import { allowUse } from "@/lib/rate-limit";
import { acceptByLink, quoteForLink, validToken } from "@/lib/rentalWebQuotes";

export const dynamic = "force-dynamic";
const gone = () => NextResponse.json({ error: "This quote link isn't valid any more. Ask us for an up-to-date one." }, { status: 404 });

export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const q = await quoteForLink((await params).token);
  return q ? NextResponse.json({ quote: q }) : gone();
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token;
  if (!validToken(token)) return gone();
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (!allowUse(`hire-quote:${ip}`, 10, 3600e3)) return NextResponse.json({ error: "Too many tries: please email us instead" }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) as { name?: unknown; agree?: unknown };
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ").slice(0, 120) : "";
  const r = await acceptByLink(token, name, b.agree === true);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
