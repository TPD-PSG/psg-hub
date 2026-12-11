// Group Health & Safety overview (build plan stage 1, 10 Dec 2026): real counts for each company the
// section covers, worked out from what the Hub already holds – production and workshop incidents and
// their actions, TWS equipment checks and inductions, rental kit inspections, crew tickets – plus the
// risk assessment register. Counts only: nobody's injury details leave the incident pages.
import { prisma } from "@/lib/prisma";
import { checkState } from "@/lib/equipmentCore";
import { incidentPath, incidentRef, KIND_LABEL } from "@/lib/incidentsCore";
import { checkName } from "@/lib/rentalChecks";
import { checkStatus as siteCheckStatus } from "@/lib/hsChecksCore";
import { hsLeadIds } from "@/lib/incidents";
import {
  BANDS_SETTING, CHECK_DAYS, COMING_UP_DAYS, INCIDENT_DAYS, TICKET_DAYS,
  bandOf, daysFrom, heatMap, isHigh, parseBands, raInDate, residual, startOfDay, type Bands,
} from "@/lib/hsCore";

export type HsCompanyRow = { id: number; code: string; name: string; entityId: number | null; entityName: string | null; productions: boolean };
export type CompanyCounts = {
  ras: { inDate: number; total: number; toWrite: number };
  actions: { open: number; overdue: number };
  incidents: { total: number; nearMisses: number; riddor: number };
  tickets: number;
  checks: { due: number; overdue: number; failed: number; firstDue: string | null };
};
export type NeedItem = { what: string; detail: string; href: string; tone: "red" | "amber"; at: string | null; company: string | null };
export type ComingItem = { at: string; what: string; where: string; href: string };
export type HsOverview = {
  me: { lead: boolean; admin: boolean };
  companies: HsCompanyRow[];
  company: string | null; // the filter in use (a code), or null for the whole group
  bands: Bands;
  totals: CompanyCounts;
  byCompany: Record<string, CompanyCounts>;
  heat: number[][];
  highAfter: { ref: string; title: string; hazard: string; likelihood: number; severity: number; raId: number }[];
  needs: NeedItem[];
  coming: ComingItem[];
  entities: { id: number; name: string }[] | null; // for admins linking companies
};

const DAY = 86400e3;
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const blank = (): CompanyCounts => ({ ras: { inDate: 0, total: 0, toWrite: 0 }, actions: { open: 0, overdue: 0 }, incidents: { total: 0, nearMisses: 0, riddor: 0 }, tickets: 0, checks: { due: 0, overdue: 0, failed: 0, firstDue: null } });

export async function hsCompanies(): Promise<HsCompanyRow[]> {
  const rows = await prisma.hsCompany.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, code: true, name: true, entityId: true, productions: true, entity: { select: { name: true } } } });
  return rows.map(r => ({ id: r.id, code: r.code, name: r.name, entityId: r.entityId, entityName: r.entity?.name ?? null, productions: r.productions }));
}

export async function hsBands(): Promise<Bands> {
  const s = await prisma.setting.findUnique({ where: { key: BANDS_SETTING } });
  return parseBands(s?.value);
}

/** The companies this person may see: all, or (if limited to some Hub companies) those linked to one of them. */
export function visibleCompanies(all: HsCompanyRow[], limit: number[] | null) {
  return limit === null ? all : all.filter(c => c.entityId != null && limit.includes(c.entityId));
}

export async function hsOverview(opts: { userId: number; role: string; limit: number[] | null; code: string | null; now?: Date; allNeeds?: boolean }): Promise<HsOverview> {
  const now = opts.now ?? new Date();
  const today = startOfDay(now);
  const admin = opts.role === "admin";
  const lead = admin || (await hsLeadIds()).includes(opts.userId);
  const [allCompanies, bands] = await Promise.all([hsCompanies(), hsBands()]);
  const companies = visibleCompanies(allCompanies, opts.limit);
  const picked = opts.code ? companies.filter(c => c.code === opts.code) : companies;
  const byCompany: Record<string, CompanyCounts> = Object.fromEntries(companies.map(c => [c.code, blank()]));
  const needs: NeedItem[] = [];
  const coming: ComingItem[] = [];
  const codeOfEntity = new Map(companies.filter(c => c.entityId != null).map(c => [c.entityId!, c.code]));
  const prodCompany = companies.find(c => c.productions)?.code ?? null;
  const entityIds = [...codeOfEntity.keys()];
  const inPicked = (code: string | null) => code != null && picked.some(c => c.code === code);
  const raHref = (id: number) => `/health-safety/risk-assessments/${id}`;
  // The companies this person is H&S lead for (stage 2's organisation table)
  const myCompanies = (await prisma.hsRole.findMany({ where: { userId: opts.userId, companyId: { not: null } }, select: { companyId: true } })).map(r => r.companyId!);

  // ── Risk assessments and the heat map ──
  const ras = await prisma.hsRiskAssessment.findMany({
    where: { companyId: { in: companies.map(c => c.id) }, status: { not: "archived" }, packId: null, library: false },
    select: { id: true, ref: true, title: true, status: true, reviewDue: true, assessedAt: true, assessedById: true, counterAt: true, companyId: true, company: { select: { code: true } }, hazards: { select: { hazard: true, likelihood: true, severity: true, revisedLikelihood: true, revisedSeverity: true } }, readers: { where: { userId: opts.userId, signedAt: null }, select: { id: true } } },
  });
  const heatHazards: Parameters<typeof heatMap>[0] = [];
  const highAfter: HsOverview["highAfter"] = [];
  for (const ra of ras) {
    const k = byCompany[ra.company.code];
    if (ra.status === "to_write") k.ras.toWrite++;
    else { k.ras.total++; if (raInDate(ra, now)) k.ras.inDate++; }
    if (!inPicked(ra.company.code) || ra.status === "to_write") continue;
    for (const h of ra.hazards) {
      heatHazards.push(h);
      const r = residual(h);
      if (isHigh(bandOf(r.score, bands))) highAfter.push({ ref: ra.ref, title: ra.title, hazard: h.hazard, likelihood: r.likelihood, severity: r.severity, raId: ra.id });
    }
    if (ra.status === "current" && ra.reviewDue) {
      if (ra.reviewDue < today) needs.push({ what: `${ra.ref} ${ra.title}`, detail: `Review overdue since ${fmt(ra.reviewDue)}`, href: raHref(ra.id), tone: "red", at: iso(ra.reviewDue), company: ra.company.code });
      else if (ra.reviewDue.getTime() - now.getTime() <= COMING_UP_DAYS * DAY) coming.push({ at: ra.reviewDue.toISOString(), what: `Review ${ra.ref} ${ra.title}`, where: ra.company.code, href: raHref(ra.id) });
    }
    // Stage 3: ones this person must read and sign, and ones waiting for their countersignature
    if (ra.status === "current" && ra.readers.length) needs.push({ what: `Read and sign ${ra.ref}`, detail: ra.title, href: raHref(ra.id), tone: "amber", at: null, company: ra.company.code });
    if (ra.assessedAt && !ra.counterAt && (ra.status === "draft" || ra.status === "current") && ra.assessedById !== opts.userId && (lead || myCompanies.includes(ra.companyId))) {
      const high = ra.hazards.some(h => isHigh(bandOf(residual(h).score, bands)));
      if (!high || admin) needs.push({ what: `Countersign ${ra.ref} ${ra.title}`, detail: high ? "Still HIGH after controls: needs a director" : ra.status === "current" ? "Signed on paper; countersign it in the Hub" : "Signed by the assessor", href: raHref(ra.id), tone: high ? "red" : "amber", at: null, company: ra.company.code });
    }
  }
  for (const h of highAfter.slice(0, 3)) needs.push({ what: `${h.ref} ${h.title}`, detail: `Still HIGH (${h.likelihood * h.severity}) after controls: ${h.hazard.split("\n")[0]}`, href: raHref(h.raId), tone: "red", at: null, company: h.ref.split(" ")[0] ?? null });

  // ── Incidents in the last 90 days, open actions and RIDDOR ──
  const since = new Date(now.getTime() - INCIDENT_DAYS * DAY);
  const incWhere = { OR: [...(prodCompany ? [{ productionId: { not: null } }] : []), ...(entityIds.length ? [{ entityId: { in: entityIds } }] : []), { hsCompanyId: { in: companies.map(c => c.id) } }] };
  const incidents = incWhere.OR.length ? await prisma.incident.findMany({
    where: { AND: [incWhere, { OR: [{ occurredAt: { gte: since } }, { status: { not: "closed" } }] }] },
    select: { id: true, year: true, number: true, kind: true, occurredAt: true, status: true, productionId: true, entityId: true, treatment: true, offWork: true, riddor: true, riddorDueDate: true, riddorReportedAt: true, hsCompanyId: true, entity: { select: { slug: true } }, actions: { where: { doneAt: null }, select: { id: true, text: true, dueDate: true, ownerId: true } } },
  }) : [];
  for (const i of incidents) {
    const code = i.productionId ? prodCompany : i.hsCompanyId ? companies.find(c => c.id === i.hsCompanyId)?.code ?? null : codeOfEntity.get(i.entityId!) ?? null;
    if (!code) continue;
    const k = byCompany[code];
    const href = incidentPath(i);
    if (i.occurredAt >= since) {
      k.incidents.total++;
      if (i.kind === "near_miss") k.incidents.nearMisses++;
      if (i.riddor && i.riddor !== "no") k.incidents.riddor++;
    }
    for (const a of i.actions) {
      k.actions.open++;
      const late = a.dueDate != null && a.dueDate < today;
      if (late) k.actions.overdue++;
      if (!inPicked(code)) continue;
      if (a.ownerId === opts.userId) needs.push({ what: `Your action on ${incidentRef(i)}`, detail: `${a.text}${a.dueDate ? ` · due ${fmt(a.dueDate)}` : ""}`, href, tone: late ? "red" : "amber", at: iso(a.dueDate), company: code });
      else if (late && lead) needs.push({ what: `Action on ${incidentRef(i)}`, detail: `Overdue since ${fmt(a.dueDate!)}: ${a.text}`, href, tone: "red", at: iso(a.dueDate), company: code });
      if (a.dueDate && !late && a.dueDate.getTime() - now.getTime() <= COMING_UP_DAYS * DAY) coming.push({ at: a.dueDate.toISOString(), what: `Action due: ${a.text}`, where: code, href });
    }
    if (!lead || !inPicked(code) || i.status === "closed") continue;
    if (i.riddor && i.riddor !== "no" && !i.riddorReportedAt) {
      needs.push({ what: `RIDDOR: ${incidentRef(i)}`, detail: i.riddorDueDate ? `Report to HSE by ${fmt(i.riddorDueDate)}` : "Report to HSE", href, tone: "red", at: iso(i.riddorDueDate), company: code });
    } else if (!i.riddor && i.kind !== "near_miss" && (i.offWork || i.treatment === "hospital" || i.treatment === "ambulance")) {
      needs.push({ what: `RIDDOR: ${incidentRef(i)} (${(KIND_LABEL[i.kind] ?? i.kind).toLowerCase()})`, detail: "Decide if it's reportable", href, tone: "amber", at: iso(i.occurredAt), company: code });
    }
  }

  // ── Tickets expiring in the next 60 days: crew tickets (Rentals & Crew) and machine induction refreshers ──
  const ticketEnd = daysFrom(now, TICKET_DAYS);
  const crewCode = companies.find(c => c.code === "REN")?.code ?? null;
  const tickets: { code: string; title: string; at: Date; who: string }[] = [];
  if (crewCode) {
    const q = await prisma.crewQualification.findMany({ where: { expiresAt: { gte: today, lte: ticketEnd } }, select: { title: true, kind: true, expiresAt: true, crew: { select: { name: true } } } });
    for (const t of q) tickets.push({ code: crewCode, title: t.title || t.kind, at: t.expiresAt!, who: t.crew.name });
  }
  // Stage 4: staff tickets kept in Training and tickets (PSG logins; TWS staff profiles)
  {
    const has = (code: string) => companies.some(c => c.code === code);
    const st = await prisma.hsTicket.findMany({ where: { expiresAt: { gte: today, lte: ticketEnd }, type: { archived: false } }, select: { title: true, expiresAt: true, userId: true, type: { select: { name: true } } } });
    for (const t of st) { const code = t.userId ? "PSG" : "TWS"; if (has(code)) tickets.push({ code, title: t.title || t.type.name, at: t.expiresAt!, who: "" }); }
  }
  if (entityIds.length) {
    const ind = await prisma.machineInduction.findMany({ where: { revokedAt: null, expiresAt: { gte: today, lte: ticketEnd }, machine: { entityId: { in: entityIds }, archived: false } }, select: { expiresAt: true, personName: true, machine: { select: { name: true, entityId: true } } } });
    for (const t of ind) tickets.push({ code: codeOfEntity.get(t.machine.entityId)!, title: `${t.machine.name} induction`, at: t.expiresAt!, who: t.personName });
  }
  for (const t of tickets) byCompany[t.code].tickets++;
  const ticketGroups = new Map<string, { code: string; title: string; n: number; first: Date }>();
  for (const t of tickets.filter(t => inPicked(t.code))) {
    const key = `${t.code}|${t.title}`;
    const g = ticketGroups.get(key) ?? { code: t.code, title: t.title, n: 0, first: t.at };
    g.n++; if (t.at < g.first) g.first = t.at;
    ticketGroups.set(key, g);
  }
  for (const g of [...ticketGroups.values()].sort((a, b) => a.first.getTime() - b.first.getTime())) {
    if (lead) needs.push({ what: `${g.title}: ${g.n} ${g.n === 1 ? "person" : "people"}`, detail: `Expire${g.n === 1 ? "s" : ""} in the next ${TICKET_DAYS} days (first ${fmt(g.first)})`, href: "/health-safety/training", tone: "amber", at: g.first.toISOString(), company: g.code });
    coming.push({ at: g.first.toISOString(), what: `${g.title} expires${g.n > 1 ? ` (${g.n} people)` : ""}`, where: g.code, href: "/health-safety/training" });
  }

  // ── Checks due in the next 7 days, overdue or failed: TWS equipment checks and rental kit inspections ──
  const checkEnd = daysFrom(now, CHECK_DAYS);
  const comingEnd = daysFrom(now, COMING_UP_DAYS);
  const noteCheck = (code: string, name: string, due: Date | null, state: "due" | "overdue" | "failed", href: string) => {
    const k = byCompany[code].checks;
    k[state]++;
    if (due && (!k.firstDue || due.toISOString() < k.firstDue)) k.firstDue = due.toISOString();
    if (!inPicked(code)) return;
    if (state !== "due" && lead) needs.push({ what: name, detail: state === "failed" ? "Failed its last check: out of use until it passes" : `Check overdue since ${fmt(due!)}`, href, tone: "red", at: iso(due), company: code });
  };
  if (entityIds.length) {
    const machines = await prisma.machine.findMany({
      where: { entityId: { in: entityIds }, archived: false },
      select: { id: true, name: true, entityId: true, entity: { select: { slug: true } }, checks: { select: { kind: true, label: true, firstDue: true, records: { orderBy: { doneAt: "desc" }, take: 1, select: { doneAt: true, passed: true, nextDue: true } } } } },
    });
    for (const m of machines) for (const c of m.checks) {
      const s = checkState(c, c.records, now);
      const code = codeOfEntity.get(m.entityId)!;
      const href = `/spaces/${m.entity.slug ?? ""}/safety`;
      const name = `${m.name}: ${c.label || c.kind.replace("_", " ")}`;
      if (s.status === "failed") noteCheck(code, m.name, null, "failed", href);
      else if (s.status === "overdue") noteCheck(code, name, s.due, "overdue", href);
      else if (s.due && s.due <= checkEnd) noteCheck(code, name, s.due, "due", href);
      if (s.due && s.due >= now && s.due <= comingEnd && inPicked(code)) coming.push({ at: s.due.toISOString(), what: name, where: code, href });
    }
    // Rental kit: each unit's latest result on each inspection its product needs
    const rentalEntities = entityIds.filter(id => codeOfEntity.get(id) === "REN");
    if (rentalEntities.length) {
      const recs = await prisma.rentalCheckRecord.findMany({
        where: { unit: { status: { notIn: ["retired", "lost"] }, product: { entityId: { in: rentalEntities } } } },
        orderBy: [{ doneAt: "desc" }, { id: "desc" }],
        select: { unitId: true, checkId: true, passed: true, nextDue: true, check: { select: { kind: true, label: true } }, unit: { select: { barcode: true, product: { select: { name: true, entityId: true, entity: { select: { slug: true } } } } } } },
      });
      const seen = new Set<string>();
      for (const r of recs) {
        const key = `${r.unitId}|${r.checkId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const code = codeOfEntity.get(r.unit.product.entityId)!;
        const name = `${r.unit.product.name} ${r.unit.barcode}: ${checkName(r.check)}`;
        const href = `/spaces/${r.unit.product.entity.slug ?? ""}`;
        if (!r.passed) noteCheck(code, name, null, "failed", href);
        else if (r.nextDue && r.nextDue < today) noteCheck(code, name, r.nextDue, "overdue", href);
        else if (r.nextDue && r.nextDue <= checkEnd) noteCheck(code, name, r.nextDue, "due", href);
      }
    }
  }

  // Stage 6: toolbox talks I was at and haven't signed for yet (the last 90 days)
  {
    const mine = await prisma.hsToolboxAttendee.findMany({
      where: { userId: opts.userId, signedAt: null, talk: { companyId: { in: companies.map(c => c.id) }, givenOn: { gte: new Date(now.getTime() - 90 * DAY) } } },
      select: { talk: { select: { topic: true, givenOn: true, companyId: true } } },
    });
    for (const m of mine) {
      const code = companies.find(c => c.id === m.talk.companyId)!.code;
      if (inPicked(code)) needs.push({ what: `Sign the toolbox talk: ${m.talk.topic}`, detail: `Given ${fmt(m.talk.givenOn)}. Sign to say you were there.`, href: "/health-safety/me", tone: "amber", at: iso(m.talk.givenOn), company: code });
    }
  }

  // Stage 5: the group's site checks (Inspections and checks), and failed checks' actions
  {
    const site = await prisma.hsCheck.findMany({
      where: { companyId: { in: companies.map(c => c.id) }, archived: false },
      select: { id: true, name: true, place: true, unit: true, firstDue: true, companyId: true, records: { orderBy: [{ doneAt: "desc" }, { id: "desc" }], take: 1, select: { passed: true, nextDue: true, actionDoneAt: true } } },
    });
    const codeOfCompany = new Map(companies.map(c => [c.id, c.code]));
    for (const c of site) {
      const code = codeOfCompany.get(c.companyId)!;
      const st = siteCheckStatus(c, c.records[0] ?? null, now);
      const href = `/health-safety/checks/${c.id}`;
      const name = `${c.name}${c.place ? ` (${c.place})` : ""}`;
      if (st.status === "failed") noteCheck(code, name, null, "failed", href);
      else if (st.status === "overdue") noteCheck(code, name, st.due, "overdue", href);
      else if (st.status === "due" || st.due <= checkEnd) noteCheck(code, name, st.due, "due", href);
      if (st.status !== "failed" && st.due >= now && st.due <= comingEnd && inPicked(code)) coming.push({ at: st.due.toISOString(), what: name, where: code, href });
    }
    const acts = await prisma.hsCheckRecord.findMany({
      where: { passed: false, actionDoneAt: null, check: { companyId: { in: companies.map(c => c.id) }, archived: false } },
      select: { actionText: true, actionOwnerId: true, actionDue: true, check: { select: { id: true, name: true, companyId: true } } },
    });
    for (const a of acts) {
      const code = codeOfCompany.get(a.check.companyId)!;
      const late = a.actionDue != null && a.actionDue < today;
      byCompany[code].actions.open++;
      if (late) byCompany[code].actions.overdue++;
      if (!inPicked(code)) continue;
      const href = `/health-safety/checks/${a.check.id}`;
      if (a.actionOwnerId === opts.userId) needs.push({ what: `Your action: ${a.check.name} failed`, detail: `${a.actionText ?? ""}${a.actionDue ? ` · due ${fmt(a.actionDue)}` : ""}`, href, tone: late ? "red" : "amber", at: iso(a.actionDue), company: code });
      else if (late && lead) needs.push({ what: `Action: ${a.check.name} failed`, detail: `Overdue since ${fmt(a.actionDue!)}: ${a.actionText ?? ""}`, href, tone: "red", at: iso(a.actionDue), company: code });
    }
  }

  // ── The group Health and Safety Policy (stage 2): its review, and reading and signing it ──
  const policy = await prisma.hsPolicyVersion.findFirst({ where: { status: "issued" }, orderBy: { number: "desc" }, select: { id: true, number: true, reviewDue: true } });
  const policyHref = "/health-safety/policy";
  if (lead && (!opts.code || opts.code === "PSG")) {
    if (!policy) needs.push({ what: "Group H&S policy", detail: "Not issued in the Hub yet", href: policyHref, tone: "amber", at: null, company: null });
    else if (policy.reviewDue && policy.reviewDue < today) needs.unshift({ what: `H&S policy version ${policy.number}`, detail: `Annual review overdue since ${fmt(policy.reviewDue)}`, href: policyHref, tone: "red", at: iso(policy.reviewDue), company: null });
    else if (policy.reviewDue && policy.reviewDue <= comingEnd) coming.push({ at: policy.reviewDue.toISOString(), what: `Review: H&S policy version ${policy.number}`, where: "Group", href: policyHref });
  }
  if (policy && !(await prisma.hsPolicyRead.findUnique({ where: { versionId_userId: { versionId: policy.id, userId: opts.userId } }, select: { id: true } }))) {
    needs.unshift({ what: "Read and sign the H&S policy", detail: `Version ${policy.number} is in force and you haven't signed it`, href: policyHref, tone: "amber", at: null, company: null });
  }

  // Totals for the companies in view
  const totals = blank();
  for (const c of picked) {
    const k = byCompany[c.code];
    totals.ras.inDate += k.ras.inDate; totals.ras.total += k.ras.total; totals.ras.toWrite += k.ras.toWrite;
    totals.actions.open += k.actions.open; totals.actions.overdue += k.actions.overdue;
    totals.incidents.total += k.incidents.total; totals.incidents.nearMisses += k.incidents.nearMisses; totals.incidents.riddor += k.incidents.riddor;
    totals.tickets += k.tickets;
    totals.checks.due += k.checks.due; totals.checks.overdue += k.checks.overdue; totals.checks.failed += k.checks.failed;
    if (k.checks.firstDue && (!totals.checks.firstDue || k.checks.firstDue < totals.checks.firstDue)) totals.checks.firstDue = k.checks.firstDue;
  }

  // Red before amber, then soonest first
  const rank = (n: NeedItem) => (n.tone === "red" ? 0 : 1);
  needs.sort((a, b) => rank(a) - rank(b) || (a.at ?? "9").localeCompare(b.at ?? "9"));
  coming.sort((a, b) => a.at.localeCompare(b.at));

  return {
    me: { lead, admin },
    companies, company: picked.length === 1 && opts.code ? picked[0].code : null, bands, totals, byCompany,
    heat: heatMap(heatHazards), highAfter,
    needs: opts.allNeeds ? needs : needs.slice(0, 10), coming: coming.slice(0, 8),
    entities: admin ? await prisma.entity.findMany({ where: { archived: false }, select: { id: true, name: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }) : null,
  };
}
