// Scenic samples (TWS stage rework step 3, 1 Dec 2026). Pure rules, so the tests can load them.
// A sample goes round by round: staff upload up to 3 images and send the round to the designer;
// the designer approves one image, or asks for the next round with feedback. At the last round
// they can ask for more; staff can then allow extra rounds (optionally as a variation).

export const SAMPLE_STATUS = {
  draft: "Being made", with_designer: "With the designer", feedback: "Next round", more_asked: "More rounds asked for", approved: "Approved",
} as const;
export type SampleStatus = keyof typeof SAMPLE_STATUS;
export const IMAGES_PER_ROUND = 3;

type S = { status: string; round: number; maxRounds: number };

/** Can staff add images to the current round? Null when they can, or why not. */
export function uploadBlock(s: S, imagesThisRound: number): string | null {
  if (s.status === "approved") return "It's approved";
  if (s.status === "with_designer") return "This round is with the designer";
  if (s.status === "more_asked") return "Allow more rounds first";
  if (imagesThisRound >= IMAGES_PER_ROUND) return `A round has up to ${IMAGES_PER_ROUND} images`;
  return null;
}

/** Can staff send the current round to the designer? */
export function sendBlock(s: S, imagesThisRound: number, hasDesigner: boolean): string | null {
  if (s.status === "approved") return "It's approved";
  if (s.status === "with_designer") return "It's already with the designer";
  if (s.status === "more_asked") return "Allow more rounds first";
  if (!imagesThisRound) return "Add at least one image to this round";
  if (!hasDesigner) return "Add the designer to the build's contacts (with an email) first";
  return null;
}

/** The designer's answer to a round. */
export function answerBlock(s: S, outcome: unknown, chosenInRound: boolean, feedback: string | null): string | null {
  if (s.status !== "with_designer") return "This sample isn't waiting for you";
  if (outcome === "approve") return chosenInRound ? null : "Pick the image you're approving";
  if (outcome === "next") {
    if (s.round >= s.maxRounds) return "That was the last round: approve one, or ask for more rounds";
    return feedback ? null : "Say what to change for the next round";
  }
  if (outcome === "more") return s.round >= s.maxRounds ? (feedback ? null : "Say what you'd like in the extra round") : "There are still rounds left: ask for the next round";
  return "Approve an image or ask for the next round";
}

/** The sample after the designer's answer. */
export function afterAnswer(s: S, outcome: "approve" | "next" | "more") {
  if (outcome === "approve") return { status: "approved" as const, round: s.round };
  if (outcome === "next") return { status: "feedback" as const, round: s.round + 1 };
  return { status: "more_asked" as const, round: s.round };
}

/** Allowing extra rounds: more on the limit, and if the designer asked, on to the next round. */
export function withMoreRounds(s: S, extra: number) {
  const maxRounds = s.maxRounds + extra;
  return s.status === "more_asked" ? { maxRounds, status: "feedback" as const, round: s.round + 1 } : { maxRounds };
}

/** Tags: lower case, trimmed, no repeats, up to 12 of up to 30 characters. */
export function cleanTags(v: unknown): string[] {
  const list = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
  const out: string[] = [];
  for (const t of list) {
    if (typeof t !== "string") continue;
    const c = t.trim().toLowerCase().replace(/\s+/g, " ").replace(/^#/, "").slice(0, 30);
    if (c && !out.includes(c)) out.push(c);
    if (out.length >= 12) break;
  }
  return out;
}
export const tagsOf = (s: string | null | undefined): string[] => { try { const v = JSON.parse(s ?? "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; } };

/** Can the Scenic Sampling stage be marked complete? Every sample approved. */
export function samplingCompleteBlock(samples: { status: string }[]) {
  if (!samples.length) return "Add the build's samples first";
  const left = samples.filter(s => s.status !== "approved").length;
  return left ? `${left} sample${left === 1 ? " isn't" : "s aren't"} approved yet` : null;
}
