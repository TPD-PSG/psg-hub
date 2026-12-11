import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { addDaysIso, checkIdFromCode, formPassed, logBody, readNames } from "../mobile/src/lib/hsChecks.ts";

// PSG Hub phone app, stage 7k (11 Dec 2026): site checks and toolbox talks on the phone. The app reads the
// due list, scans a check's QR label (the Hub link printed on it), logs the check with photos (a fail
// needs an action: what, who, by when), and whoever it's down to marks the action done. Toolbox talks are
// recorded with who was there. The Hub prints the QR labels. All through the Hub's own /api/hs routes;
// hs-checks and hs-incidents cover the rules in depth. Own test data (example.test, "ZZ AK"), removed.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAAABJRU5ErkJggg==";

export default () => run("app-checks", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");

  // ── The app's own helpers ──────────────────────────────────────────────
  ok(checkIdFromCode("https://hub.production-solutions.group/health-safety/checks/42?log=1") === 42 && checkIdFromCode("http://localhost:3000/health-safety/checks/7") === 7, "a check label's QR opens that check");
  ok(checkIdFromCode("https://hub.production-solutions.group/storage/items/S-001") === null && checkIdFromCode("/health-safety/checks/12abc") === null && checkIdFromCode("") === null, "any other QR isn't taken for a check");
  const form = (over = {}) => ({ doneOn: "2026-12-11", passed: null, answers: { Feet: { ok: true, note: "" }, Rungs: { ok: true, note: "" } }, notes: "", actionText: "", actionOwnerId: null, actionDue: "2026-12-18", ...over });
  ok("error" in logBody(["Feet", "Rungs"], form({ answers: { Feet: { ok: true, note: "" }, Rungs: { ok: null, note: "" } } })) && formPassed(["Feet", "Rungs"], form({ answers: { Feet: { ok: true, note: "" }, Rungs: { ok: null, note: "" } } })) === null, "every line needs an answer");
  const failed = form({ answers: { Feet: { ok: true, note: "" }, Rungs: { ok: false, note: " cracked " } } });
  ok(formPassed(["Feet", "Rungs"], failed) === false && "error" in logBody(["Feet", "Rungs"], failed) && "error" in logBody(["Feet", "Rungs"], { ...failed, actionText: "Bin it" }), "one fail fails it, and then it needs what, who and by when");
  const fb = logBody(["Feet", "Rungs"], { ...failed, actionText: "Bin it", actionOwnerId: 5 });
  ok(!("error" in fb) && fb.json.answers[1].note === "cracked" && fb.json.actionOwnerId === 5 && fb.json.passed === undefined, "a complete failed log has each answer and the action");
  ok(logBody([], form({ passed: true })).json?.passed === true && "error" in logBody([], form()), "a check with no list is passed or failed as a whole");
  ok(addDaysIso("2026-12-28", 7) === "2027-01-04" && readNames("Sam Lee, Jo\nSam Lee\n ") .join("|") === "Sam Lee|Jo", "dates and names");

  // ── On the Hub, from a phone ───────────────────────────────────────────
  const [, , , admin] = users;
  const tag = crypto.randomBytes(4).toString("hex");
  const sto = await db.hsCompany.findUnique({ where: { code: "STO" } });
  const made = { users: [], check: null, talk: null };
  try {
    const dee = await db.user.create({ data: { email: `app-ak-dee-${tag}@example.test`, name: `ZZ AK Dee ${tag}`, role: "admin", passwordHash: "x" } });
    const pat = await db.user.create({ data: { email: `app-ak-pat-${tag}@example.test`, name: `ZZ AK Pat ${tag}`, role: "member", passwordHash: "x" } });
    const sam = await db.user.create({ data: { email: `app-ak-sam-${tag}@example.test`, name: `ZZ AK Sam ${tag}`, role: "member", passwordHash: "x" } });
    made.users.push(dee.id, pat.id, sam.id);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
    const check = await db.hsCheck.create({ data: { companyId: sto.id, name: `ZZ AK Ladder ${tag}`, place: "ZZ AK yard", every: 1, unit: "week", doneBy: "Site team", items: JSON.stringify(["Feet", "Rungs"]), ownerId: dee.id, firstDue: new Date(`${today}T12:00:00Z`) } });
    made.check = check.id;

    const phone = async (u, code) => {
      await db.appSignInCode.create({ data: { email: u.email, codeHash: sha(`${u.email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email: u.email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const d = await phone(dee, "418306"), p = await phone(pat, "602957");

    // The due list and the check
    let list = await json(await p("/api/hs/checks"));
    ok(list.lines?.some(l => l.source === "site" && l.id === check.id && l.status === "due") && list.staff?.some(s => s.id === dee.id), "Pat's phone lists the check as due today, with the staff to pick from");
    const one = await json(await p(`/api/hs/checks/${check.id}`));
    ok(one.check?.items?.join("|") === "Feet|Rungs" && one.check.ownerId === dee.id && one.records?.length === 0, "the check opens with its list and who it's down to");

    // Log it failed: an action is needed, then Dee is told
    const f = { ...failed, actionText: `ZZ AK take it out of use ${tag}`, actionOwnerId: dee.id, actionDue: addDaysIso(today, 7) };
    const half = logBody(["Feet", "Rungs"], { ...f, actionText: "" });
    ok("error" in half && (await p(`/api/hs/checks/${check.id}/log`, { ...fb.json, actionText: "", photos: [] })).status === 400, "the phone and the Hub both stop a fail with no action");
    const body = logBody(["Feet", "Rungs"], f).json;
    const r = await p(`/api/hs/checks/${check.id}/log`, { ...body, photos: [{ name: "rung.png", dataUrl: PNG }] });
    const rec = await db.hsCheckRecord.findFirst({ where: { checkId: check.id }, include: { photos: true } });
    const told = await db.notification.findFirst({ where: { userId: dee.id, kind: "hs_check" } });
    ok(r.status === 201 && rec?.passed === false && rec.byId === pat.id && rec.actionOwnerId === dee.id && rec.photos.length === 1 && JSON.parse(rec.answers)[1].note === "cracked", "Pat logs it failed from the phone, with a photo and the cracked rung");
    ok(!!told && told.title.includes(check.name), "Dee is told about the failed check");
    list = await json(await p("/api/hs/checks"));
    const act = list.actions?.find(a => a.recordId === rec.id);
    ok(list.lines.find(l => l.id === check.id)?.status === "failed" && act && !act.canClose, "it shows Failed, and Pat can't close Dee's action");
    ok((await p(`/api/hs/checks/records/${rec.id}`, { note: "x" }, "PATCH")).status === 403, "…the Hub agrees");
    ok((await json(await d("/api/hs/checks"))).actions?.find(a => a.recordId === rec.id)?.canClose === true, "Dee can");
    ok((await d(`/api/hs/checks/records/${rec.id}`, { note: "ZZ AK new ladder" }, "PATCH")).status === 200 && !!(await db.hsCheckRecord.findUnique({ where: { id: rec.id } })).actionDoneAt, "Dee marks it sorted from the phone");

    // Then a pass
    const pass = logBody(["Feet", "Rungs"], form({ doneOn: today })).json;
    ok((await p(`/api/hs/checks/${check.id}/log`, { ...pass, photos: [] })).status === 201 && (await json(await p("/api/hs/checks"))).lines.find(l => l.id === check.id)?.status === "ok", "the next log passes it: OK until next week");

    // Toolbox talk: Pat gives it; Sam (staff) and a venue hand are there
    const tb = await json(await p("/api/hs/toolbox"));
    ok(tb.companies?.some(c => c.id === sto.id) && tb.staff?.some(s => s.id === sam.id) && Array.isArray(tb.ras), "the talk form has the companies, staff and risk assessments");
    ok((await p("/api/hs/toolbox", { companyId: sto.id, topic: "", givenOn: today, userIds: [pat.id] })).status === 400, "a talk needs a topic");
    const t = await p("/api/hs/toolbox", { companyId: sto.id, topic: `ZZ AK Ladders ${tag}`, place: "ZZ AK yard", givenOn: today, notes: null, raId: null, userIds: [pat.id, sam.id], names: readNames("ZZ AK Venue Hand") });
    const talk = await db.hsToolboxTalk.findFirst({ where: { topic: `ZZ AK Ladders ${tag}` }, include: { attendees: true } });
    made.talk = talk?.id ?? null;
    const at = (id) => talk?.attendees.find(a => a.userId === id);
    ok(t.status === 201 && talk?.givenById === pat.id && talk.attendees.length === 3 && !!at(pat.id)?.signedAt && !at(sam.id)?.signedAt && talk.attendees.some(a => a.userId == null && a.name === "ZZ AK Venue Hand"), "recorded: Pat signed as the one giving it, Sam asked to sign, the venue hand listed");
    ok(!!(await db.notification.findFirst({ where: { userId: sam.id, kind: "hs_toolbox" } })), "Sam is asked to sign on their phone");

    // The Hub prints the QR label
    const a = await login(admin.email);
    const page = await a(`/health-safety/check-labels?ids=${check.id}`);
    const html = await page.text();
    ok(page.status === 200 && html.includes(check.name) && html.includes("data:image/png;base64") && html.includes(`CHECK ${check.id}`), "the Hub prints the check's QR label");
    const all = await (await a("/health-safety/check-labels")).text();
    ok(all.includes(check.name), "…or every site check's label at once");
  } finally {
    if (made.talk) await db.hsToolboxTalk.delete({ where: { id: made.talk } }).catch(() => {});
    if (made.check) await db.hsCheck.delete({ where: { id: made.check } }).catch(() => {});
    if (made.users.length) {
      await db.notification.deleteMany({ where: { userId: { in: made.users } } });
      await db.appSignInCode.deleteMany({ where: { email: { contains: `-${tag}@example.test` } } });
      await db.appDevice?.deleteMany?.({ where: { userId: { in: made.users } } }).catch(() => {});
      await db.user.deleteMany({ where: { id: { in: made.users } } });
    }
  }
});
