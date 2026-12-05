// Tenders and bids, stage 3 (4 Dec 2026): what we ask Claude, and the shape of its replies. Plain
// strings and schemas (no imports) so tests can check them without calling Claude.
// The brief's rule: AI never invents facts, figures, clients or case studies. It uses only the
// library and Hub data it's given, and leaves [placeholders] where something is missing.

const obj = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const nul = (type: string, description?: string) => ({ type: [type, "null"], ...(description ? { description } : {}) });

// ── Read the buyer's documents ────────────────────────────────────────────────

export const READ_SCHEMA = obj({
  questions: {
    type: "array",
    items: obj({
      number: { type: "string", description: "The question's number exactly as the buyer gives it, e.g. \"3.2\" or \"Q4\"" },
      wording: { type: "string", description: "The question word for word, as the buyer wrote it" },
      weighting: nul("number", "Its weighting as a percentage of the total score, if stated"),
      wordLimit: nul("integer", "Word limit, if stated"),
      charLimit: nul("integer", "Character limit, if stated"),
      guidance: nul("string", "What the documents say an answer must cover or will be marked on, as short bullet points, quoting the buyer's terms"),
    }),
  },
  closesAt: nul("string", "The tender's closing date and time as YYYY-MM-DDTHH:MM in UK time, if stated"),
  clarifyBy: nul("string", "The deadline for clarification questions as YYYY-MM-DDTHH:MM in UK time, if stated"),
  awardCriteria: nul("string", "The award criteria in one or two lines, e.g. \"Quality 60%, price 40%\""),
  summary: nul("string", "What the buyer wants, in two or three plain sentences"),
});

export function readPrompt(tender: { title: string; buyer: string | null }) {
  return `These are the buyer's documents for a public tender: "${tender.title}"${tender.buyer ? ` from ${tender.buyer}` : ""}. We are Production Solutions Group, an event management and production company, and we're preparing our bid.

List every question we must answer in writing (the quality or technical questions that will be scored, and any written method statements). Keep each question's wording exactly as written. Leave out yes/no declarations, pass/fail questions and the standard supplier questionnaire (company details, insurances, financial standing): those are forms, handled separately. Give each question's weighting, word or character limit only when the documents state them; otherwise null.

For each question, add guidance: what the specification and marking scheme say a good answer must cover, quoting the buyer's own terms. Don't invent anything that isn't in the documents.

Also give the closing date and time, the clarification deadline, the award criteria and a short summary of what the buyer wants, when the documents say.`;
}

// ── Draft an answer ───────────────────────────────────────────────────────────

export const DRAFT_SYSTEM = `You write answers to public-sector tender questions for the bidding company named in the company facts you're given (one of the Production Solutions Group companies, based in Stoke-on-Trent). Always write as that company, using its name and facts, never another group company's. Write in plain British English, in the first person plural ("we"), clearly and specifically, answering exactly what the question asks in the order it asks it.

Rules you must follow:
- Use only the facts in the material you are given: the library answers, case studies, company profile and the question's guidance. Never invent facts, figures, names, clients, venues, dates, qualifications, accreditations or case studies.
- Where the answer needs something you haven't been given, write a short placeholder in square brackets saying what is needed, e.g. [number of crew on the 2025 event].
- Keep any [square bracket] placeholders that are already in the library text.
- Stay within the word limit. Aim for 85–95% of it when there is one.
- Reply with the answer text only: no title, no preamble, no notes to the reader. Plain paragraphs; short lists are fine where they help.`;

export type DraftInput = {
  tender: { title: string; buyer: string | null; summary: string | null; venue: string | null };
  question: { number: string; wording: string; guidance: string | null; wordLimit: number | null; charLimit: number | null };
  library: { title: string; text: string }[];
  cases: string[];
  profile: string | null;
  current: string;
};

export function draftPrompt(d: DraftInput) {
  const limit = [d.question.wordLimit ? `${d.question.wordLimit} words` : null, d.question.charLimit ? `${d.question.charLimit} characters` : null].filter(Boolean).join(" and ");
  const parts = [
    `Tender: ${d.tender.title}${d.tender.buyer ? `, for ${d.tender.buyer}` : ""}.${d.tender.venue ? ` Venue: ${d.tender.venue}.` : ""}`,
    d.tender.summary ? `What the buyer wants: ${d.tender.summary}` : null,
    `Question ${d.question.number}: ${d.question.wording}`,
    d.question.guidance ? `What the answer must cover (from the buyer's documents):\n${d.question.guidance}` : null,
    limit ? `Limit: ${limit}.` : "No limit is stated: keep it to about 500 words.",
    d.library.length ? `Library answers to build from:\n\n${d.library.map(l => `--- ${l.title} ---\n${l.text}`).join("\n\n")}` : "No library answers were chosen.",
    d.cases.length ? `Case studies you may use:\n\n${d.cases.join("\n\n---\n\n")}` : null,
    d.profile ? `Company facts:\n${d.profile}` : null,
    d.current.trim() ? `The current draft (improve it, keeping what's good):\n${d.current}` : null,
    "Write the answer now.",
  ];
  return parts.filter(Boolean).join("\n\n");
}

// ── Check an answer against its question ──────────────────────────────────────

export const CHECK_SCHEMA = obj({
  gaps: { type: "array", items: { type: "string" }, description: "Each thing the question or guidance asks for that the answer doesn't cover yet, as a short sentence" },
  placeholders: { type: "integer", description: "How many [square bracket] placeholders are still in the answer" },
});

export function checkPrompt(q: { number: string; wording: string; guidance: string | null; wordLimit: number | null }, answer: string) {
  return `A buyer's tender question, what their documents say a good answer must cover, and our draft answer.

Question ${q.number}: ${q.wording}
${q.guidance ? `\nWhat the answer must cover:\n${q.guidance}\n` : ""}${q.wordLimit ? `\nWord limit: ${q.wordLimit}\n` : ""}
Our answer:
${answer}

List what the question or the guidance asks for that the answer doesn't cover yet, one short sentence each, starting with the requirement (e.g. "Asks for a named deputy; not covered."). Only list real gaps; an empty list is fine. Count the [square bracket] placeholders still left in the answer.`;
}

// ── Import from an old bid (into the library) ─────────────────────────────────

export const IMPORT_SCHEMA = obj({
  answers: {
    type: "array",
    items: obj({
      title: { type: "string", description: "A short title for the answer, saying what it covers, e.g. \"Health and safety and risk management\"" },
      topic: { type: "string", enum: ["approach", "hs", "sustainability", "social", "edi", "delivery", "compliance", "team", "quality", "other"] },
      text: { type: "string", description: "Our answer, word for word as it appears in the document" },
    }),
  },
});

export const IMPORT_PROMPT = `This is one of our past tender submissions (Production Solutions Group, event management and production). Split it into reusable answers for our answer library: one per question we answered. Keep our wording exactly; don't rewrite, shorten or add to it. Replace anything specific to that one bid that would be wrong in another (the buyer's name, the event's dates, prices) with a short [square bracket] placeholder. Leave out the buyer's question text, cover pages, forms and pricing tables.`;

// ── Read a buyer's form (stage 4) ─────────────────────────────────────────────
// Lists the form's fields and says which Hub fact fills each; the Hub fills them itself from the
// company profile and compliance register, so AI never supplies a value.

export function formSchema(sourceKeys: string[]) {
  return obj({
    name: { type: "string", description: "The form's title, e.g. \"Supplier questionnaire\" or \"Appendix C – Form of tender\"" },
    kind: { type: "string", enum: ["sq", "pricing", "tender", "declarations", "other"] },
    fields: {
      type: "array",
      items: obj({
        part: nul("string", "The heading or part of the form it sits under"),
        label: { type: "string", description: "The field's label or question, as the form words it (without its number)" },
        hint: nul("string", "Any extra instruction the form gives for this field, in a short sentence"),
        source: { type: "string", enum: sourceKeys, description: "Which fact fills it; manual if none fits; declaration for statements the bidder must confirm" },
        anchor: nul("string", "Excel only: the cell the answer goes in, e.g. \"Sheet1!C7\" (usually the empty cell beside or below the label). Null for Word and PDF."),
      }),
    },
  });
}

export function formPrompt(sources: { key: string; label: string }[], isExcel: boolean) {
  return `This is a form from a public-sector tender that we (Production Solutions Group, an event management and production company) must fill in.${isExcel ? " It's an Excel workbook, shown as cells with their addresses." : ""}

List every field we have to answer, in order, with the part of the form it's under. Leave out the buyer's own instructions, headings with nothing to fill, and anything the buyer fills in.

For each field, choose the source that fills it:
${sources.map(s => `- ${s.key}: ${s.label}`).join("\n")}

Choose a profile, insurance, policy or accreditation source only when the field asks for exactly that. Use declaration for statements we must confirm or declare (exclusion grounds, non-collusion, conflicts of interest, yes/no confirmations). Use manual for everything else, including prices and anything about this particular contract. Don't fill in any values.${isExcel ? " Give the anchor cell where each answer should be typed." : ""}`;
}

// ── The proposal's executive summary (stage 5) ────────────────────────────────

export const SUMMARY_SYSTEM = `You write the executive summary at the front of a tender proposal for the bidding company named in the company facts you're given (one of the Production Solutions Group companies, based in Stoke-on-Trent). Always write as that company, using its name and facts, never another group company's. Write in plain British English, in the first person plural ("we"), for the buyer's evaluation panel: why we understand what they want, what we will do, and why we are a safe pair of hands.

Rules you must follow:
- Use only the facts in the material you are given: the tender, our answers to the buyer's questions and the company facts. Never invent facts, figures, names, clients, venues, dates, prices, qualifications, accreditations or case studies.
- Where the summary needs something you haven't been given, write a short placeholder in square brackets saying what is needed, e.g. [number of events delivered last year].
- Keep any [square bracket] placeholders that are already in the material.
- About 250 to 350 words. Plain paragraphs; one short list is fine if it helps.
- Reply with the summary text only: no heading, no preamble, no notes to the reader.`;

export function summaryPrompt(d: { tender: { title: string; buyer: string | null; summary: string | null; venue: string | null }; answers: { number: string; wording: string; answer: string }[]; profile: string | null; current: string }) {
  return [
    `Tender: ${d.tender.title}${d.tender.buyer ? `, for ${d.tender.buyer}` : ""}.${d.tender.venue ? ` Venue: ${d.tender.venue}.` : ""}`,
    d.tender.summary ? `What the buyer wants: ${d.tender.summary}` : null,
    d.answers.length ? `Our answers to the buyer's questions:\n\n${d.answers.map(a => `--- Question ${a.number}: ${a.wording} ---\n${a.answer.slice(0, 3000)}`).join("\n\n")}` : "We haven't answered the buyer's questions yet.",
    d.profile ? `Company facts:\n${d.profile}` : null,
    d.current.trim() ? `The current draft (improve it, keeping what's good):\n${d.current}` : null,
    "Write the executive summary now.",
  ].filter(Boolean).join("\n\n");
}
