// Events › Set up (stage 1.5b): sections per event type (events lead and directors), who sees what and the
// yearly target (directors only). Everyone in the events team but crew can look.
import { NextRequest, NextResponse } from "next/server";
import { eventsViewer } from "@/lib/events";
import { audit } from "@/lib/audit";
import { ALL_SECTIONS, EVENT_TYPES, EVENTS_ROLES, cleanRules, roleSees, sectionOn } from "@/lib/eventsCore";
import { eventsRules, eventsTargets, saveEventsRules, saveEventsTarget } from "@/lib/eventSettings";

async function current(canEditTypes: boolean, canEditAccess: boolean) {
  const [rules, targets] = await Promise.all([eventsRules(), eventsTargets()]);
  const keys = ALL_SECTIONS.map(s => s.key).filter(k => k !== "overview");
  return {
    typeSections: Object.fromEntries(keys.map(k => [k, Object.fromEntries(EVENT_TYPES.map(t => [t.key, sectionOn(k, t.key, null, rules)]))])),
    roleSections: Object.fromEntries(EVENTS_ROLES.map(r => [r.key, ALL_SECTIONS.map(s => s.key).filter(k => roleSees(r.key, k, rules))])),
    targets, canEditTypes, canEditAccess,
  };
}

export async function GET() {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (v.eventsRole === "crew") return NextResponse.json({ error: "Events set up is for the events team" }, { status: 403 });
  return NextResponse.json(await current(v.eventsRole === "lead" || v.eventsRole === "director", v.eventsRole === "director"));
}

/** { typeSections }, { roleSections } or { target: { year, amount } } — any of them. */
export async function PUT(req: NextRequest) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  const canEditTypes = v.eventsRole === "lead" || v.eventsRole === "director", canEditAccess = v.eventsRole === "director";
  const body = (await req.json().catch(() => ({}))) ?? {};
  const wantsTypes = body.typeSections !== undefined, wantsAccess = body.roleSections !== undefined || body.target !== undefined;
  if (!wantsTypes && !wantsAccess) return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
  if (wantsTypes && !canEditTypes) return NextResponse.json({ error: "Only an events lead or a director can change the sections per type" }, { status: 403 });
  if (wantsAccess && !canEditAccess) return NextResponse.json({ error: "Only a director can change who sees what, or the target" }, { status: 403 });

  if (body.target !== undefined) {
    const year = Math.round(Number(body.target?.year)), amount = body.target?.amount === null || body.target?.amount === "" ? null : Number(body.target?.amount);
    if (!(year >= 2020 && year <= 2100) || (amount !== null && !(Number.isFinite(amount) && amount >= 0 && amount < 1e9))) return NextResponse.json({ error: "Give a year and an amount in pounds" }, { status: 400 });
    await saveEventsTarget(year, amount);
    await audit({ area: "productions", action: "events target set", targetType: "entity", targetId: null, label: `${year}: ${amount ?? "none"}` });
  }
  if (wantsTypes || body.roleSections !== undefined) {
    const now = await eventsRules();
    const next = cleanRules({ typeSections: body.typeSections ?? now.typeSections, roleSections: body.roleSections ?? now.roleSections });
    await saveEventsRules(next);
    await audit({ area: "productions", action: body.roleSections !== undefined ? "events access changed" : "events sections per type changed", targetType: "entity", targetId: null, label: "Events set up" });
  }
  return NextResponse.json(await current(canEditTypes, canEditAccess));
}
