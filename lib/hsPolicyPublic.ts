// Group H&S stage 2 (10 Dec 2026): the policy as freelancers and crew read it without a login (from
// the sign-up form and their booking links): the text, who is responsible and the site arrangements.
// No signature image and nothing personal beyond the names in the organisation table.
import { prisma } from "@/lib/prisma";
import type { PolicySnapshot } from "@/lib/hsPolicyCore";

export async function publicPolicy(token?: string | null) {
  const v = await prisma.hsPolicyVersion.findFirst({
    where: token ? { publicToken: token, status: { in: ["issued", "superseded"] } } : { status: "issued" },
    orderBy: { number: "desc" },
    select: { id: true, number: true, status: true, statement: true, generalPolicy: true, arrangementsText: true, issuedAt: true, reviewDue: true, signedName: true, signedRole: true, snapshot: true, fileName: true, publicToken: true },
  });
  if (!v) return null;
  return { ...v, snapshot: v.snapshot ? (JSON.parse(v.snapshot) as PolicySnapshot) : null, current: v.status === "issued" };
}
export type PublicPolicy = NonNullable<Awaited<ReturnType<typeof publicPolicy>>>;
