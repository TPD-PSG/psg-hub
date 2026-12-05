// What a crew member sees on their private offer link, and whether they can still answer.
import { dayLabel, payLabel } from "@/lib/crewOffers";
import { parseRun, runLabel, runLines, runSpan } from "@/lib/crewRun";
import { brandFor, type Brandable } from "@/lib/crewOfferBrand";

type O = {
  status: string; reply: string | null; crew: { name: string };
  job: { role: string; date: Date; runDays?: string | null; callTime: string | null; endTime: string | null; location: string | null; notes: string | null; places: number; payRate: number | null; payUnit: string; hours: number | null;
    hire: { title: string; entity: Brandable } | null; production: { name: string; entity?: Brandable | null } | null; offers: { status: string }[] };
};

export function offerForCrew(o: O) {
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const run = parseRun(o.job.runDays), span = run ? runSpan(run) : null;
  const past = (span ? new Date(`${span.last}T00:00:00Z`) : o.job.date) < today; // a run is past once its last day is
  const full = o.job.offers.filter(x => x.status === "booked").length >= o.job.places;
  const booked = o.status === "booked", released = o.status === "released";
  const canAnswer = !past && !booked && !released && !full;
  const message = booked ? "You're booked for this. If anything changes, call us." : released ? "We no longer need you for this one. Thank you for being available."
    : past ? "This job has been and gone." : full ? "Thanks, but this one's been filled." : o.status === "available" ? "Thanks: you've said you're available. We'll be in touch to confirm." : o.status === "unavailable" ? "Thanks: you've said you can't do it. Change your answer below if that's changed." : "Are you free for this?";
  return {
    name: o.crew.name.split(/\s+/)[0], status: o.status, reply: o.reply, canAnswer, message,
    job: {
      role: o.job.role, for: o.job.hire?.title ?? o.job.production?.name ?? null, date: run ? runLabel(run, true) : dayLabel(o.job.date),
      days: run ? runLines(run) : null, // a run: each day, with half days shown
      calendar: booked && run?.some(d => d.date) ? "ics" : null, // booked: their days as a calendar file
      time: o.job.callTime ? `Call ${o.job.callTime}${o.job.endTime ? ` to ${o.job.endTime}` : ""}` : null,
      location: o.job.location, notes: o.job.notes, pay: payLabel(o.job),
      company: brandFor(o.job).name, phone: brandFor(o.job).phone,
    },
    brand: brandFor(o.job),
  };
}
