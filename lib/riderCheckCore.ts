// Production riders stage 7 (14 Dec 2026): a show's rider against each venue it goes to. The sizes are the
// fit check's own (Tour needs against the venue directory); power compares the amps the rider asks for with
// the amps in the venue's power details. Neither ever says more than the details show: a venue that lists
// enough amps is "listed", for staff to confirm, not a promise. Pure: the API, the page and the tests share it.
import { checkVenue, type Result, type VenueCheck, type VenueSizes } from "./fitCheckCore.ts";

export type PowerCheck = { dept: string; supply: string; result: Result; why: string };

/** Amps written in a power line: "200A power lock" → [200], "2 x 125A 3ph, 63A" → [125, 63]. */
export function ampsIn(text: string | null | undefined): number[] {
  return [...String(text ?? "").matchAll(/(\d{2,4})\s*(?:a|amps?)\b/gi)].map(m => Number(m[1])).filter(n => n >= 10 && n <= 3000);
}

/** Each power line of the rider against the venue's power details. */
export function checkPower(lines: { dept: string; supply: string }[], venuePower: string | null | undefined): PowerCheck[] {
  const have = ampsIn(venuePower);
  return lines.filter(l => l.supply.trim()).map(l => {
    const need = Math.max(0, ...ampsIn(l.supply));
    if (!need) return { dept: l.dept, supply: l.supply, result: "unknown" as Result, why: "No amps in the rider's line: check by hand" };
    if (!String(venuePower ?? "").trim()) return { dept: l.dept, supply: l.supply, result: "unknown" as Result, why: "The venue's power isn't in the directory: ask the venue" };
    if (!have.length) return { dept: l.dept, supply: l.supply, result: "unknown" as Result, why: `The venue's power details give no amps: "${String(venuePower).slice(0, 80)}"` };
    const best = Math.max(...have);
    return best >= need
      ? { dept: l.dept, supply: l.supply, result: "pass" as Result, why: `The venue lists ${have.filter(a => a >= need).map(a => `${a}A`).join(", ")}: confirm it's free for the show` }
      : { dept: l.dept, supply: l.supply, result: "fail" as Result, why: `The venue's biggest listed supply is ${best}A` };
  });
}

export type StopCheck = {
  result: Result | "none"; fit: VenueCheck; power: PowerCheck[];
  venueNotes: string[]; problems: number; summary: string;
};
const ORDER: Result[] = ["fail", "unknown", "tight", "pass"];

/** One venue: the fit check, power, the venue's known problems and any problems it has raised on the rider. */
export function checkStop(o: {
  needs: Record<string, unknown> | null; sizes: VenueSizes; power: { dept: string; supply: string }[]; venuePower: string | null;
  fitNotes: string[]; problems: number;
}): StopCheck {
  const fit = checkVenue(o.needs, o.sizes);
  const power = checkPower(o.power, o.venuePower);
  const all: Result[] = [...fit.lines.map(l => l.result), ...power.map(p => p.result), ...(o.problems ? ["fail" as Result] : [])];
  const result = all.length ? ORDER.find(r => all.includes(r))! : "none";
  const n = (r: Result) => fit.lines.filter(l => l.result === r).length + power.filter(p => p.result === r).length;
  const bits = [
    n("fail") && `${n("fail")} won't work`, n("unknown") && `${n("unknown")} to ask`, n("tight") && `${n("tight")} tight`,
    o.problems && `${o.problems} ${o.problems === 1 ? "problem" : "problems"} raised by the venue`,
    o.fitNotes.length && `${o.fitNotes.length} known venue ${o.fitNotes.length === 1 ? "issue" : "issues"}`,
  ].filter(Boolean);
  const summary = bits.length ? bits.join(" · ") : result === "pass" ? "Everything checked looks fine" : "Nothing to check yet: add Tour needs and power";
  return { result, fit, power, venueNotes: o.fitNotes, problems: o.problems, summary };
}
