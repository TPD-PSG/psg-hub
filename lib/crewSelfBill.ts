// Replacing TeamTrack, stage 4b part 2 (7 Dec 2026): the self-billing agreement on the server. The
// wording is a setting (admins and Finance change it; PSG staff can see who's signed); crew sign it in
// the crew app. Every signature is kept, with the exact wording signed. Rules: lib/crewSelfBillCore.ts.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canAccess, parsePerms } from "@/lib/permissions";
import { MAX_WORDING, STATE_LABEL, WORDING_KEY, agreementState, wordingVersion } from "@/lib/crewSelfBillCore";

/** PSG staff can see; admins and Finance (not view-only) can change the wording. */
export async function selfBillUser(): Promise<{ userId: number; canEdit: boolean; canSeeBills: boolean } | { error: NextResponse }> {
  const u = (await auth())?.user as { id?: string; role?: string; permissions?: string | null } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (u.role === "admin") return { userId: Number(u.id), canEdit: true, canSeeBills: true };
  if (u.role !== "member") return { error: NextResponse.json({ error: "PSG staff only" }, { status: 403 }) };
  const p = parsePerms(u.permissions);
  const fin = canAccess(p, "finance", "member");
  return { userId: Number(u.id), canEdit: fin && !p.financeViewOnly, canSeeBills: fin };
}

export async function wording() {
  const s = await prisma.setting.findUnique({ where: { key: WORDING_KEY } });
  const text = s?.value.trim() ? s.value : null;
  return { text, version: text ? wordingVersion(text) : null };
}

export async function saveWording(text: string) {
  const v = text.trim().slice(0, MAX_WORDING);
  await prisma.setting.upsert({ where: { key: WORDING_KEY }, create: { key: WORDING_KEY, value: v }, update: { value: v } });
}

const latest = (crewId: number) => prisma.crewSelfBillAgreement.findFirst({ where: { crewId }, orderBy: { signedAt: "desc" } });

/** One crew member's agreement, for the crew app. */
export async function myAgreement(crewId: number) {
  const [w, a] = await Promise.all([wording(), latest(crewId)]);
  const s = agreementState(a, w.version);
  return {
    ...s, label: STATE_LABEL[s.state], wording: w.text,
    signed: a ? { name: a.signedName, at: a.signedAt.toISOString(), vatRegistered: a.vatRegistered, vatNumber: a.vatNumber } : null,
  };
}

export async function sign(crewId: number, userId: number, d: { name: string; vatRegistered: boolean; vatNumber: string | null }) {
  const w = await wording();
  if (!w.text || !w.version) return { error: "The agreement isn't ready yet: we'll tell you when it is" };
  await prisma.crewSelfBillAgreement.create({ data: { crewId, userId, wording: w.text, wordingVersion: w.version, signedName: d.name, vatRegistered: d.vatRegistered, vatNumber: d.vatNumber } });
  return { ok: true as const };
}

/** Everyone who's crew (self-billed), and where their agreement is. */
export async function overview() {
  const w = await wording();
  const crew = await prisma.crew.findMany({
    where: { workerType: "crew" }, orderBy: { name: "asc" },
    select: { id: true, name: true, userId: true, selfBill: { orderBy: { signedAt: "desc" }, take: 1, select: { wordingVersion: true, signedAt: true, signedName: true, vatRegistered: true, vatNumber: true } } },
  });
  return {
    wording: w.text, version: w.version,
    people: crew.map(c => {
      const a = c.selfBill[0] ?? null, s = agreementState(a, w.version);
      return { id: c.id, name: c.name, hasApp: !!c.userId, ...s, label: STATE_LABEL[s.state], signedAt: a?.signedAt.toISOString() ?? null, vatRegistered: a?.vatRegistered ?? false, vatNumber: a?.vatNumber ?? null };
    }),
  };
}
