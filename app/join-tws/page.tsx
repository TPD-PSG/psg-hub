// TWS freelancer form (10 Dec 2026): the public link workshop freelancers use to ask to join, for the TWS
// careers page. TWS's logo and colours (its space colour from Admin → Companies). Sign-ups land in the
// same Sign-ups list on the Crew page, tagged TWS.
import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { spaceTokens } from "@/lib/spaceTheme";
import JoinTwsForm from "./JoinTwsForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Freelance at TWS · The Workshop Stoke" };

export default async function JoinTwsPage() {
  const e = await prisma.entity.findUnique({ where: { slug: "tws" }, select: { color: true } }).catch(() => null);
  return <JoinTwsForm tokens={spaceTokens(e?.color ?? null)} />;
}
