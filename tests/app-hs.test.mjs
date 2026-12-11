import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { band, phoneIn, signRoute, stepText } from "../mobile/src/lib/hs.ts";

// PSG Hub phone app, stage 7i (11 Dec 2026): group H&S on the phone ("My H&S"). The app uses the Hub's own
// /api/hs routes with the phone's token: My H&S lists what to sign, my tickets and the companies to report
// to; a report goes to any company and reopens the risk assessment it names; a risk assessment, a toolbox
// talk and the policy are signed from the phone; a show H&S pack is only open to people on its read list.
// The website's own tests (hs-*) cover the rules in depth. Own test data (example.test, "ZZ AH"), removed.
export default () => run("app-hs", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`; // its own address for the phone sign-in limit
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");

  // ── Rules (the app's own helpers) ───────────────────────────────────────
  ok(signRoute({ key: "policy3" }) === "/hs/policy" && signRoute({ key: "ra12" }) === "/hs/ra/12" && signRoute({ key: "pack4" }) === "/hs/pack/4" && signRoute({ key: "tb9" }) === null, "each line to sign opens its own screen (toolbox talks sign in place)");
  ok(phoneIn("First aider: Sam Lee 07700 900123") === "07700900123" && phoneIn("Assembly point: car park") === null, "a number in a site's arrangements can be rung");
  ok(band(2, 3)?.band === "low" && band(3, 4)?.band === "medium" && band(4, 4)?.band === "high" && band(5, 5)?.score === 25 && band(0, 3) === null && band(null, 3) === null, "risk before and after: likelihood × severity, banded as the Hub bands it");
  ok(stepText({ title: "Rig the truss", detail: "Two on the chain hoist", who: "LX crew" }) === "Rig the truss: Two on the chain hoist (LX crew)" && stepText({ title: "Clear the stage", detail: "", who: "" }) === "Clear the stage", "a method statement step reads as one line");

  const tag = crypto.randomBytes(4).toString("hex");
  const email = `app-hs-${tag}@example.test`;
  const sto = await db.hsCompany.findUnique({ where: { code: "STO" } });
  const made = { users: [], ras: [], talks: [], tickets: [], policy: null, read: false };
  try {
    const pat = await db.user.create({ data: { email, name: `ZZ AH Pat ${tag}`, role: "member", passwordHash: "x" } });
    made.users.push(pat.id);
    // STO has no Hub space locally, so reports go straight to the H&S company
    if (sto.entityId) await db.hsCompany.update({ where: { id: sto.id }, data: { entityId: null } });
    const ra = await db.hsRiskAssessment.create({ data: {
      companyId: sto.id, ref: `ZZ AH ${tag}`, title: `ZZ AH Container stacking ${tag}`, status: "current", location: "Cockshute yard", reviewDue: new Date(Date.now() + 200 * 86400e3),
      assessedName: "ZZ Assessor", assessedAt: new Date(), counterName: "ZZ Director", counterAt: new Date(),
      hazards: { create: [{ sortOrder: 1, hazard: "ZZ AH Containers toppling", likelihood: 3, severity: 5, controls: "Twist-locks on every corner", revisedLikelihood: 1, revisedSeverity: 5 }] },
      readers: { create: [{ userId: pat.id, name: pat.name, sortOrder: 1 }] },
    } });
    made.ras.push(ra.id);
    const talk = await db.hsToolboxTalk.create({ data: { companyId: sto.id, topic: `ZZ AH Forklift safety ${tag}`, givenOn: new Date(Date.now() - 86400e3), givenByName: "ZZ Lead", attendees: { create: [{ userId: pat.id, name: pat.name }] } } });
    made.talks.push(talk.id);
    const type = await db.hsTicketType.findFirst({ where: { archived: false } });
    if (type) made.tickets.push((await db.hsTicket.create({ data: { typeId: type.id, userId: pat.id, title: "ZZ AH ticket", expiresAt: new Date(Date.now() + 20 * 86400e3) } })).id);
    // The policy in force: use the real one if there is one, or issue a test one for the run
    let policy = await db.hsPolicyVersion.findFirst({ where: { status: "issued" }, orderBy: { number: "desc" } });
    if (!policy) {
      const top = await db.hsPolicyVersion.aggregate({ _max: { number: true } });
      policy = await db.hsPolicyVersion.create({ data: { number: (top._max.number ?? 0) + 1, status: "issued", statement: "ZZ AH statement", generalPolicy: "ZZ AH general", arrangementsText: "ZZ AH arrangements", issuedAt: new Date(), signedName: "ZZ Director", publicToken: crypto.randomBytes(12).toString("hex") } });
      made.policy = policy.id;
    }

    // Signed in on a phone, as the app does
    await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:468031`), expiresAt: new Date(Date.now() + 600_000) } });
    const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code: "468031", app: "psg", deviceName: "Test phone", platform: "ios" }) }));
    ok(typeof v.token === "string", "Pat signs in on the phone");
    const p = (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

    // ── My H&S ──
    let me = await json(await p("/api/hs/me"));
    const raLine = me.toSign?.find(t => t.key === `ra${ra.id}`), talkLine = me.toSign?.find(t => t.talkId === talk.id);
    ok(raLine?.status === "sign" && talkLine?.status === "sign" && me.toSign.some(t => t.key === `policy${policy.id}`), "My H&S: the risk assessment, the toolbox talk and the policy to sign");
    ok(!type || me.tickets.some(t => t.name === type.name && t.state === "expiring"), "my ticket, flagged as expiring soon");
    ok(me.companies.some(c => c.id === sto.id) && Array.isArray(me.sites), "the companies to report to, and the sites");

    // ── Report something, naming the risk assessment ──
    const opts = await json(await p("/api/hs/ras/options"));
    ok(opts.ras?.some(r => r.id === ra.id && r.company === "STO"), "the risk assessments a report can name");
    const report = { kind: "hazard", occurredAt: new Date(Date.now() - 600e3).toISOString(), description: `ZZ AH Twist-lock missing ${tag}`, location: "Row B", reporterName: pat.name, venueName: null, raId: ra.id, photos: [] };
    ok((await p(`/api/hs/companies/${sto.id}/incidents`, { ...report, description: "" })).status === 400, "a report with nothing said about it is turned away");
    const r = await p(`/api/hs/companies/${sto.id}/incidents`, report);
    const inc = await json(r);
    ok(r.status === 201 && /^INC-/.test(inc.ref), "a hazard reported from the phone");
    const filed = await db.incident.findUnique({ where: { id: inc.id } });
    ok(filed?.hsCompanyId === sto.id && filed.raId === ra.id && filed.reportedById === pat.id, "filed to the company as Pat, linked to the risk assessment");
    ok((await db.hsRiskAssessment.findUnique({ where: { id: ra.id } })).reviewDue <= new Date(), "the risk assessment is reopened for review");
    me = await json(await p("/api/hs/me"));
    ok(me.reported?.some(x => x.id === inc.id && x.kind === "hazard"), "it's under What I've reported");

    // ── Read and sign ──
    const view = await json(await p(`/api/hs/ras/${ra.id}`));
    ok(view.ra?.hazards?.[0]?.hazard === "ZZ AH Containers toppling" && view.me?.reader?.signedAt === null && view.bands?.lowMax > 0, "the risk assessment reads on the phone with its hazards and bands");
    ok((await p(`/api/hs/ras/${ra.id}/readers`, { confirm: false })).status === 400, "signing needs the I've read it tick");
    // A report reopens the assessment for review but it stays in force, so it can still be read and signed
    ok((await p(`/api/hs/ras/${ra.id}/readers`, { confirm: true, position: "Yard hand" })).status === 200, "Pat signs the risk assessment");
    const reader = await db.hsRaReader.findFirst({ where: { assessmentId: ra.id, userId: pat.id } });
    ok(!!reader?.signedAt && reader.position === "Yard hand", "signed, with Pat's position");
    ok((await p(`/api/hs/toolbox/${talk.id}/sign`, {})).status === 200 && !!(await db.hsToolboxAttendee.findFirst({ where: { talkId: talk.id, userId: pat.id } })).signedAt, "Pat signs the toolbox talk they were at");
    const pol = await json(await p("/api/hs/policy"));
    ok(pol.current?.id === policy.id && pol.me?.readAt === null, "the policy in force reads on the phone, not yet signed");
    ok((await p("/api/hs/policy/read", { versionId: policy.id, confirm: true })).status === 200, "Pat signs the policy");
    made.read = true;
    me = await json(await p("/api/hs/me"));
    ok([`ra${ra.id}`, `policy${policy.id}`].every(k => me.toSign.find(t => t.key === k)?.status === "signed") && me.toSign.find(t => t.talkId === talk.id)?.status === "signed", "My H&S shows all three signed");

    // ── A show pack Pat isn't asked to read ──
    const pack = await db.hsShowPack.findFirst({ where: { readers: { none: { userId: pat.id } } }, select: { id: true } });
    if (pack) ok((await p(`/api/crew-app/hs-packs/${pack.id}`)).status === 404 && (await p(`/api/crew-app/hs-packs/${pack.id}`, {})).status === 404, "a show pack Pat isn't on the read list for stays closed");
  } finally {
    await db.incident.deleteMany({ where: { description: { startsWith: "ZZ AH" } } }).catch(() => {});
    if (made.read) await db.hsPolicyRead.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    if (made.policy) await db.hsPolicyVersion.delete({ where: { id: made.policy } }).catch(() => {});
    await db.hsTicket.deleteMany({ where: { id: { in: made.tickets } } }).catch(() => {});
    await db.hsToolboxTalk.deleteMany({ where: { id: { in: made.talks } } }).catch(() => {});
    await db.hsRiskAssessment.deleteMany({ where: { id: { in: made.ras } } }).catch(() => {});
    await db.notification.deleteMany({ where: { OR: [{ userId: { in: made.users } }, { title: { contains: "ZZ AH" } }, { body: { contains: "ZZ AH" } }] } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email } }).catch(() => {});
    await db.appDevice.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
    if (sto.entityId) await db.hsCompany.update({ where: { id: sto.id }, data: { entityId: sto.entityId } }).catch(() => {});
  }
});
