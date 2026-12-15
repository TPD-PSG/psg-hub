// Group H&S stage 5 (10 Dec 2026): inspections and checks on the server. The due list holds the
// group's site checks (set up here) and, read-only with a link to where they're logged, TWS machine
// checks (LOLER, PAT…) and Rentals kit inspections (one line per kind of inspection on each product).
// Setting checks up: admins, group H&S leads, and a company's own H&S lead. Logging one: any staff.
// A failed check's action: its owner, or a lead, marks it done.
import { prisma } from "@/lib/prisma";
import { hsAccess } from "@/lib/hsPolicy";
import { hsCompanies, visibleCompanies } from "@/lib/hsOverview";
import { canEdit } from "@/lib/hsRa";
import { checkState, KIND_LABEL as MACHINE_KIND } from "@/lib/equipmentCore";
import { checkName } from "@/lib/rentalChecks";
import { checkStatus, daysTo, intervalLabel, isUnit, readItems, type CheckStatus } from "@/lib/hsChecksCore";

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export type DueLine = {
  key: string; source: "site" | "tws" | "rentals" | "assets"; id: number | null; name: string; company: string; place: string | null;
  often: string; last: string | null; lastPassed: boolean | null; due: string | null; status: CheckStatus; href: string; count?: number;
  every?: number; unit?: string;
};

export async function checksPage(userId: number, role: string, limit: number[] | null, now = new Date()) {
  const [access, all] = await Promise.all([hsAccess(userId, role), hsCompanies()]);
  const companies = visibleCompanies(all, limit);
  const byId = new Map(companies.map(c => [c.id, c]));
  const codeOfEntity = new Map(companies.filter(c => c.entityId != null).map(c => [c.entityId!, c.code]));
  const checks = await prisma.hsCheck.findMany({
    where: { companyId: { in: companies.map(c => c.id) }, archived: false },
    orderBy: [{ name: "asc" }],
    include: { records: { orderBy: [{ doneAt: "desc" }, { id: "desc" }], take: 1, select: { doneAt: true, passed: true, nextDue: true, actionDoneAt: true, byName: true } } },
  });
  const staff = await prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } });
  const nameOf = new Map(staff.map(s => [s.id, s.name || s.email]));

  const lines: DueLine[] = checks.map(c => {
    const last = c.records[0] ?? null;
    const s = checkStatus(c, last, now);
    return {
      key: `site${c.id}`, source: "site", id: c.id, name: c.name, company: byId.get(c.companyId)!.code, place: c.place,
      often: isUnit(c.unit) ? intervalLabel(c.every, c.unit) : `Every ${c.every} ${c.unit}`, every: c.every, unit: c.unit,
      last: iso(last?.doneAt), lastPassed: last ? last.passed : null, due: s.due.toISOString(), status: s.status, href: `/health-safety/checks/${c.id}`,
    };
  });

  // TWS (and any linked company) machine checks
  const entityIds = [...codeOfEntity.keys()];
  if (entityIds.length) {
    const machines = await prisma.machine.findMany({
      where: { entityId: { in: entityIds }, archived: false },
      select: { id: true, name: true, entityId: true, entity: { select: { slug: true } }, checks: { select: { id: true, kind: true, label: true, intervalMonths: true, firstDue: true, records: { orderBy: { doneAt: "desc" }, take: 1, select: { doneAt: true, passed: true, nextDue: true } } } } },
    });
    for (const m of machines) for (const c of m.checks) {
      const st = checkState(c, c.records, now);
      const last = c.records[0];
      lines.push({
        key: `tws${c.id}`, source: "tws", id: null, name: `${c.kind === "other" ? c.label || "Check" : MACHINE_KIND[c.kind] ?? c.kind}: ${m.name}`, company: codeOfEntity.get(m.entityId)!, place: null,
        often: c.intervalMonths ? intervalLabel(c.intervalMonths, "month") : "Once", last: iso(last?.doneAt), lastPassed: last ? last.passed : null, due: iso(st.due),
        status: st.status === "failed" ? "failed" : st.status === "overdue" ? "overdue" : st.status === "due" ? "due" : st.status === "never" ? "first" : "ok",
        href: `/spaces/${m.entity.slug ?? ""}/safety`,
      });
    }
    // Rentals kit: one line per inspection on a product, the earliest due unit, and how many units
    const rentals = entityIds.filter(id => codeOfEntity.get(id) === "REN");
    if (rentals.length) {
      const rc = await prisma.rentalCheck.findMany({
        where: { product: { entityId: { in: rentals } } },
        select: { id: true, kind: true, label: true, intervalMonths: true, product: { select: { name: true, entityId: true, entity: { select: { slug: true } }, units: { where: { status: { notIn: ["retired", "lost"] } }, select: { id: true } } } },
          records: { orderBy: [{ doneAt: "desc" }, { id: "desc" }], select: { unitId: true, doneAt: true, passed: true, nextDue: true } } },
      });
      for (const c of rc) {
        const units = c.product.units.map(u => u.id);
        if (!units.length) continue;
        let worst: CheckStatus = "ok", due: Date | null = null, last: Date | null = null, lastPassed: boolean | null = null;
        const rank: Record<CheckStatus, number> = { failed: 4, overdue: 3, due: 2, first: 1, ok: 0 };
        for (const u of units) {
          const r = c.records.find(x => x.unitId === u);
          const st: CheckStatus = !r ? "first" : !r.passed ? "failed" : r.nextDue && daysTo(r.nextDue, now) < 0 ? "overdue" : r.nextDue && daysTo(r.nextDue, now) <= 30 ? "due" : "ok";
          if (rank[st] > rank[worst]) worst = st;
          if (r?.nextDue && (!due || r.nextDue < due)) due = r.nextDue;
          if (r && (!last || r.doneAt > last)) { last = r.doneAt; lastPassed = r.passed; }
        }
        lines.push({
          key: `ren${c.id}`, source: "rentals", id: null, name: `${checkName(c)}: ${c.product.name}`, company: codeOfEntity.get(c.product.entityId)!, place: null,
          often: c.intervalMonths ? intervalLabel(c.intervalMonths, "month") : "Once", last: iso(last), lastPassed, due: iso(due), status: worst,
          href: `/spaces/${c.product.entity.slug ?? ""}`, count: units.length,
        });
      }
    }
  }
  // Assets stage 2 (15 Dec 2026): checks on company kit (PAT, service, guards…), logged in Assets
  if (entityIds.length) {
    const { dueList } = await import("@/lib/assetChecks");
    for (const l of await dueList({ entityIds, now })) lines.push({
      key: `ast${l.checkId}`, source: "assets", id: null, name: `${l.name}: ${l.number} ${l.asset}`, company: codeOfEntity.get(l.entityId)!, place: l.location,
      often: intervalLabel(l.often, "month"), last: l.last, lastPassed: l.lastPassed, due: l.due, status: l.status === "never" ? "first" : l.status,
      href: `/assets/${encodeURIComponent(l.number)}`,
    });
  }
  const order: Record<CheckStatus, number> = { failed: 0, overdue: 1, due: 2, first: 3, ok: 4 };
  lines.sort((a, b) => order[a.status] - order[b.status] || (a.due ?? "9").localeCompare(b.due ?? "9"));

  // Failed checks' open actions
  const open = await prisma.hsCheckRecord.findMany({
    where: { passed: false, actionDoneAt: null, check: { companyId: { in: companies.map(c => c.id) }, archived: false } },
    orderBy: [{ actionDue: "asc" }],
    select: { id: true, doneAt: true, actionText: true, actionOwnerId: true, actionDue: true, check: { select: { id: true, name: true, companyId: true } } },
  });
  const lead = access.admin || access.groupLead;
  return {
    me: { id: userId, lead, editCompanyIds: companies.filter(c => canEdit(access, c.id)).map(c => c.id) },
    companies: companies.map(c => ({ id: c.id, code: c.code, name: c.name })),
    staff: staff.map(s => ({ id: s.id, name: s.name || s.email })),
    lines,
    actions: open.map(a => ({
      recordId: a.id, checkId: a.check.id, check: a.check.name, company: byId.get(a.check.companyId)!.code, failedAt: a.doneAt.toISOString(), text: a.actionText ?? "",
      owner: a.actionOwnerId ? (nameOf.get(a.actionOwnerId) ?? null) : null, ownerId: a.actionOwnerId, due: iso(a.actionDue),
      overdue: !!a.actionDue && daysTo(a.actionDue, now) < 0, canClose: lead || a.actionOwnerId === userId || canEdit(access, a.check.companyId),
    })),
  };
}
export type ChecksPage = Awaited<ReturnType<typeof checksPage>>;

/** One site check with its history (newest first), for its page and the phone form. */
export async function checkDetail(id: number, userId: number, role: string, limit: number[] | null, now = new Date()) {
  const [access, all] = await Promise.all([hsAccess(userId, role), hsCompanies()]);
  const companies = visibleCompanies(all, limit);
  const c = await prisma.hsCheck.findUnique({
    where: { id },
    include: { records: { orderBy: [{ doneAt: "desc" }, { id: "desc" }], take: 50, include: { photos: { select: { id: true, name: true } } } } },
  });
  const company = c ? companies.find(x => x.id === c.companyId) : null;
  if (!c || !company) return null;
  const ids = [...new Set([c.ownerId, ...c.records.flatMap(r => [r.actionOwnerId, r.actionDoneById])].filter((x): x is number => !!x))];
  const names = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } })).map(u => [u.id, u.name || u.email]));
  const s = checkStatus(c, c.records[0] ?? null, now);
  const lead = access.admin || access.groupLead;
  const staff = await prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } });
  return {
    me: { id: userId, edit: canEdit(access, c.companyId), lead },
    staff: staff.map(x => ({ id: x.id, name: x.name || x.email })),
    check: {
      id: c.id, name: c.name, place: c.place, every: c.every, unit: c.unit, often: isUnit(c.unit) ? intervalLabel(c.every, c.unit) : c.unit, doneBy: c.doneBy,
      items: readItems(c.items), ownerId: c.ownerId, owner: c.ownerId ? (names.get(c.ownerId) ?? null) : null, firstDue: c.firstDue.toISOString(), archived: c.archived,
      company: { id: company.id, code: company.code, name: company.name }, status: s.status, due: s.due.toISOString(),
    },
    records: c.records.map(r => ({
      id: r.id, doneAt: r.doneAt.toISOString(), byName: r.byName, passed: r.passed, notes: r.notes, nextDue: r.nextDue.toISOString(),
      answers: (() => { try { return JSON.parse(r.answers) as { item: string; ok: boolean; note: string | null }[]; } catch { return []; } })(),
      photos: r.photos, action: r.passed ? null : {
        text: r.actionText, ownerId: r.actionOwnerId, owner: r.actionOwnerId ? (names.get(r.actionOwnerId) ?? null) : null, due: iso(r.actionDue),
        doneAt: iso(r.actionDoneAt), doneBy: r.actionDoneById ? (names.get(r.actionDoneById) ?? null) : null, note: r.actionNote,
        canClose: !r.actionDoneAt && (lead || r.actionOwnerId === userId || canEdit(access, c.companyId)),
      },
    })),
  };
}
export type CheckDetail = NonNullable<Awaited<ReturnType<typeof checkDetail>>>;
