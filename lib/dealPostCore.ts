// A suggested post when a BD deal is won (14 Dec 2026). The facts the Hub knows about the win, for the
// marketing bot, and a plain starting draft for Marketing to edit. Pure, so the test runs it.

export type WonDeal = { id: number; title: string; type: string; clientName: string | null; companyName: string | null; reason: string | null };

const TYPE_WORDS: Record<string, string> = { production: "production management", event: "event", scenic: "scenery build", rental: "equipment hire", acquisition: "acquisition", fb: "food and drink", other: "project" };

export function dealFacts(d: WonDeal): string {
  return [`${d.companyName ?? "PSG"} won the ${TYPE_WORDS[d.type] ?? "project"} work "${d.title}"`, d.clientName ? `for ${d.clientName}.` : "."].join(" ").replace(" .", ".")
    + (d.reason?.trim() ? ` Why we won: ${d.reason.trim()}` : "");
}

/** The starting draft: a title, a short caption with a gap to fill, and the approver's reminder. */
export function dealPostDraft(d: WonDeal): { title: string; caption: string; notes: string } {
  const who = d.clientName ? ` with ${d.clientName}` : "";
  return {
    title: `Win: ${d.title}`.slice(0, 120),
    caption: `We're delighted to be working${who} on ${d.title}. [Say what we're doing and when it opens.]`,
    notes: `Suggested from a won BD deal. ${d.clientName ? `Check ${d.clientName} is happy for the win to be announced before it goes out.` : "Check the client is happy for the win to be announced before it goes out."}`,
  };
}
