// CDM appointment letters (13 Dec 2026): the four kinds, the Hub's own wording (drafted from the
// Construction (Design and Management) Regulations 2015 and HSE's guidance on CDM in the entertainment
// industry), and filling in a template. Admins and H&S leads can change the wording (HsCdmTemplate).
// No database here, so tests and the browser can use it.

export const CDM_KINDS = ["pc", "pd", "contractor", "designer"] as const;
export type CdmKind = (typeof CDM_KINDS)[number];
export const isCdmKind = (v: unknown): v is CdmKind => typeof v === "string" && (CDM_KINDS as readonly string[]).includes(v);

export const CDM_KIND_LABEL: Record<CdmKind, string> = {
  pc: "Client appoints us as principal contractor",
  pd: "Client appoints us as principal designer",
  contractor: "We appoint a contractor",
  designer: "We appoint a designer",
};
export const CDM_KIND_SHORT: Record<CdmKind, string> = { pc: "Principal contractor", pd: "Principal designer", contractor: "Contractor", designer: "Designer" };
/** Whether the other party is the client (they appoint us) or someone we appoint. */
export const clientAppoints = (k: CdmKind) => k === "pc" || k === "pd";
/** Who signs on the link, and what their signature means. */
export const PARTY_SIGNS: Record<CdmKind, string> = {
  pc: "Signed for the client, making the appointment",
  pd: "Signed for the client, making the appointment",
  contractor: "Signed for the contractor, accepting the appointment",
  designer: "Signed for the designer, accepting the appointment",
};
export const PSG_SIGNS: Record<CdmKind, string> = {
  pc: "Signed for {{company}}, accepting the appointment",
  pd: "Signed for {{company}}, accepting the appointment",
  contractor: "Signed for {{company}}, making the appointment",
  designer: "Signed for {{company}}, making the appointment",
};

export const CDM_STATUS_LABEL: Record<string, string> = { draft: "Draft", sent: "Waiting for their signature", party_signed: "Waiting for our countersignature", signed: "Signed by both" };

/** The placeholders a template can use, with what each becomes. */
export const CDM_FIELDS: { key: string; label: string }[] = [
  { key: "date", label: "the letter's date" },
  { key: "company", label: "our company (from the H&S pack)" },
  { key: "party", label: "the other party's company or name" },
  { key: "contact", label: "the other party's contact" },
  { key: "client", label: "the client (the producer)" },
  { key: "production", label: "the production" },
  { key: "venues", label: "the venues or tour stops" },
  { key: "scope", label: "the work it covers" },
  { key: "period", label: "the dates it covers" },
];

const TITLE: Record<CdmKind, string> = {
  pc: "Appointment of principal contractor",
  pd: "Appointment of principal designer",
  contractor: "Appointment of contractor",
  designer: "Appointment of designer",
};
export const cdmTitle = (k: CdmKind) => `${TITLE[k]} under the Construction (Design and Management) Regulations 2015`;

export const DEFAULT_TEMPLATES: Record<CdmKind, string> = {
  pc: `Dear {{contact}},

Production: {{production}}
Venues: {{venues}}
Period: {{period}}

As the client for this project under the Construction (Design and Management) Regulations 2015 (CDM 2015), {{client}} appoints {{company}} as principal contractor under regulation 5(1)(b) for the construction phase of the work described below.

The work: {{scope}}

HSE's guidance on CDM 2015 in the entertainment industry treats the get-in, fit-up and get-out of a set, and the building of temporary structures for a show, as construction work.

As principal contractor, {{company}} will:
- plan, manage, monitor and coordinate the construction phase so the work is carried out without risks to health or safety, so far as is reasonably practicable (regulation 13);
- draw up a construction phase plan for each venue before its construction phase is set up, and keep it up to date (regulation 12);
- organise cooperation between contractors and coordinate their work, and make sure each worker has a suitable site induction;
- take reasonable steps to prevent anyone getting into the work area without authority;
- make sure suitable welfare facilities are provided throughout the construction phase (Schedule 2);
- consult and engage with workers about their health, safety and welfare (regulation 14);
- liaise with the principal designer, sharing information relevant to the work.

As client, {{client}} will:
- make suitable arrangements for managing the project, including enough time and resources (regulation 4);
- give {{company}} the pre-construction information it has or can reasonably get, including what each venue has told it;
- make sure the construction phase does not start until a construction phase plan has been drawn up;
- tell {{company}} straight away about any change that could affect health and safety on the work.

This appointment covers only the work and venues above. It does not change any other agreement between us.

Please sign below to make the appointment. {{company}} will countersign to accept it.`,

  pd: `Dear {{contact}},

Production: {{production}}
Venues: {{venues}}
Period: {{period}}

As the client for this project under the Construction (Design and Management) Regulations 2015 (CDM 2015), {{client}} appoints {{company}} as principal designer under regulation 5(1)(a) for the pre-construction phase of the work described below.

The work: {{scope}}

As principal designer, {{company}} will:
- plan, manage, monitor and coordinate health and safety in the pre-construction phase (regulation 11), taking account of the general principles of prevention;
- identify, eliminate or control, so far as is reasonably practicable, foreseeable risks to the health or safety of anyone building, fitting up, using, maintaining or getting out the set and structures;
- make sure designers carry out their duties under regulation 9, and coordinate their work;
- help the client prepare the pre-construction information, and give it promptly to every designer and contractor appointed;
- liaise with the principal contractor for as long as the appointment lasts, and help it prepare the construction phase plan (regulation 12);
- prepare the health and safety file for the project, review and update it, and pass it to the client at the end of the project.

As client, {{client}} will:
- make suitable arrangements for managing the project, including enough time and resources (regulation 4);
- give {{company}} the pre-construction information it has or can reasonably get;
- tell {{company}} straight away about any change to the design, the venues or the schedule that could affect health and safety.

This appointment covers only the work and venues above. It does not change any other agreement between us.

Please sign below to make the appointment. {{company}} will countersign to accept it.`,

  contractor: `Dear {{contact}},

Production: {{production}}
Client: {{client}}
Venues: {{venues}}
Period: {{period}}

As principal contractor for this project under the Construction (Design and Management) Regulations 2015 (CDM 2015), {{company}} appoints {{party}} as a contractor for the work described below.

The work: {{scope}}

In appointing you we have taken reasonable steps to satisfy ourselves that you have the skills, knowledge and experience, and the organisational capability, to carry out this work safely (regulation 8). Please tell us straight away if anything changes.

As a contractor, {{party}} will (regulation 15):
- plan, manage and monitor its own work, and that of any workers under its control, so it is carried out without risks to health or safety, so far as is reasonably practicable;
- follow the construction phase plan for each venue and any directions from {{company}} as principal contractor;
- make sure each of its workers has a suitable site induction, and the information, instruction and training they need, before they start;
- not start work on a venue until it has been told what the plan requires, and not let anyone into the work area without authority;
- give {{company}} its risk assessments and method statements for the work in good time, and tell us straight away about anything that could affect the safety of others;
- cooperate with us, the principal designer and other contractors, and report anything it thinks is likely to endanger anyone.

{{company}} will give you the relevant parts of the construction phase plan and pre-construction information, a site induction at each venue, and access to welfare facilities.

This appointment covers only the work and venues above. It does not change any other agreement between us.

Please sign below to accept the appointment. {{company}} will countersign to confirm it.`,

  designer: `Dear {{contact}},

Production: {{production}}
Client: {{client}}
Venues: {{venues}}
Period: {{period}}

As principal designer for this project under the Construction (Design and Management) Regulations 2015 (CDM 2015), {{company}} appoints {{party}} as a designer for the work described below.

The work: {{scope}}

In appointing you we have taken reasonable steps to satisfy ourselves that you have the skills, knowledge and experience, and the organisational capability, to carry out this work safely (regulation 8). Please tell us straight away if anything changes.

As a designer, {{party}} will (regulation 9):
- take account of the general principles of prevention and the pre-construction information we give you;
- eliminate, so far as is reasonably practicable, foreseeable risks to the health or safety of anyone building, fitting up, using, maintaining, touring or getting out the set and structures; reduce or control any that remain; and design for the get-in, fit-up and get-out at each venue;
- give us, in good time, the information we and other designers and contractors need about your design, including anything that remains a significant risk, what loads and structures are involved, and how pieces are to be handled, assembled and taken apart;
- cooperate with us, the principal contractor and other designers, and tell us straight away about any change to the design that affects health and safety.

{{company}} will give you the pre-construction information, coordinate your work with other designers, and pass on what you tell us to the principal contractor.

This appointment covers only the work and venues above. It does not change any other agreement between us.

Please sign below to accept the appointment. {{company}} will countersign to confirm it.`,
};

/** What each placeholder becomes, for one letter. */
export type CdmFill = { date: string; company: string; party: string; contact: string; client: string; production: string; venues: string; scope: string; period: string };

/** The template with its placeholders filled in. A placeholder without a value is left as a [gap] to fill. */
export function fillTemplate(tpl: string, f: Partial<CdmFill>): string {
  return tpl.replace(/\{\{\s*([a-z]+)\s*\}\}/g, (all, k: string) => {
    const v = (f as Record<string, string | undefined>)[k];
    if (v && v.trim()) return v.trim();
    const label = CDM_FIELDS.find(x => x.key === k)?.label;
    return label ? `[${label}]` : all;
  });
}

/** The gaps still to fill in a letter: [like this] left by fillTemplate. */
export const gapsIn = (body: string) => [...new Set(body.match(/\[[^\]\n]{3,60}\]/g) ?? [])];

/** Placeholders a template uses that the Hub doesn't know (so they'd never be filled). */
export const unknownFields = (tpl: string) => [...new Set([...tpl.matchAll(/\{\{\s*([a-zA-Z]+)\s*\}\}/g)].map(m => m[1]).filter(k => !CDM_FIELDS.some(f => f.key === k)))];

const ukDay = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" });
/** "1 March 2027 to 30 June 2027", "from 1 March 2027", or "" when there are no dates. */
export function periodText(a: Date | null | undefined, b: Date | null | undefined): string {
  if (a && b) return `${ukDay(a)} to ${ukDay(b)}`;
  if (a) return `from ${ukDay(a)}`;
  if (b) return `until ${ukDay(b)}`;
  return "";
}
export const letterDate = (d: Date) => ukDay(d);

/** What a letter needs before it can be sent to sign. */
export function letterProblems(l: { partyName: string; partyEmail: string | null; body: string; scope: string | null }): string[] {
  const out: string[] = [];
  if (!l.partyName.trim()) out.push("Give the other party's name");
  if (!l.partyEmail || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(l.partyEmail)) out.push("Give an email address to send the signing link to");
  if (!l.scope?.trim()) out.push("Say what work it covers");
  const gaps = gapsIn(l.body);
  if (gaps.length) out.push(`Fill in the gaps in the letter: ${gaps.slice(0, 3).join(", ")}`);
  if (l.body.trim().length < 200) out.push("The letter looks too short");
  return out;
}
