import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { checkName, closeBody, conditionBody, repairWhere, worstState } from "../mobile/src/lib/kit.ts";

// PSG Hub phone app, stage 7l (11 Dec 2026): rentals kit on the phone. Checking a hire in, a unit that
// came back damaged is marked with photos (it goes into repair) or missing; Kit repairs and checks lists
// open repairs and the inspections due, looks a unit up by barcode (the one new Hub route), records a
// PAT test or inspection (a fail opens a repair), reports a fault with photos, and takes a repair through
// supplier, fixed (retested) or written off. Everything else is the Hub's own rentals routes, which
// rental-repairs and rental-photos cover in depth. Own rentals space and users (example.test), removed.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAAABJRU5ErkJggg==";

export default () => run("app-kit", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");

  // ── The app's own helpers ──────────────────────────────────────────────
  ok("error" in conditionBody({ condition: "damaged", note: " ", charge: "" }) && conditionBody({ condition: "missing", note: "", charge: "" }).json?.condition === "missing", "damaged needs a note; missing doesn't");
  ok(conditionBody({ condition: "damaged", note: "Cracked", charge: "£25" }).json?.charge === 25 && "error" in conditionBody({ condition: "damaged", note: "x", charge: "lots" }) && conditionBody({ condition: "ok", note: "", charge: "5" }).json?.charge === undefined, "a charge is pounds, and never on OK");
  ok("error" in closeBody("write_off", { workDone: "", cost: "", retestBy: "" }) && closeBody("fixed", { workDone: "", cost: "12.5", retestBy: " Al " }).json?.retestBy === "Al" && closeBody("write_off", { workDone: "Gone", cost: "", retestBy: "Al" }).json?.retestBy === undefined, "write off needs a reason; retested only on fixed");
  ok(repairWhere({ status: "open", where: "supplier", supplierName: "Fixit", sentAt: "x", backAt: null }) === "At Fixit" && repairWhere({ status: "written_off", where: "in_house" }) === "Written off" && worstState([{ state: "soon" }, { state: "overdue" }]) === "overdue", "a repair's place and the worst check, in words");
  ok(checkName({ kind: "pat", label: null }) === "PAT test" && checkName({ kind: "other", label: "Gas safe" }) === "Gas safe", "check names match the Hub's");

  // ── On the Hub, from a phone ───────────────────────────────────────────
  const [free] = users;
  const tag = crypto.randomBytes(4).toString("hex");
  const slug = `zz-al-kit-${tag}`;
  const made = { users: [], entity: null };
  try {
    const entity = await db.entity.create({ data: { name: `ZZ AL kit ${tag}`, shortName: "ZZAL", slug, hasSpace: true, spaceKind: "rentals" } });
    made.entity = entity.id;
    const al = await db.user.create({ data: { email: `app-al-${tag}@example.test`, name: `ZZ AL Al ${tag}`, role: "admin", passwordHash: "x" } });
    made.users.push(al.id);
    await db.appSignInCode.create({ data: { email: al.email, codeHash: sha(`${al.email}:520741`), expiresAt: new Date(Date.now() + 600_000) } });
    const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email: al.email, code: "520741", app: "psg", deviceName: "Test phone", platform: "ios" }) }));
    const p = (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const f = await login(free.email);
    const S = `/api/spaces/${slug}/rentals`;
    const B1 = `AL${tag}-1`.toUpperCase(), B2 = `AL${tag}-2`.toUpperCase();

    // A product that needs a PAT test every 12 months, two units, a hire with both
    const spot = await json(await p(`${S}/products`, { name: `ZZ AL spot ${tag}`, category: "Lighting", dayRate: 40, barcodes: `${B1}\n${B2}` }));
    await p(`/api/rentals/products/${spot.id}/checks`, { checks: [{ kind: "pat", intervalMonths: 12 }] }, "PUT");
    const hire = await json(await p(`${S}/hires`, { title: `ZZ AL hire ${tag}`, outDate: "2099-08-01", returnDate: "2099-08-03", lines: [{ productId: spot.id, quantity: 2 }] }));
    await p(`/api/rentals/hires/${hire.id}`, { status: "confirmed" }, "PATCH");
    // Out with a warning (never PAT tested), then B1 back in
    for (const b of [B1, B2]) await p(`/api/rentals/hires/${hire.id}/scan`, { barcode: b, mode: "out" });
    const back = await p(`/api/rentals/hires/${hire.id}/scan`, { barcode: B1, mode: "in" });
    ok(back.status === 200 || back.status === 201, "the phone checks a unit in");

    // ── Check-in: the Checked in list, then damaged with photos ────────────
    let wh = await json(await p(`/api/rentals/hires/${hire.id}/warehouse`));
    const row = wh.hire?.units?.find(u => u.unit.barcode === B1);
    ok(row && row.backAt && Array.isArray(row.photos) && wh.hire.units.filter(u => u.backAt).length === 1, "the hire's view lists what's been checked in, for the phone's Checked in list");
    ok((await p(`/api/rentals/hire-units/${row.id}`, { condition: "damaged", note: null }, "PATCH")).status === 400, "damaged without saying what's wrong is refused");
    ok((await p(`/api/rentals/hire-units/${row.id}`, conditionBody({ condition: "damaged", note: `ZZ AL cracked lens ${tag}`, charge: "" }).json, "PATCH")).status === 200, "marked damaged from the phone");
    let r = await p("/api/rentals/photos", { hireUnitId: row.id, photos: [{ name: "lens.png", dataUrl: PNG }] });
    ok(r.status === 201, "a damage photo goes up from the phone");
    const rep1 = await db.rentalRepair.findFirst({ where: { hireId: hire.id, unit: { barcode: B1 } }, include: { photos: true } });
    ok(rep1?.status === "open" && rep1.source === "checkin" && rep1.photos.length === 1 && (await db.rentalUnit.findFirst({ where: { barcode: B1 } })).status === "repair", "it opened a repair with the photo, and the unit is in repair");
    wh = await json(await p(`/api/rentals/hires/${hire.id}/warehouse`));
    ok(wh.hire.units.find(u => u.id === row.id)?.condition === "damaged" && wh.hire.units.find(u => u.id === row.id)?.photos.length === 1, "the Checked in list shows it damaged, with its photo");

    // ── Look up a unit ─────────────────────────────────────────────────────
    ok((await f(`/api/staff-app/rentals/unit?space=${slug}&code=${B2}`)).status === 403, "a freelancer can't look kit up");
    ok((await p(`/api/staff-app/rentals/unit?space=${slug}&code=NOPE${tag}`)).status === 404 && (await p(`/api/staff-app/rentals/unit?space=${slug}&code=`)).status === 400, "an unknown or empty barcode says so");
    let u2 = await json(await p(`/api/staff-app/rentals/unit?space=${slug}&code=${B2.toLowerCase()}`));
    ok(u2.unit?.barcode === B2 && u2.unit.outOn?.id === hire.id && u2.checks?.length === 1 && u2.checks[0].state === "never" && u2.checks[0].name === "PAT test" && u2.repairs?.length === 0, "B2 (typed in lower case): out on the hire, PAT never done, no repairs");
    const u1 = await json(await p(`/api/staff-app/rentals/unit?space=${slug}&code=${B1}`));
    ok(u1.unit?.status === "repair" && u1.repairs?.length === 1 && u1.repairs[0].photos.length === 1 && u1.repairs[0].hire?.number === hire.number, "B1 shows its open repair, the photo and the hire");

    // ── Inspections ────────────────────────────────────────────────────────
    let insp = await json(await p(`${S}/inspections`));
    ok(insp.rows?.some(x => x.unit.barcode === B2 && x.checks[0].state === "never"), "Checks lists B2 as never PAT tested");
    r = await p(`${S}/inspections`, { barcode: B2, checkId: u2.checks[0].checkId, passed: true, doneBy: "ZZ AL tester", doneAt: "2026-12-10" });
    ok(r.status === 201, "a PAT pass is recorded from the phone");
    u2 = await json(await p(`/api/staff-app/rentals/unit?space=${slug}&code=${B2}`));
    ok(u2.checks[0].state === "ok" && u2.checks[0].lastDone === "2026-12-10" && u2.checks[0].nextDue === "2027-12-10" && u2.history[0]?.passed === true && u2.history[0].kind === "pat", "it's in date for a year, with the result in its history");
    r = await p(`${S}/inspections`, { barcode: B2, checkId: u2.checks[0].checkId, passed: false, doneBy: "ZZ AL tester", notes: "Earth fault" });
    ok(r.status === 201 && (await json(r)).message?.includes("FAILED"), "a fail is recorded…");
    u2 = await json(await p(`/api/staff-app/rentals/unit?space=${slug}&code=${B2}`));
    ok(u2.unit.status === "repair" && u2.checks[0].state === "failed" && u2.repairs.length === 1 && u2.repairs[0].source === "inspection", "…and puts it into repair");

    // ── Report a fault by hand, with photos ────────────────────────────────
    ok((await p(`${S}/repairs`, { barcode: B2, fault: "" })).status === 400, "a fault needs saying what's wrong");
    r = await p(`${S}/repairs`, { barcode: B2, fault: `ZZ AL loose clamp ${tag}` });
    const manual = await json(r);
    ok(r.status === 201 && manual.source === "manual", "a fault is reported from the phone");
    ok((await p("/api/rentals/photos", { repairId: manual.id, photos: [{ name: "clamp.png", dataUrl: PNG }, { name: "clamp2.png", dataUrl: PNG }] })).status === 201, "with photos on the repair");

    // ── Repairs list and the steps ─────────────────────────────────────────
    let list = await json(await p(`${S}/repairs`));
    ok(list.open?.length === 3 && list.open.find(x => x.id === manual.id)?.photos.length === 2, "Repairs lists all three open, with photos");
    const insRep = u2.repairs[0];
    r = await p(`/api/rentals/repairs/${insRep.id}`, { action: "send", supplierName: "ZZ AL Fixit" }, "PATCH");
    ok(r.status === 200 && repairWhere(await json(r)) === "At ZZ AL Fixit", "sent to a supplier");
    r = await p(`/api/rentals/repairs/${insRep.id}`, { action: "back" }, "PATCH");
    ok(r.status === 200 && (await json(r)).backAt, "marked back");
    r = await p(`/api/rentals/repairs/${insRep.id}`, closeBody("fixed", { workDone: "New plug", cost: "8", retestBy: "ZZ AL tester" }).json, "PATCH");
    ok(r.status === 200 && (await json(r)).status === "fixed", "marked fixed and retested");
    u2 = await json(await p(`/api/staff-app/rentals/unit?space=${slug}&code=${B2}`));
    ok(u2.checks[0].state === "ok" && u2.history[0].passed === true && u2.repairs.length === 1, "the retest records a PAT pass; the hand-reported fault is still open");
    ok((await p(`/api/rentals/repairs/${manual.id}`, { action: "fixed" }, "PATCH")).status === 200 && (await db.rentalUnit.findFirst({ where: { barcode: B2 } })).status === "available", "with both fixed, B2 is back in service");
    ok((await p(`/api/rentals/repairs/${rep1.id}`, { action: "write_off" }, "PATCH")).status === 400, "writing off needs a reason");
    r = await p(`/api/rentals/repairs/${rep1.id}`, closeBody("write_off", { workDone: "Lens unobtainable", cost: "", retestBy: "" }).json, "PATCH");
    ok(r.status === 200 && (await db.rentalUnit.findFirst({ where: { barcode: B1 } })).status === "retired", "written off: B1 is retired");
    list = await json(await p(`${S}/repairs`));
    ok(list.open.length === 0 && list.closed.length === 3, "Repairs: none open, three recently closed");
  } finally {
    if (made.entity) {
      await db.rentalPhoto.deleteMany({ where: { entityId: made.entity } });
      await db.rentalRepair.deleteMany({ where: { entityId: made.entity } });
      await db.rentalHire.deleteMany({ where: { entityId: made.entity } });
      await db.rentalProduct.deleteMany({ where: { entityId: made.entity } });
      await db.entity.delete({ where: { id: made.entity } }).catch(() => {});
    }
    if (made.users.length) {
      await db.notification.deleteMany({ where: { userId: { in: made.users } } });
      await db.appSignInCode.deleteMany({ where: { email: { contains: `-${tag}@example.test` } } });
      await db.appDevice?.deleteMany?.({ where: { userId: { in: made.users } } }).catch(() => {});
      await db.user.deleteMany({ where: { id: { in: made.users } } });
    }
  }
});
