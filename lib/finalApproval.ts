// Final Approval (TWS stage rework step 5, 1 Dec 2026). Pure rules, so the tests can load them.
// Each finished piece is photographed and sent to the build's designer, who approves it or says it
// requires attention (with feedback). The workshop puts it right, re-photographs it and sends it
// again. The PM can record an approval given in person (e.g. the designer signed it off at the
// workshop). The stage is complete when every piece is approved.

export const APPROVAL_STATUS = { todo: "Not sent yet", with_designer: "With the designer", attention: "Requires attention", approved: "Approved" } as const;
export type ApprovalStatus = keyof typeof APPROVAL_STATUS;

/** Can the piece be sent to the designer (again)? */
export function sendBlock(status: string): string | null {
  if (status === "approved") return "It's already approved";
  if (status === "with_designer") return "It's with the designer: wait for their answer";
  return null;
}

/** Is this a proper answer from the designer? */
export function answerBlock(status: string, answer: unknown, feedback: string | null): string | null {
  if (status !== "with_designer") return status === "approved" ? "It's already approved" : "Nothing is waiting for your answer on this piece";
  if (answer !== "approved" && answer !== "attention") return "Approve it or say it requires attention";
  if (answer === "attention" && !feedback) return "Say what needs attention";
  return null;
}

export const afterAnswer = (answer: "approved" | "attention"): ApprovalStatus => answer;

/** Can the PM record an approval given in person? */
export function inPersonBlock(status: string, isPm: boolean, by: string | null): string | null {
  if (status === "approved") return "It's already approved";
  if (!isPm) return "Only the build's project manager can record an approval";
  if (!by) return "Say who approved it";
  return null;
}

/** Can the Final Approval stage be marked complete? Every piece approved. */
export function finalApprovalBlock(pieces: { status: string | null }[]): string | null {
  if (!pieces.length) return "The build has no pieces yet";
  const left = pieces.filter(p => p.status !== "approved").length;
  return left ? `${left} piece${left === 1 ? " isn't" : "s aren't"} approved by the designer yet` : null;
}
