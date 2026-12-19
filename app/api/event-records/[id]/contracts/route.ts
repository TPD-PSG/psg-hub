// Events stage 2.5: the event's contract and variations, insurance and cancellation terms. GET for those who see
// Contract and insurance; POST makes a draft contract (from the current T&Cs) or variation: events lead, directors.
import { NextRequest, NextResponse } from "next/server";
import { requireEvent } from "@/lib/events";
import { roleSees } from "@/lib/eventsCore";
import { eventsRules } from "@/lib/eventSettings";
import { canEditContract, contractsJson, createContract } from "@/lib/eventContracts";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!roleSees(got.v.eventsRole, "contract", await eventsRules())) return NextResponse.json({ error: "Contract and insurance isn't part of your events role" }, { status: 403 });
  return NextResponse.json({ ...(await contractsJson(got.event.id)), canEdit: canEditContract(got.v.eventsRole) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const got = await requireEvent((await params).id);
  if ("error" in got) return got.error;
  if (!canEditContract(got.v.eventsRole)) return NextResponse.json({ error: "Only the events lead and directors make contracts" }, { status: 403 });
  const r = await createContract(got.event.id, got.v.userId, ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ...(await contractsJson(got.event.id)), canEdit: true, made: r.row.id }, { status: 201 });
}
