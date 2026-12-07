import { run, BASE } from "./lib.mjs";
import { qualState, cleanSkills, readSkills, readUnavailable, isoDay, daysOverlap, isQualKind } from "../lib/crewCore.ts";

// Replacing TeamTrack, stage 1a (7 Dec 2026): a person's profile. Skills, qualifications with a scanned copy and
// expiry, can't-work dates, and past work. Own test person, removed at the end (with any uploaded copy).
export default () => run("crew-people", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Rules ───────────────────────────────────────────────────────────────
  const today = new Date("2026-12-07T10:00:00Z");
  ok(qualState("2026-12-07", today) === "expiring" && qualState("2026-12-06", today) === "expired", "a ticket is good for the whole of its last day, red the day after");
  ok(qualState("2027-02-05", today) === "expiring" && qualState("2027-02-06", today) === "valid" && qualState(null, today) === "none", "amber within 60 days, green after, nothing without a date");
  ok(JSON.stringify(cleanSkills([" Rigger ", "rigger", "", 4, "Follow  spot"])) === '["Rigger","Follow spot"]' && cleanSkills("Rigger") === null, "skills are tidied and repeats dropped");
  ok(cleanSkills(Array.from({ length: 20 }, (_, i) => `Skill ${i}`)).length === 12 && readSkills("not json").length === 0, "at most 12 skills; a broken list reads as none");
  ok(isoDay("2026-02-30") === null && isoDay("2026-02-28") === "2026-02-28", "only real dates are accepted");
  const one = readUnavailable({ startDate: "2026-12-24" });
  ok(!("error" in one) && one.endDate === "2026-12-24", "a single day off needs only the first date");
  ok("error" in readUnavailable({ startDate: "2026-12-24", endDate: "2026-12-20" }) && "error" in readUnavailable({ startDate: "2026-01-01", endDate: "2027-06-01" }), "the end can't be before the start, and a year at most");
  ok(daysOverlap("2026-12-20", "2026-12-24", "2026-12-24", "2026-12-30") && !daysOverlap("2026-12-20", "2026-12-23", "2026-12-24", "2026-12-30"), "day ranges overlap on a shared day only");
  ok(isQualKind("ipaf") && !isQualKind("toString"), "only listed kinds of qualification");

  let crewId = null;
  try {
    const a = await login(admin.email);
    const m = await login(member.email);
    const p = await db.crew.create({ data: { name: "Crew People Test Electrician", discipline: "Electrician", workerType: "crew", isFreelance: false, insuranceExpiry: new Date(Date.now() + 20 * 86_400_000) } });
    crewId = p.id;
    const form = (who, url, fields, file) => {
      const fd = new FormData();
      for (const [k, v] of Object.entries(fields)) fd.append(k, String(v));
      if (file) fd.append("file", file);
      return fetch(`${BASE}${url}`, { method: "POST", body: fd, headers: { cookie: who.cookie } });
    };

    // ── Profile ───────────────────────────────────────────────────────────
    let r = await a(`/api/crew/${crewId}/profile`);
    let d = await json(r);
    ok(r.status === 200 && d.name === p.name && d.canEdit === true && d.insurance.state === "expiring", "an admin sees the profile, with insurance running out flagged");
    r = await m(`/api/crew/${crewId}/profile`);
    d = await json(r);
    ok(r.status === 200 && d.canEdit === false, "Productions without Crew can look but not change");
    ok((await anon(`/api/crew/${crewId}/profile`)).status !== 200, "not without signing in");
    ok((await (await login(freelancer.email))(`/api/crew/${crewId}/profile`)).status === 403, "not for a freelancer login");
    ok((await a("/api/crew/999999/profile")).status === 404, "a missing person is not found");

    // ── Skills ────────────────────────────────────────────────────────────
    r = await a(`/api/crew/${crewId}/skills`, { method: "PUT", body: JSON.stringify({ skills: ["Rigger", "rigger", "Follow spot"] }) });
    d = await json(r);
    ok(r.status === 200 && d.skills.join() === "Rigger,Follow spot", "skills are saved without repeats");
    ok((await db.crew.findUnique({ where: { id: crewId } })).name === p.name, "saving skills leaves the rest of the record alone");
    ok((await m(`/api/crew/${crewId}/skills`, { method: "PUT", body: JSON.stringify({ skills: [] }) })).status === 403, "changing skills needs the Crew area");

    // ── Qualifications ────────────────────────────────────────────────────
    ok((await form(a, `/api/crew/${crewId}/qualifications`, { kind: "ipaf", title: "" })).status === 400, "a qualification needs a name");
    ok((await form(a, `/api/crew/${crewId}/qualifications`, { kind: "wizard", title: "Magic" })).status === 400, "and a listed kind");
    ok((await form(a, `/api/crew/${crewId}/qualifications`, { kind: "ipaf", title: "IPAF", issuedAt: "2026-05-01", expiresAt: "2026-01-01" })).status === 400, "it can't run out before it was issued");
    ok((await form(a, `/api/crew/${crewId}/qualifications`, { kind: "ipaf", title: "IPAF" }, new File(["x"], "card.exe", { type: "application/x-msdownload" }))).status === 400, "only a PDF or a photo can be uploaded");
    ok((await form(m, `/api/crew/${crewId}/qualifications`, { kind: "ipaf", title: "IPAF" })).status === 403, "adding one needs the Crew area");
    const pdf = new File(["%PDF-1.4 crew people test"], "ipaf-card.pdf", { type: "application/pdf" });
    r = await form(a, `/api/crew/${crewId}/qualifications`, { kind: "ipaf", title: "IPAF 3a and 3b", number: "IP-123", issuedAt: "2025-03-01", expiresAt: "2030-03-01" }, pdf);
    d = await json(r);
    const q = d.qualifications?.find(x => x.title === "IPAF 3a and 3b");
    ok(r.status === 201 && q?.state === "valid" && q.file?.name === "ipaf-card.pdf" && q.number === "IP-123", "an admin adds a ticket with a scanned copy");
    r = await m(`/api/crew/qualifications/${q.id}/file`);
    ok(r.status === 200 && (await r.text()).startsWith("%PDF"), "anyone who can see the directory can open the copy");
    r = await a(`/api/crew/qualifications/${q.id}`, { method: "PUT", body: JSON.stringify({ expiresAt: new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10) }) });
    d = await json(r);
    ok(r.status === 200 && d.qualifications.find(x => x.id === q.id)?.state === "expiring", "changing the expiry turns it amber");
    ok((await a(`/api/crew/qualifications/${q.id}`, { method: "PUT", body: JSON.stringify({ expiresAt: "2020-01-01" }) })).status === 400, "the expiry can't move before the issue date");
    ok((await m(`/api/crew/qualifications/${q.id}`, { method: "DELETE" })).status === 403, "removing one needs the Crew area");

    // ── Can't work ────────────────────────────────────────────────────────
    ok((await a(`/api/crew/${crewId}/unavailable`, { method: "POST", body: JSON.stringify({ startDate: "2026-13-01" }) })).status === 400, "a made-up date is refused");
    const next = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    r = await a(`/api/crew/${crewId}/unavailable`, { method: "POST", body: JSON.stringify({ startDate: next, reason: "Holiday" }) });
    d = await json(r);
    const block = d.unavailable?.[0];
    ok(r.status === 201 && block?.startDate === next && block.endDate === next && block.reason === "Holiday" && block.past === false, "a day off is added");
    ok((await m(`/api/crew/${crewId}/unavailable`, { method: "POST", body: JSON.stringify({ startDate: next }) })).status === 403, "adding days off needs the Crew area");
    r = await a(`/api/crew/unavailable/${block.id}`, { method: "DELETE" });
    ok(r.status === 200 && (await json(r)).unavailable.length === 0, "and removed");

    // ── Directory and tidy-up ─────────────────────────────────────────────
    const list = await json(await a("/api/crew"));
    ok(list.find(x => x.id === crewId)?.skills === '["Rigger","Follow spot"]', "the directory list carries the skills for its search");
    r = await a(`/api/crew/qualifications/${q.id}`, { method: "DELETE" });
    ok(r.status === 200 && (await json(r)).qualifications.length === 0 && (await a(`/api/crew/qualifications/${q.id}/file`)).status === 404, "removing a qualification removes its copy");
  } finally {
    if (crewId) {
      const left = await db.crewQualification.findMany({ where: { crewId }, select: { id: true } });
      if (left.length) await db.crewQualification.deleteMany({ where: { crewId } }).catch(() => {});
      await db.crew.delete({ where: { id: crewId } }).catch(() => {});
    }
    await db.crew.deleteMany({ where: { name: { startsWith: "Crew People Test" } } }).catch(() => {});
  }
});
