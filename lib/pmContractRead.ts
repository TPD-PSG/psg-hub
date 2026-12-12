// Reading a production's PM contract (12 Dec 2026, Toby): Finance upload it, AI reads the fee, the payment
// stages with what triggers each, and any weekly retainer; Finance check it in the fee editor before saving.
// Off without an Anthropic key. Turning the answer into stages is in lib/pmBillingCore.ts (proposalFrom).
import { extractJson, nullable, objectSchema } from "@/lib/claude";
import { content, docReadOn } from "@/lib/venueDocRead";
import { MILESTONES, proposalFrom, type ContractAnswer, type Proposal } from "@/lib/pmBillingCore";

export const contractReadOn = docReadOn;

const SCHEMA = objectSchema({
  pmFee: nullable("number", "The total production management fee, before VAT. Null if the contract doesn't give one."),
  currency: nullable("string", "Three-letter currency code of the fee, e.g. GBP"),
  stages: {
    type: "array",
    description: "Each payment of the fee, in order. Leave empty if the contract gives one fee with no stages.",
    items: objectSchema({
      label: { type: "string", description: "Short name, e.g. Deposit, On signing, Fit-up, Opening" },
      amount: nullable("number", "The amount before VAT, if the contract gives one"),
      percent: nullable("number", "The percentage of the fee, if given as a percentage (e.g. 30)"),
      milestone: { anyOf: [{ type: "string", enum: MILESTONES.map(m => m.key) }, { type: "null" }], description: "The production milestone it's payable on, if any" },
      offsetDays: nullable("integer", "Days after the milestone (negative for before), e.g. -14 for two weeks before; 0 or null if on it"),
      date: nullable("string", "A fixed date it's payable on, YYYY-MM-DD, if the contract gives one (e.g. on signing: the signing date)"),
      trigger: nullable("string", "The contract's own words for when it's payable, short"),
    }),
  },
  retainerWeekly: nullable("number", "A retainer per playing week (performance week), before VAT, if any. Convert a monthly retainer only if the contract says how; otherwise null and mention it in notes."),
  notes: nullable("string", "Anything about the fee Finance should know that doesn't fit above (expenses, VAT, payment terms, a monthly retainer), short"),
});

const PROMPT = `This is a production management (PM) contract between Production Solutions Group (PSG) and a theatre producer. Find PSG's production management fee, how it's paid, and any retainer.

Milestones you can use (key: meaning):
${MILESTONES.map(m => `- ${m.key}: ${m.label}`).join("\n")}

Rules:
- Use amounts before VAT. If stages are percentages, give the percent.
- "On signing" or a stated date: give the date if the contract states it, else no milestone and no date.
- "On opening night" = press_night; "first preview" = preview; "start of fit-up" / "get-in" = fit_up or load_in as worded; "first rehearsal" = first_rehearsal; "start of tech" = technical_rehearsal.
- A retainer "per week of the run" / "per playing week" goes in retainerWeekly.
- Don't guess: leave a value null if the contract doesn't say.`;

/** Read the contract file. Returns the proposal, or why it couldn't. Never throws. */
export async function readPmContract(name: string, mime: string, buf: Buffer): Promise<{ proposal: Proposal; notes: string | null } | { error: string }> {
  if (!contractReadOn()) return { error: "Reading contracts isn't switched on (no AI key)" };
  const block = await content(name, mime, buf);
  if (typeof block === "string") return { error: block };
  try {
    const a = await extractJson<ContractAnswer>({ model: "claude-sonnet-5-5", feature: "pm-contract", effort: "medium", schema: SCHEMA, content: [block, { type: "text", text: PROMPT }] });
    return { proposal: proposalFrom(a), notes: a.notes };
  } catch (e) {
    console.error("[pm contract] read failed", e);
    return { error: "The Hub couldn't read it. Type the stages in by hand." };
  }
}
