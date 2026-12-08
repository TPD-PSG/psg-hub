// Crew insurance added by the person themselves (8 Dec 2026): on the private details link (required
// unless we already have some in date) and renewed in the crew app (Me › Insurance). Saved on their crew
// record with a copy of the certificate; the Crew people are told so they can check it matches.
import { prisma } from "@/lib/prisma";
import { saveFile, removeFile } from "@/lib/storage";
import { notify } from "@/lib/clientPortal";
import { canAccess, parsePerms } from "@/lib/permissions";
import { QUAL_FILE_MAX, QUAL_FILE_TYPES } from "@/lib/crewPeople";
import { qualState } from "@/lib/crewCore";
import { fmtDate } from "@/lib/format";
import type { InsuranceInput } from "@/lib/crewInsuranceCore";

/** Checks the certificate they uploaded (a photo or PDF, up to 10 MB). */
export function checkCertificate(file: unknown): { file: File } | { error: string } {
  if (!(file instanceof File) || file.size === 0) return { error: "Add a photo or PDF of your insurance certificate" };
  if (!QUAL_FILE_TYPES.includes(file.type)) return { error: "Upload the certificate as a PDF or a photo" };
  if (file.size > QUAL_FILE_MAX) return { error: "That certificate file is over 10 MB" };
  return { file };
}

/** Saves their insurance and certificate, replacing any before, and tells the Crew people. */
export async function saveOwnInsurance(crewId: number, ins: InsuranceInput, file: File) {
  const before = await prisma.crew.findUnique({ where: { id: crewId }, select: { name: true, insuranceFileKey: true } });
  if (!before) return { error: "Not found", status: 404 } as const;
  const stored = await saveFile("crew-insurance", file.name, await file.arrayBuffer(), file.type);
  await prisma.crew.update({
    where: { id: crewId },
    data: {
      insuranceProvider: ins.provider, insurancePolicyNo: ins.policyNo, insuranceCoverType: ins.coverType, insuranceExpiry: new Date(`${ins.expiresAt}T00:00:00Z`),
      insuranceFileName: file.name.slice(0, 120), insuranceMime: file.type, insuranceFileKey: stored.key, insuranceData: stored.base64 ?? "",
      insuranceAddedAt: new Date(), insuranceByThemselves: true,
    },
  });
  if (before.insuranceFileKey && before.insuranceFileKey !== stored.key) await removeFile(before.insuranceFileKey).catch(() => null);
  const people = await prisma.user.findMany({ where: { deactivatedAt: null, role: { in: ["admin", "member"] } }, select: { id: true, role: true, permissions: true } });
  const ids = people.filter(u => u.role === "admin" || canAccess(parsePerms(u.permissions), "crew", u.role)).map(u => u.id);
  await notify(ids, {
    title: `${before.name} added their insurance`,
    body: `${ins.provider}, ${ins.coverType}, runs out ${fmtDate(ins.expiresAt)}. Open the certificate on their profile and check it matches.`,
    link: `/crew/${crewId}`, kind: "crew_insurance",
  }).catch(() => {});
  return { ok: true } as const;
}

/** What the crew app shows them about their insurance. */
export async function ownInsurance(crewId: number) {
  const c = await prisma.crew.findUnique({ where: { id: crewId }, select: { insuranceProvider: true, insurancePolicyNo: true, insuranceCoverType: true, insuranceExpiry: true, insuranceFileName: true } });
  if (!c?.insuranceExpiry && !c?.insuranceProvider) return null;
  return {
    provider: c.insuranceProvider, policyNo: c.insurancePolicyNo, coverType: c.insuranceCoverType,
    expiresAt: c.insuranceExpiry?.toISOString().slice(0, 10) ?? null, state: qualState(c.insuranceExpiry), hasCopy: !!c.insuranceFileName,
  };
}
