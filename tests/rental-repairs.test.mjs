import { run } from "./lib.mjs";

// Repairs and inspections on rental kit (3 Dec 2026): inspections set on the product, results kept per
// unit; a failed one blocks scanning out, an overdue one warns (never done is quiet); checked in damaged opens a repair;
// repairs are fixed in-house or sent out, their cost flagged to Finance, charged to the client, or
// written off.
export default () => run("rental-repairs", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member] = users;
  const m = await login(member.email), f = await login(free.email);
  const json = r => r.json();
  const send = (who, url, method, body) => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  let entity = null;
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    const L = await import("../lib/rentalChecks.ts");
    const day = s => new Date(`${s}T00:00:00Z`);
    const now = day("2099-06-15");
    ok(L.addMonths(day("2099-03-10"), 12).toISOString().startsWith("2100-03-10"), "a 12-monthly check is next due a year on");
    ok(L.stateOf(null, now) === "never" && L.stateOf({ doneAt: day("2099-01-01"), passed: false, nextDue: day("2100-01-01") }, now) === "failed", "never done, and failed (whatever its due date)");
    ok(L.stateOf({ doneAt: day("2098-01-01"), passed: true, nextDue: day("2099-06-14") }, now) === "overdue" && L.stateOf({ doneAt: day("2098-07-01"), passed: true, nextDue: day("2099-07-01") }, now) === "soon"
      && L.stateOf({ doneAt: day("2099-01-01"), passed: true, nextDue: day("2100-01-01") }, now) === "ok", "overdue, due within 30 days, and fine");

    // ── Inspections on a product ─────────────────────────────────────────────
    entity = await db.entity.create({ data: { name: "Rental repairs co", shortName: "RR", slug: "rental-repairs", hasSpace: true, spaceKind: "rentals" } });
    const S = "/api/spaces/rental-repairs/rentals";
    const spot = await json(await send(m, `${S}/products`, "POST", { name: "Repair spot", category: "Lighting", dayRate: 50, barcodes: "RRT-1\nRRT-2\nRRT-3\nRRT-4" }));
    const P = `/api/rentals/products/${spot.id}/checks`;
    ok((await send(f, P, "PUT", { checks: [{ kind: "pat", intervalMonths: 12 }] })).status === 403, "a freelancer can't set inspections");
    ok((await send(m, P, "PUT", { checks: [{ kind: "nonsense", intervalMonths: 12 }] })).status === 400, "a check is PAT, LOLER, visual, service, calibration or other");
    ok((await send(m, P, "PUT", { checks: [{ kind: "other", intervalMonths: 12 }] })).status === 400, "another check needs a name");
    ok((await send(m, P, "PUT", { checks: [{ kind: "pat", intervalMonths: 0 }] })).status === 400, "how often is 1 to 120 months");
    let checks = await json(await send(m, P, "PUT", { checks: [{ kind: "pat", intervalMonths: 12 }, { kind: "visual", intervalMonths: 6 }] }));
    ok(checks.length === 2 && checks[0].kind === "pat", "a product gets the inspections every unit needs");
    let prod = await json(await m(`/api/rentals/products/${spot.id}`));
    ok(prod.checks.length === 2 && prod.units.every(u => u.checks.length === 2 && u.checks.every(c => c.state === "never")), "each unit shows where it stands: nothing on record yet");

    // Record by barcode
    const I = `${S}/inspections`;
    ok((await send(m, I, "POST", { barcode: "RRT-1", kind: "pat", passed: true })).status === 400, "a result says who did it");
    ok((await send(m, I, "POST", { barcode: "RRT-1", kind: "loler", passed: true, doneBy: "Sam" })).status === 409, "only checks the product needs");
    ok((await send(m, I, "POST", { barcode: "RRT-1", kind: "pat", passed: true, doneBy: "Sam", doneAt: "2999-01-01" })).status === 400, "not in the future");
    // Done 2 months ago, so it's nowhere near due whatever today is (a fixed date became "due soon" on 11 Dec 2026)
    const done = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10);
    const nextYear = `${Number(done.slice(0, 4)) + 1}${done.slice(4)}`;
    let r = await send(m, I, "POST", { barcode: "RRT-1", kind: "pat", passed: true, doneBy: "Sam (test)", doneAt: done });
    const rec = (await json(r)).record;
    ok(r.status === 201 && rec.nextDue.startsWith(nextYear), "a pass is next due on its interval");
    await send(m, I, "POST", { barcode: "RRT-1", kind: "visual", passed: true, doneBy: "Sam (test)" });
    await send(m, I, "POST", { barcode: "RRT-2", kind: "pat", passed: true, doneBy: "Sam (test)", doneAt: "2024-01-10" }); // overdue
    await send(m, I, "POST", { barcode: "RRT-2", kind: "visual", passed: true, doneBy: "Sam (test)" });
    r = await send(m, I, "POST", { barcode: "RRT-3", kind: "pat", passed: false, doneBy: "Sam (test)", notes: "Earth fault" });
    ok(r.status === 201 && /FAILED/.test((await json(r)).message), "a fail is recorded…");
    const u3 = await db.rentalUnit.findUnique({ where: { barcode: "RRT-3" } });
    const failRepair = await db.rentalRepair.findFirst({ where: { unitId: u3.id, status: "open" } });
    ok(u3.status === "repair" && failRepair?.source === "inspection" && /Earth fault/.test(failRepair.fault), "…and opens a repair, taking the unit out of service");
    let due = await json(await m(I));
    ok(due.counts.failed === 1 && due.counts.overdue === 1 && due.rows.some(x => x.unit.barcode === "RRT-2") && !due.rows.some(x => x.unit.barcode === "RRT-1"), "the inspections list shows what's failed and overdue, not what's fine");

    // ── On Warehouse ─────────────────────────────────────────────────────────
    const hire = await json(await send(m, `${S}/hires`, "POST", { title: "Repairs test hire", clientName: "Damage Client (test)", outDate: "2099-08-01", returnDate: "2099-08-03", lines: [{ productId: spot.id, quantity: 3 }] }));
    await send(m, `/api/rentals/hires/${hire.id}`, "PATCH", { status: "confirmed", allowShort: true });
    const SC = `/api/rentals/hires/${hire.id}/scan`;
    // Make RRT-3 available again but leave its failed PAT: it still can't go out
    await db.rentalUnit.update({ where: { id: u3.id }, data: { status: "available" } });
    r = await send(m, SC, "POST", { barcode: "RRT-3", mode: "out" });
    ok(r.status === 409 && /failed its PAT/.test((await json(r)).error), "a unit that failed an inspection can't go out");
    await db.rentalUnit.update({ where: { id: u3.id }, data: { status: "repair" } });
    r = await send(m, SC, "POST", { barcode: "RRT-2", mode: "out" });
    let j = await json(r);
    ok(r.status === 200 && /PAT test overdue/.test(j.warning ?? ""), "an overdue one goes out, with a warning");
    r = await send(m, SC, "POST", { barcode: "RRT-1", mode: "out" });
    j = await json(r);
    ok(r.status === 200 && !j.warning, "an up-to-date one goes out with no warning");
    r = await send(m, SC, "POST", { barcode: "RRT-4", mode: "out" });
    j = await json(r);
    ok(r.status === 200 && !j.warning, "one never inspected goes out quietly (it shows on Inspections instead)");

    // Checked in damaged opens a repair
    await send(m, SC, "POST", { barcode: "RRT-2", mode: "in" });
    const hu = await db.rentalHireUnit.findFirst({ where: { hireId: hire.id, unit: { barcode: "RRT-2" } } });
    await send(m, `/api/rentals/hire-units/${hu.id}`, "PATCH", { condition: "damaged", note: "Cracked lens", charge: 40 });
    const dmg = await db.rentalRepair.findFirst({ where: { hireId: hire.id, status: "open" } });
    ok(dmg && dmg.source === "checkin" && dmg.fault === "Cracked lens" && dmg.chargedAmount === 40, "checked in damaged opens a repair, linked to the hire, noting what was charged");
    await send(m, `/api/rentals/hire-units/${hu.id}`, "PATCH", { condition: "damaged", note: "Cracked lens" });
    ok((await db.rentalRepair.count({ where: { hireId: hire.id, status: "open" } })) === 1, "marking it damaged again doesn't open a second repair");

    // ── Working a repair ─────────────────────────────────────────────────────
    const R = `/api/rentals/repairs/${dmg.id}`;
    ok((await send(f, R, "PATCH", { action: "update", cost: 10 })).status === 403, "a freelancer can't work on repairs");
    let list = await json(await m(`${S}/repairs`));
    ok(list.open.length === 2 && list.open.some(x => x.id === dmg.id && x.hire?.number === hire.number), "the repairs list shows what's open");
    ok((await send(m, `/api/rentals/repairs/${dmg.id}/flag`, "POST")).status === 400, "only a repair sent to a supplier is paid by Finance");
    ok((await send(m, R, "PATCH", { action: "send" })).status === 400, "sending it out says who to");
    let x = await json(await send(m, R, "PATCH", { action: "send", supplierName: "Lens Fixers (test)", sentAt: "2099-08-04" }));
    ok(x.where === "supplier" && x.supplierName === "Lens Fixers (test)" && x.sentAt.startsWith("2099-08-04"), "it's sent to a supplier");
    x = await json(await send(m, R, "PATCH", { action: "update", cost: 85.5, workDone: "New lens" }));
    r = await send(m, `/api/rentals/repairs/${dmg.id}/flag`, "POST");
    const flag = await json(r);
    ok(r.status === 201 && flag.kind === "repair" && flag.party === "Lens Fixers (test)" && flag.netAmount === 85.5 && flag.hireId === hire.id, "the supplier's bill is flagged to Finance to pay");
    r = await send(m, R, "PATCH", { action: "charge", amount: 60 });
    x = await json(r);
    const ch = await db.rentalHireCharge.findFirst({ where: { hireId: hire.id, description: { startsWith: "Damage repair" } } });
    ok(r.status === 200 && x.chargedAmount === 100 && ch?.unitPrice === 60, "the client can be charged for it, on the hire");
    x = await json(await send(m, R, "PATCH", { action: "back" }));
    ok(!!x.backAt, "it's back from the supplier");
    x = await json(await send(m, R, "PATCH", { action: "fixed" }));
    ok(x.status === "fixed" && (await db.rentalUnit.findUnique({ where: { barcode: "RRT-2" } })).status === "available", "fixed: the unit is back in service");
    ok((await send(m, R, "PATCH", { action: "fixed" })).status === 400, "it can't be closed twice");

    // A failed inspection: fixed with a retest records the pass
    const FR = `/api/rentals/repairs/${failRepair.id}`;
    x = await json(await send(m, FR, "PATCH", { action: "fixed", workDone: "Replaced plug", retestBy: "Sam (test)" }));
    prod = await json(await m(`/api/rentals/products/${spot.id}`));
    const pat3 = prod.units.find(u => u.barcode === "RRT-3").checks.find(c => c.kind === "pat");
    ok(x.status === "fixed" && pat3.state === "ok" && pat3.passed === true, "fixed and retested: a pass is recorded, so it can go out again");
    ok((await db.rentalUnit.findUnique({ where: { id: u3.id } })).status === "available", "…and it's back in service");

    // Reported by hand, then written off
    ok((await send(m, `${S}/repairs`, "POST", { barcode: "RRT-1" })).status === 400, "a fault says what's wrong");
    ok((await send(m, `${S}/repairs`, "POST", { barcode: "NOPE-9", fault: "x" })).status === 404, "only this space's kit");
    const man = await json(await send(m, `${S}/repairs`, "POST", { barcode: "RRT-1", fault: "Won't power up" }));
    ok(man.source === "manual" && man.unit.status === "repair", "a fault can be reported by barcode; the unit goes into repair");
    ok((await send(m, `/api/rentals/repairs/${man.id}`, "PATCH", { action: "write_off" })).status === 400, "writing off says why");
    x = await json(await send(m, `/api/rentals/repairs/${man.id}`, "PATCH", { action: "write_off", workDone: "Board burnt out" }));
    ok(x.status === "written_off" && (await db.rentalUnit.findUnique({ where: { barcode: "RRT-1" } })).status === "retired", "written off: the unit is retired");
    x = await json(await send(m, `/api/rentals/repairs/${man.id}`, "PATCH", { action: "reopen" }));
    ok(x.status === "open" && (await db.rentalUnit.findUnique({ where: { barcode: "RRT-1" } })).status === "repair", "a repair can be opened again");

    // Finance sees the repair flag with no hire needed
    const other = await json(await send(m, `${S}/repairs`, "POST", { barcode: "RRT-1", fault: "Fan noisy" }));
    await send(m, `/api/rentals/repairs/${other.id}`, "PATCH", { action: "send", supplierName: "Fan Co (test)" });
    await send(m, `/api/rentals/repairs/${other.id}`, "PATCH", { action: "update", cost: 20 });
    const f2 = await json(await send(m, `/api/rentals/repairs/${other.id}/flag`, "POST"));
    ok(f2.hireId === null && f2.repairId === other.id, "a repair with no hire can still be flagged");
    ok((await send(m, `/api/rentals/repairs/${other.id}/flag?flag=${f2.id}`, "DELETE")).status === 200, "…and withdrawn");

    // Pages
    const a = await login(users[3].email);
    const page = (await (await a("/spaces/rental-repairs/repairs")).text()).replace(/<!-- -->/g, "");
    ok(page.includes("Repairs &amp; inspections") || page.includes("Repairs & inspections"), "the Repairs page opens");
    ok((await (await a("/spaces/rental-repairs/kit")).text()).includes("Repairs"), "Repairs is in the space's menu");
  } finally {
    await db.notification.deleteMany({ where: { kind: "finance_flag", OR: [{ title: { contains: "(test)" } }] } });
    if (entity) {
      await db.rentalHire.deleteMany({ where: { entityId: entity.id } });
      await db.financeFlag.deleteMany({ where: { entityId: entity.id } });
      await db.rentalRepair.deleteMany({ where: { entityId: entity.id } });
      await db.rentalProduct.deleteMany({ where: { entityId: entity.id } });
      await db.entity.delete({ where: { id: entity.id } }).catch(() => {});
    }
  }
});
