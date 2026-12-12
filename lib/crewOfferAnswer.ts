// Answering a crew offer (12 Dec 2026): shared by the crew member's private link and the buttons on
// the crew availability WhatsApp, so both check the same things and tell whoever set the job up.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { offerForCrew } from "@/lib/crewOfferPublic";

export const loadOffer = (token: string) => (/^[A-Za-z0-9_-]{20,64}$/.test(token) ? prisma.crewOffer.findUnique({ where: { token }, include: { crew: { select: { name: true } }, job: { include: { hire: { select: { id: true, title: true, entity: { select: { name: true, phone: true, slug: true, color: true, logoMime: true } } } }, production: { select: { name: true, entity: { select: { name: true, phone: true, slug: true, color: true, logoMime: true } } } }, offers: { select: { status: true } } } } } }) : null);
type Loaded = NonNullable<Awaited<ReturnType<typeof loadOffer>>>;

/** Where the job lives in the Hub, for the note to whoever set it up. */
const jobLink = (o: Loaded) => (o.job.hire ? `/spaces/${o.job.hire.entity.slug}/hires?hire=${o.job.hire.id}` : `/productions/${o.job.productionId}?section=crew`);

/** Say yes or no. Returns the reason it can't be answered (booked, full, past…), or null when saved. */
export async function answerOffer(o: Loaded, answer: "available" | "unavailable", reply: string | null, via?: "WhatsApp"): Promise<string | null> {
  const view = offerForCrew(o);
  if (!view.canAnswer) return view.message ?? "This can't be answered now";
  await prisma.crewOffer.update({ where: { id: o.id }, data: { status: answer, reply, respondedAt: new Date() } });
  if (o.job.createdById) await notify([o.job.createdById], { kind: "crew_offer_answered", title: `${o.crew.name} ${answer === "available" ? "is available" : "can't do it"}: ${o.job.role}${via ? ` (by ${via})` : ""}`, body: reply, link: jobLink(o) }).catch(() => null);
  return null;
}

/** A message typed back on WhatsApp (not a button): kept on their latest open offer as their note. */
export async function noteOnOffer(o: Loaded, text: string) {
  const reply = text.trim().slice(0, 500);
  if (!reply) return;
  await prisma.crewOffer.update({ where: { id: o.id }, data: { reply } });
  if (o.job.createdById) await notify([o.job.createdById], { kind: "crew_offer_answered", title: `${o.crew.name} replied on WhatsApp: ${o.job.role}`, body: reply, link: jobLink(o) }).catch(() => null);
}
