import { run } from "./lib.mjs";
import { readTwsDetails, parseTws, twsLines } from "../lib/crewSignupCore.ts";
import { typesFor } from "../lib/hsTrainingCore.ts";

// TWS freelancer form (10 Dec 2026, /join-tws): the workshop's own public sign-up. Lands in the same
// Sign-ups list, tagged TWS; approving carries the tickets onto their record (marked "card not seen yet")
// and the rest into their notes. example.test addresses only; everything made here is removed at the end.
export default () => run("tws-signup", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , , admin] = users;
  const json = r => r.json().catch(() => ({}));
  const post = (path, body, ip) => anon(path, { method: "POST", headers: { "Content-Type": "application/json", ...(ip ? { "x-forwarded-for": ip } : {}) }, body: JSON.stringify(body) });

  // ── Rules ───────────────────────────────────────────────────────────────
  const types = new Map([[1, "Forklift"], [2, "IPAF"]]);
  const machines = new Set([7]);
  let t = readTwsDetails({ tickets: [{ typeId: 1, expiresAt: "2028-03-01" }, { typeId: 1 }, { typeId: 99 }, { name: " Coded  welder " }, { name: "" }], machineIds: [7, 8, "7"], ownTools: true, ownVan: "on", insurance: true, insuranceExpiry: "2027-06-30", availability: ["weekdays", "toString", "weekdays"], travel: "hour" }, types, machines);
  ok(!("error" in t) && t.tws.tickets.length === 2 && t.tws.tickets[0].name === "Forklift" && t.tws.tickets[0].expiresAt === "2028-03-01" && t.tws.tickets[1].typeId === null && t.tws.tickets[1].name === "Coded welder", "tickets are tidied: known types by id, others by name, no doubles or blanks");
  ok(!("error" in t) && t.tws.machineIds.join() === "7" && t.tws.ownTools && t.tws.ownVan && !t.tws.licence && t.tws.availability.join() === "weekdays" && t.tws.travel === "hour", "only machines and choices on offer are kept");
  ok("error" in readTwsDetails({ tickets: [{ typeId: 2, expiresAt: "2027-02-30" }] }, types, machines) && "error" in readTwsDetails({ insurance: true, insuranceExpiry: "soon" }, types, machines), "a bad date is refused");
  t = readTwsDetails({ insurance: false, insuranceExpiry: "nonsense" }, types, machines);
  ok(!("error" in t) && t.tws.insuranceExpiry === null && t.tws.travel === null, "no insurance means no expiry asked for");
  ok(parseTws("{}") === null && parseTws("not json") === null, "a PSG sign-up has no TWS answers");
  const lines = twsLines({ ...readTwsDetails({ tickets: [{ typeId: 1, expiresAt: "2028-03-01" }], insurance: true, availability: ["weekends"], travel: "stay" }, types, machines).tws, machineIds: [7] }, new Map([[7, "Panel saw"]]));
  ok(lines.some(l => l.includes("Forklift (to 1 Mar 2028)")) && lines.some(l => l === "Has used: Panel saw.") && lines.some(l => l.includes("insurance: yes")) && lines.some(l => l.includes("Weekends") && l.includes("stay over")), "the answers read as plain lines");
  ok(typesFor({ kind: "other", title: "Forklift (from sign-up, card not seen yet)" }, [{ id: 5, name: "Forklift", kinds: "", words: "" }]).join() === "5" && typesFor({ kind: "other", title: "Forklift truck" }, [{ id: 5, name: "Forklift", kinds: "", words: "" }]).length === 0, "a ticket named after a ticket type counts for the H&S matrix");

  const EMAIL = "tws-signup-test@example.test";
  const IP = `10.8.${Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 200)}`;
  const made = { entity: null, machines: [], type: null, crew: [] };
  try {
    // The TWS company and a machine and ticket type to choose (made here if the local database has none)
    let tws = await db.entity.findUnique({ where: { slug: "tws" } });
    if (!tws) tws = made.entity = await db.entity.create({ data: { name: "ZZ TWS sign-up test", shortName: "ZZTWS", slug: "tws", hasSpace: true, spaceKind: "workshop" } });
    const saw = await db.machine.create({ data: { entityId: tws.id, name: "ZZ Sign-up panel saw" } });
    const gone = await db.machine.create({ data: { entityId: tws.id, name: "ZZ Sign-up old saw", archived: true } });
    made.machines.push(saw.id, gone.id);
    const tt = made.type = await db.hsTicketType.create({ data: { name: "ZZ Sign-up forklift", kinds: "other" } });

    // ── The page and its lists ────────────────────────────────────────────
    let r = await anon("/join-tws");
    const html = await r.text();
    ok(r.status === 200 && html.includes("Freelance at TWS") && html.includes("tws-logo.png"), "the TWS form opens without a login, in TWS's look");
    const lists = await json(await anon("/api/crew-signup?form=tws"));
    ok(lists.tickets?.some(x => x.id === tt.id) && lists.machines?.some(m => m.id === saw.id) && !lists.machines.some(m => m.id === gone.id), "it offers the ticket types and the TWS machines in use");
    ok(!("tickets" in (await json(await anon("/api/crew-signup")))), "the PSG forms don't get those lists");

    // ── Sending it ────────────────────────────────────────────────────────
    const form = { form: "tws", name: "TWS Signup Test", email: EMAIL, discipline: "Scenic Carpenter", skills: "Welder", agree: true, worksFor: "psg", workerType: "crew", hsPolicy: true };
    const policy = await (await anon("/api/hs-policy")).json().catch(() => null);
    const withPolicy = b => (policy?.publicToken ? { ...b, hsPolicyToken: policy.publicToken } : b);
    ok((await post("/api/crew-signup", withPolicy({ ...form, tws: { insurance: true, insuranceExpiry: "31/12/2027" } }), IP)).status === 400, "a bad insurance date is refused");
    r = await post("/api/crew-signup", withPolicy({ ...form, tws: { tickets: [{ typeId: tt.id, expiresAt: "2028-03-01" }, { name: "Coded welder" }], machineIds: [saw.id, gone.id], ownTools: true, licence: true, insurance: true, insuranceExpiry: "2027-12-31", availability: ["weekdays"], travel: "local" } }), IP);
    const row = await db.crewSignup.findFirst({ where: { email: EMAIL } });
    ok(r.status === 201 && row?.form === "tws" && row.worksFor === "tws" && row.workerType === "freelancer", "it's saved as a TWS freelancer, whatever the browser sends");
    const saved = parseTws(row?.twsDetails);
    ok(saved?.tickets.length === 2 && saved.machineIds.join() === String(saw.id) && saved.ownTools && saved.insuranceExpiry === "2027-12-31", "with the workshop answers (an out-of-use machine dropped)");

    // ── The Sign-ups list ─────────────────────────────────────────────────
    await anon(`/join-crew/confirm/${row.token}`);
    ok((await db.notification.count({ where: { userId: admin.id, kind: "crew_signup", title: { contains: "TWS Signup Test wants to join the TWS" } } })) >= 1, "the Crew people are told it's for TWS");
    const a = await login(admin.email);
    const mine = (await json(await a("/api/crew/signups"))).signups?.find(s => s.email === EMAIL);
    ok(mine?.form === "tws" && mine.tws?.some(l => l.includes("ZZ Sign-up forklift (to 1 Mar 2028)")) && mine.tws.some(l => l === "Has used: ZZ Sign-up panel saw.") && !("twsDetails" in mine), "it shows in the Sign-ups list tagged TWS, with the answers in plain words");

    // ── Approving ─────────────────────────────────────────────────────────
    r = await a(`/api/crew/signups/${mine.id}`, { method: "POST", body: JSON.stringify({ action: "approve", workerType: "freelancer" }) });
    const d = await json(r);
    const crew = await db.crew.findUnique({ where: { id: d.crewId ?? 0 }, include: { qualifications: true } });
    if (crew) made.crew.push(crew.id);
    ok(r.status === 200 && crew?.worksFor === "tws" && crew.workerType === "freelancer" && crew.discipline === "Scenic Carpenter", "approving adds them as a TWS freelancer");
    ok(crew?.notes?.includes("From the TWS sign-up form:") && crew.notes.includes("Brings: own hand tools, full driving licence.") && crew.notes.includes("runs out 31 Dec 2027"), "the answers go into their notes");
    const q = crew?.qualifications.find(x => x.title.startsWith("ZZ Sign-up forklift"));
    ok(crew?.qualifications.length === 2 && q?.title.endsWith("(from sign-up, card not seen yet)") && q.expiresAt?.toISOString().startsWith("2028-03-01") && crew.qualifications.some(x => x.kind === "other" && x.title.startsWith("Coded welder")), "their tickets go onto their record, marked as not seen yet");
    ok(crew?.insuranceExpiry == null, "insurance isn't marked as held until the certificate comes in");
  } finally {
    await db.crewQualification.deleteMany({ where: { crewId: { in: made.crew } } }).catch(() => {});
    await db.crewSignup.deleteMany({ where: { email: { startsWith: "tws-signup-" } } }).catch(() => {});
    await db.crew.deleteMany({ where: { email: { startsWith: "tws-signup-" } } }).catch(() => {});
    await db.notification.deleteMany({ where: { kind: "crew_signup", title: { contains: "TWS Signup Test" } } }).catch(() => {});
    if (made.type) await db.hsTicketType.delete({ where: { id: made.type.id } }).catch(() => {});
    await db.machine.deleteMany({ where: { id: { in: made.machines } } }).catch(() => {});
    if (made.entity) await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
  }
});
