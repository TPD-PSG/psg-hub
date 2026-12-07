import crypto from "crypto";
import { run } from "./lib.mjs";
import { parseCsv, readTeamtrack, cleanEmail, cleanPhone, historyNote } from "../lib/teamtrackImportCore.ts";

// Replacing TeamTrack, stage 6 (7 Dec 2026): importing people from a TeamTrack freelancer export, dry
// run first. Made-up people only (example.test); never the real export. Removed at the end.
export default () => run("teamtrack-import", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const tag = crypto.randomBytes(3).toString("hex");
  const base = 900000 + crypto.randomInt(0, 90000);
  const HEAD = `"ID","First Name","Last Name","Email","Phone","Group","Skills","Jobs Worked","Shifts Worked","12+ Hour Shifts Worked","Last Used"`;
  const row = (id, first, last, email, phone, group, jobs = "", shifts = "", long = "", last2 = "") => [id, first, last, email, phone, group, "", jobs, shifts, long, last2].map(v => `"${v}"`).join(",");

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(parseCsv(`"a","b ""c""",d\r\n"x,y",,z\n`).map(r => r.join("|")).join("/") === `a|b "c"|d/x,y||z`, "CSV: quotes, commas in quotes, empty cells, Windows line ends");
  ok(cleanPhone("7922636007").phone === "07922 636007" && cleanPhone("+447448897607").phone === "07448 897607" && cleanPhone("07368 528230").phone === "07368 528230", "UK mobiles tidied: a missing 0, +44, spaces");
  ok(cleanPhone("+353 879167625").problem?.includes("isn't a UK number") && cleanPhone("+353 879167625").phone === "+353 879167625", "other countries' numbers kept as typed and flagged");
  ok(cleanEmail("Someone@Example.TEST").email === "someone@example.test" && cleanEmail("a@gmail.con").problem?.includes("mistyped") && cleanEmail("a@gmail.con").email === "a@gmail.con" && cleanEmail("nope").email === null && cleanEmail("x@onecue.co").problem === null, "emails lower-cased; likely typos flagged, not changed; non-emails left off");
  ok(historyNote({ teamtrackId: 7, jobs: 16, shifts: 89, longShifts: 54, lastUsed: "2026-11-29", group: "Production Carp" }) === `From TeamTrack (ID 7, group "Production Carp"): 16 jobs, 89 shifts (54 over 12 hours), last used 29 Nov 2026.`
    && historyNote({ teamtrackId: 9, jobs: 0, shifts: 0, longShifts: 0, lastUsed: null, group: "Crew" }).includes("never booked"), "their TeamTrack history becomes a note");
  ok("error" in readTeamtrack(`"Name","Email"\n"a","b"`), "a file that isn't a TeamTrack export is refused");
  const read = readTeamtrack([HEAD, row(1, "Ann", "One", "a@example.test", "7700900001", "Crew", 2, 3, 0, "13/06/2026"), `"2","Ben","Two","","","Production Carp","","",""`, row(3, "Cat", "Three", "", "", "Production Electrics"), row(1, "Ann", "Again", "", "", "Crew"), row("", "No", "Id", "", "", "Crew"), row(4, "Dan", "Four", "d@example.test", "", "Lighting")].join("\n"));
  ok(read.rows?.length === 4 && read.skipped.length === 2 && read.skipped.some(x => x.why.includes("twice")), "rows read; duplicate IDs and rows without an ID skipped");
  const R = n => read.rows.find(x => x.teamtrackId === n);
  ok(R(1).workerType === "crew" && R(1).discipline === "Crew" && R(1).lastUsed === "2026-06-13" && R(2).workerType === "freelancer" && R(2).discipline === "Carpenter" && R(3).discipline === "Electrician", "Crew → crew; Production Carp/Electrics → freelancers (Carpenter, Electrician)");
  ok(R(2).problems.includes("No email or phone") && R(4).problems.some(p => p.includes(`"Lighting"`)) && R(4).workerType === "crew", "short rows read; unknown groups flagged and brought in as crew");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const [free, , , admin] = users;
  const json = r => r.json().catch(() => ({}));
  const made = [];
  try {
    const a = await login(admin.email), f = await login(free.email);
    const post = (who, body) => who("/api/crew/import/teamtrack", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
    // Already in the directory: Eve (same email, no phone) and Fay (same name, no email)
    const eve = await db.crew.create({ data: { name: `ZZ TT Eve ${tag}`, email: `tt-eve-${tag}@example.test`, discipline: "LX", workerType: "freelancer", notes: "Good with followspots." } });
    const fay = await db.crew.create({ data: { name: `ZZ TT Fay ${tag}`, discipline: "Crew", workerType: "crew", phone: "07700 900999" } });
    made.push(eve.id, fay.id);
    const csv = [HEAD,
      row(base + 1, "ZZ TT Eve", tag, `tt-eve-${tag}@example.test`, "07700900111", "Production Electrics", 3, 4, 1, "05/10/2026"),
      row(base + 2, "ZZ TT Fay", tag, `tt-fay-${tag}@example.test`, "7700900222", "Crew"),
      row(base + 3, "ZZ TT Gus", tag, `tt-gus-${tag}@example.con`, "+353 879167625", "Crew", 1, 1, 0, "06/06/2026"),
      row(base + 4, "ZZ TT Hal", tag, `tt-eve-${tag}@example.test`, "", "Production Carp"),
    ].join("\n");
    ok((await post(f, { csv })).status === 403, "freelancers can't import");
    ok((await post(a, { csv: "" })).status === 400, "a file is needed");

    let d = await json(await post(a, { csv }));
    const P = n => d.rows?.find(x => x.teamtrackId === base + n);
    ok(d.dryRun && d.summary.new === 2 && d.summary.update === 2 && (await db.crew.count({ where: { teamtrackId: { gte: base, lte: base + 9 } } })) === 0, "the dry run changes nothing: 2 new, 2 already here");
    ok(P(1).matchedOn === "email" && P(1).changes.join() === "TeamTrack ID,phone,TeamTrack history note" && P(1).problems.some(p => p.includes("freelancer")) === false, "Eve matched on email: fills the phone and TeamTrack ID");
    ok(P(2).matchedOn === "name" && P(2).changes.includes("email") && !P(2).changes.includes("phone"), "Fay matched on name: gets her email; her phone isn't overwritten");
    ok(P(3).action === "new" && P(3).problems.some(p => p.includes("mistyped")) && P(3).problems.some(p => p.includes("UK number")), "Gus is new, with his email and phone flagged");
    ok(P(4).action === "new", "Hal is new (his email is Eve's: it'll be left off)");

    d = await json(await post(a, { csv, apply: true }));
    const gus = await db.crew.findUnique({ where: { teamtrackId: base + 3 } }), hal = await db.crew.findUnique({ where: { teamtrackId: base + 4 } });
    if (gus) made.push(gus.id); if (hal) made.push(hal.id);
    const eve2 = await db.crew.findUnique({ where: { id: eve.id } }), fay2 = await db.crew.findUnique({ where: { id: fay.id } });
    ok(d.added === 2 && d.updated === 2, "imported: 2 added, 2 updated");
    ok(gus?.workerType === "crew" && gus.discipline === "Crew" && gus.worksFor === "psg" && gus.notes.includes("1 job") && gus.email === `tt-gus-${tag}@example.con`, "Gus comes in as crew, with his TeamTrack history");
    ok(hal?.workerType === "freelancer" && hal.isFreelance && hal.discipline === "Carpenter" && hal.email === null && hal.notes.includes("already on someone else"), "Hal comes in as a freelancer carpenter, without the email that's Eve's");
    ok(eve2.teamtrackId === base + 1 && eve2.phone === "07700 900111" && eve2.workerType === "freelancer" && eve2.notes.startsWith("Good with followspots.") && eve2.notes.includes("From TeamTrack"), "Eve: gaps filled, her notes kept and added to");
    ok(fay2.email === `tt-fay-${tag}@example.test` && fay2.phone === "07700 900999", "Fay: email added, phone kept");
    d = await json(await post(a, { csv }));
    ok(d.summary.new === 0 && d.summary.update === 0 && d.summary.same === 4, "importing the same file again changes nothing");
  } finally {
    await db.crew.deleteMany({ where: { OR: [{ id: { in: made } }, { teamtrackId: { gte: base, lte: base + 9 } }, { name: { contains: `ZZ TT` }, notes: { contains: "From TeamTrack" } }] } }).catch(() => {});
  }
});
