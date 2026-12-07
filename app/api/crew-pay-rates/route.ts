// Standard crew pay by position (crew booking, 5 Dec 2026). GET: the list (PSG staff). PUT: replace
// the list (admins, or staff who can edit production settings). Pay is what PSG pays someone booked
// via PSG; it's never shown to clients, producers or freelancers.
// Replacing TeamTrack, stage 4a (7 Dec 2026): half-day, hourly, overtime and minimum call too; with
// ?all=1, also who has their own rate, every freelancer's IR35 standing and the mileage rate.
import { NextRequest, NextResponse } from "next/server";
import { cleanRateCard } from "@/lib/crewPayCardCore";
import { NO_EDIT, rateCard, ratesOverview, ratesUser, saveRateCard } from "@/lib/crewPayCard";
import { expenseRates } from "@/lib/crewExpenses";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const u = await ratesUser();
  if ("error" in u) return u.error;
  if (req.nextUrl.searchParams.get("all") !== "1") return NextResponse.json({ rates: await rateCard(), canEdit: u.canEdit });
  const [rates, overview, { mileRate }] = await Promise.all([rateCard(), ratesOverview(), expenseRates()]);
  return NextResponse.json({ rates, canEdit: u.canEdit, mileRate, ...overview });
}

export async function PUT(req: Request) {
  const u = await ratesUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: NO_EDIT }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const r = cleanRateCard((body as { rates?: unknown }).rates);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  await saveRateCard(r.data);
  return NextResponse.json({ rates: await rateCard(), canEdit: true });
}
