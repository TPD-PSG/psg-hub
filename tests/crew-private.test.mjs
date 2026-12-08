import { run } from "./lib.mjs";
import { seal, unseal, isSealed } from "../lib/privateSeal.ts";
import { cleanNi, showNi, applyPrivate, privateAccess, readPrivate, EMPTY_PRIVATE } from "../lib/crewPrivateCore.ts";

// Replacing TeamTrack, stage 1b (7 Dec 2026): locked private details. Encrypted, seen only by directors and
// the Finance people named in Admin (the PM of a job sees medical and diet), every look logged; bank details
// stay on Finance's supplier record, now encrypted too. Own test person, show and supplier, removed at the end;
// the member's permissions and the named-viewers setting are put back.
export default () => run("crew-private", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const SECRET = "test-secret-for-sealing-0123456789";

  // ── Rules ───────────────────────────────────────────────────────────────
  const s = seal("AB123456C", "crew-private", SECRET);
  ok(isSealed(s) && !s.includes("AB123456C") && unseal(s, "crew-private", SECRET) === "AB123456C", "a sealed value can't be read without the key, and opens with it");
  ok(unseal(s, "supplier-bank", SECRET) === null && unseal(s, "crew-private", SECRET + "x") === null, "the wrong purpose or key can't open it");
  ok(unseal("12345678", "supplier-bank", SECRET) === "12345678" && unseal(null, "crew-private", SECRET) === null, "an older plain value reads as it is");
  const parts = s.split(".");
  parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1); // change the check tag
  ok(unseal(parts.join("."), "crew-private", SECRET) === null, "a tampered value is refused");
  ok(cleanNi("ab 12 34 56 c") === "AB123456C" && cleanNi("QQ123456C") === null && cleanNi("AB123456E") === null && showNi("AB123456C") === "AB 12 34 56 C", "NI numbers are checked and shown in pairs");
  let a = applyPrivate(EMPTY_PRIVATE, { niNumber: "ab123456c", diet: " Vegan ", dateOfBirth: "1990-02-03" }, new Date("2026-12-07"));
  ok(!("error" in a) && a.details.niNumber === "AB123456C" && a.details.diet === "Vegan" && a.changed.length === 3, "changes are tidied, and only what changed is listed");
  ok("error" in applyPrivate(EMPTY_PRIVATE, { dateOfBirth: "2030-01-01" }, new Date("2026-12-07")) && "error" in applyPrivate(EMPTY_PRIVATE, { niNumber: "123" }), "a future birthday or a made-up NI number is refused");
  ok(!("error" in a) && applyPrivate(a.details, { diet: "" }).details.diet === null, "a blanked field is cleared");
  ok(privateAccess({ role: "admin", id: 1 }, [], false) === "all" && privateAccess({ role: "member", id: 5 }, [5], false) === "all" && privateAccess({ role: "member", id: 6 }, [5], true) === "medical" && privateAccess({ role: "member", id: 6 }, [5], false) === "none", "directors and named Finance see all, a job's PM medical and diet, others nothing");
  ok(readPrivate("not json").niNumber === null, "broken saved details read as blank");

  const made = { crew: null, prod: null, supplier: null };
  const savedPerms = (await db.user.findUnique({ where: { id: member.id } })).permissions;
  const savedViewers = await db.setting.findUnique({ where: { key: "crewPrivateViewers" } });
  try {
    const ad = await login(admin.email);
    const crew = await db.crew.create({ data: { name: "Crew Private Test Carpenter", discipline: "Carpenter", workerType: "crew", isFreelance: false, email: "crew-private@example.test" } });
    made.crew = crew.id;
    const P = `/api/crew/${crew.id}/private`;

    // ── Nobody else ───────────────────────────────────────────────────────
    let m = await login(member.email);
    let d = await json(await m(P));
    ok(d.access === "none" && !("details" in d), "someone who isn't named or the PM sees nothing");
    ok((await m(P, { method: "PUT", body: JSON.stringify({ diet: "x" }) })).status === 403, "and can't change anything");
    ok((await m(P, { method: "POST", body: JSON.stringify({ action: "send_link" }) })).status === 403, "or send the details link");

    // ── Directors ─────────────────────────────────────────────────────────
    ok((await json(await ad(`${P}?peek=1`))).access === "all" && (await db.crewPrivateLog.count({ where: { crewId: crew.id } })) === 0, "checking what you could see opens nothing and logs nothing");
    ok((await ad(P, { method: "PUT", body: JSON.stringify({ niNumber: "nope" }) })).status === 400, "a bad NI number is refused");
    let r = await ad(P, { method: "PUT", body: JSON.stringify({ niNumber: "AB 12 34 56 C", dateOfBirth: "1988-06-01", medical: "Asthma, inhaler in bag", diet: "Vegetarian", kinName: "Sam Example", kinPhone: "07700 900123", passportExpiry: "2031-04-01" }) });
    d = await json(r);
    ok(r.status === 200 && d.details.niNumber === "AB123456C" && d.changed === 7, "a director saves the details");
    const row = await db.crewPrivate.findUnique({ where: { crewId: crew.id } });
    ok(row && row.sealed.startsWith("s1.") && !row.sealed.includes("AB123456C") && !row.sealed.includes("Asthma") && row.passportExpiry?.toISOString().slice(0, 10) === "2031-04-01", "they're stored encrypted; only the passport expiry is readable, for reminders");
    d = await json(await ad(P));
    ok(d.access === "all" && d.details.medical === "Asthma, inhaler in bag" && d.log.some(l => l.action === "viewed") && d.log.some(l => l.action === "changed" && l.detail.includes("NI number") && !l.detail.includes("AB")), "opening them is logged, and the change log names fields, not values");

    // ── Sending the details link again (8 Dec 2026) ───────────────────────
    ok((await ad(P, { method: "POST", body: JSON.stringify({ action: "nope" }) })).status === 400, "an unknown action is refused");
    r = await ad(P, { method: "POST", body: JSON.stringify({ action: "send_link" }) });
    d = await json(r);
    const first = await db.crew.findUnique({ where: { id: crew.id }, select: { detailsToken: true, detailsUntil: true } });
    const days = (first.detailsUntil.getTime() - Date.now()) / 86_400_000;
    ok(r.status === 200 && d.email === "crew-private@example.test" && !!first.detailsToken && days > 13.9 && days < 14.1, "a director sends a fresh link that works for 14 days");
    ok((await anon(`/api/crew-details/${first.detailsToken}`)).status === 200, "and the link opens without a login");
    await ad(P, { method: "POST", body: JSON.stringify({ action: "send_link" }) });
    const second = await db.crew.findUnique({ where: { id: crew.id }, select: { detailsToken: true } });
    ok(second.detailsToken !== first.detailsToken && (await anon(`/api/crew-details/${first.detailsToken}`)).status !== 200, "sending again stops the older link working");
    ok((await db.crewPrivateLog.count({ where: { crewId: crew.id, action: "link_sent" } })) === 2, "each send is logged");
    const noMail = await db.crew.create({ data: { name: "Crew Private Test No Email", discipline: "Rigger", workerType: "crew", isFreelance: false } });
    ok((await ad(`/api/crew/${noMail.id}/private`, { method: "POST", body: JSON.stringify({ action: "send_link" }) })).status === 400, "someone with no email address can't be sent one");

    // ── Named Finance people ──────────────────────────────────────────────
    ok((await m("/api/crew/private-viewers", { method: "PUT", body: JSON.stringify({ userIds: [member.id] }) })).status === 403, "only admins choose who's named");
    ok((await ad("/api/crew/private-viewers", { method: "PUT", body: JSON.stringify({ userIds: [member.id] }) })).status === 400, "only people with Finance can be named");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "finance"], allProductions: true }) } });
    r = await ad("/api/crew/private-viewers", { method: "PUT", body: JSON.stringify({ userIds: [member.id] }) });
    ok(r.status === 200 && (await json(r)).named.some(n => n.id === member.id), "an admin names a Finance person");
    m = await login(member.email);
    d = await json(await m(P));
    ok(d.access === "all" && d.details.niNumber === "AB123456C", "who then sees everything");
    await ad("/api/crew/private-viewers", { method: "PUT", body: JSON.stringify({ userIds: [] }) });
    ok((await json(await m(P))).access === "none", "and stops seeing them when un-named");
    await db.user.update({ where: { id: member.id }, data: { permissions: savedPerms } });

    // ── The PM of a job ───────────────────────────────────────────────────
    const prod = await db.production.create({ data: { name: "Crew Private Test Show", type: "Other" } });
    made.prod = prod.id;
    await db.productionTeam.create({ data: { productionId: prod.id, userId: member.id } });
    await db.productionCrew.create({ data: { productionId: prod.id, crewId: crew.id, role: "Carpenter", endDate: new Date(Date.now() + 10 * 86_400_000) } });
    m = await login(member.email);
    d = await json(await m(P));
    ok(d.access === "medical" && d.details.medical === "Asthma, inhaler in bag" && d.details.diet === "Vegetarian" && !("niNumber" in d.details), "the PM of their show sees medical and diet only");
    ok((await db.crewPrivateLog.count({ where: { crewId: crew.id, userId: member.id, action: "viewed_medical" } })) === 1, "and that's logged too");
    await db.productionCrew.updateMany({ where: { productionId: prod.id }, data: { endDate: new Date(Date.now() - 60 * 86_400_000) } });
    ok((await json(await m(P))).access === "none", "a month after the show ends, they no longer see them");

    // ── Bank, on Finance's supplier record ────────────────────────────────
    ok((await m(`/api/crew/${crew.id}/supplier`, { method: "PUT", body: JSON.stringify({ create: true }) })).status === 403, "only directors and named Finance link a supplier");
    r = await ad(`/api/crew/${crew.id}/supplier`, { method: "PUT", body: JSON.stringify({ create: true }) });
    d = await json(r);
    made.supplier = d.supplier?.id ?? null;
    ok(r.status === 200 && d.supplier?.name === crew.name, "a director sets up a supplier record in their name");
    r = await ad(`/api/finance/suppliers/${made.supplier}/bank`, { method: "PUT", body: JSON.stringify({ accountName: "Crew Private Test", sortCode: "04-00-04", accountNumber: "12345678", receiverType: "PERSON" }) });
    ok(r.status === 200 && (await json(r)).bank?.accountNumber === "12345678", "Finance adds their bank details as before");
    const bank = await db.supplierBank.findUnique({ where: { supplierId: made.supplier } });
    ok(bank.accountNumber.startsWith("s1.") && bank.sortCode.startsWith("s1.") && !bank.accountNumber.includes("12345678"), "bank numbers are stored encrypted");
    d = await json(await ad(P));
    ok(d.bank?.masked === "••••5678" && d.bank.sortCode === "04-00-04" && !JSON.stringify(d).includes("12345678"), "the profile shows the account masked");
    // An older, plain row is sealed the first time it's read
    await db.supplierBank.update({ where: { supplierId: made.supplier }, data: { accountNumber: "87654321", sortCode: "040004" } });
    r = await ad(`/api/finance/suppliers/${made.supplier}/bank`);
    const after = await db.supplierBank.findUnique({ where: { supplierId: made.supplier } });
    ok((await json(r)).bank?.accountNumber === "87654321" && after.accountNumber.startsWith("s1.") && after.sortCode.startsWith("s1."), "details saved before encryption still read, and are encrypted on the way");
    ok(!!(await db.supplierBankChange.findFirst({ where: { supplierId: made.supplier, what: "viewed" } })), "opening the full bank details in Finance is logged");
    d = await json(await ad(`/api/finance/suppliers/${made.supplier}/bank`));
    ok(d.looks?.some(l => l.what === "viewed") && d.history.every(h => h.what !== "viewed"), "looks are listed apart from changes");
  } finally {
    await db.user.update({ where: { id: member.id }, data: { permissions: savedPerms } }).catch(() => {});
    await db.setting.deleteMany({ where: { key: "crewPrivateViewers" } }).catch(() => {});
    if (savedViewers) await db.setting.create({ data: { key: savedViewers.key, value: savedViewers.value } }).catch(() => {});
    if (made.prod) await db.production.delete({ where: { id: made.prod } }).catch(() => {});
    if (made.crew) await db.crew.delete({ where: { id: made.crew } }).catch(() => {});
    if (made.supplier) await db.supplier.delete({ where: { id: made.supplier } }).catch(() => {});
    await db.crew.deleteMany({ where: { name: { startsWith: "Crew Private Test" } } }).catch(() => {});
    await db.supplier.deleteMany({ where: { name: { startsWith: "Crew Private Test" } } }).catch(() => {});
  }
});
