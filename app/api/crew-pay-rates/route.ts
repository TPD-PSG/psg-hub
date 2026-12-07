// Standard crew pay by position (crew booking, 5 Dec 2026). GET: the list (PSG staff). PUT: replace
// the list (admins, or staff who can edit production settings). Pay is what PSG pays someone booked
// via PSG; it's never shown to clients, producers or freelancers.
// Replacing TeamTrack, stage 4a (7 Dec 2026): half-day, hourly, overtime and minimum call too; with
// ?all=1, also who has their own rate, every freelancer's IR35 standing and the mileage rate.
// 7 Dec 2026: positions are crew (hourly) or freelancer (daily); PUT {uplift} sets crew's overnight uplift.
// Stage 5c: PUT {briefing} sets the standard briefing crew sign before clocking in.
import { NextRequest, NextResponse } from "next/server";
import { cleanRateCard } from "@/lib/crewPayCardCore";
import { NO_EDIT, rateCard, ratesOverview, ratesUser, saveRateCard } from "@/lib/crewPayCard";
import { expenseRates } from "@/lib/crewExpenses";
import { overnightUplift, saveOvernightUplift, safeRules, saveSafeRules, standardBriefing, saveStandardBriefing } from "@/lib/crewPay";
import { readUplift, cleanSafe } from "@/lib/crewPayRules";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const u = await ratesUser();
  if ("error" in u) return u.error;
  if (req.nextUrl.searchParams.get("all") !== "1") return NextResponse.json({ rates: await rateCard(), canEdit: u.canEdit });
  const [rates, overview, { mileRate }, uplift, safe, briefing] = await Promise.all([rateCard(), ratesOverview(), expenseRates(), overnightUplift(), safeRules(), standardBriefing()]);
  return NextResponse.json({ rates, canEdit: u.canEdit, mileRate, uplift, safe, briefing, ...overview });
}

export async function PUT(req: Request) {
  const u = await ratesUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: NO_EDIT }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  // The standard briefing on its own (stage 5c)
  if ("briefing" in (body as object) && !("rates" in (body as object))) {
    const t = (body as { briefing?: unknown }).briefing;
    if (typeof t !== "string") return NextResponse.json({ error: "Write the briefing as text" }, { status: 400 });
    await saveStandardBriefing(t);
    return NextResponse.json({ briefing: await standardBriefing() });
  }
  // Safe-working settings on their own (stage 5b): longest day, rest, the unpaid break
  if ("safe" in (body as object) && !("rates" in (body as object))) {
    const s = cleanSafe(((body as { safe?: unknown }).safe ?? {}) as Record<string, unknown>);
    if ("error" in s) return NextResponse.json({ error: s.error }, { status: 400 });
    await saveSafeRules(s.data);
    return NextResponse.json({ safe: s.data });
  }
  // The crew overnight uplift (£ an hour, 23:00 to 08:00) on its own
  if ("uplift" in (body as object) && !("rates" in (body as object))) {
    const n = readUplift((body as { uplift?: unknown }).uplift);
    if (n == null) return NextResponse.json({ error: "The overnight uplift is £0 to £100 an hour" }, { status: 400 });
    await saveOvernightUplift(n);
    return NextResponse.json({ uplift: n });
  }
  const r = cleanRateCard((body as { rates?: unknown }).rates);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  await saveRateCard(r.data);
  return NextResponse.json({ rates: await rateCard(), canEdit: true });
}
