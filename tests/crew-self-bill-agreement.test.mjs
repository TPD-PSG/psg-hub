import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { agreementState, readSignature, isVatNumber, wordingVersion } from "../lib/crewSelfBillCore.ts";

// Replacing TeamTrack, stage 4b part 2 (7 Dec 2026): the self-billing agreement. The wording is a
// setting (admins and Finance); crew sign it in the crew app with their VAT status; renewed every 12
// months; a new wording means signing again. Own test data (example.test); the wording setting is put
// back as it was at the end.
export default () => run("crew-self-bill-agreement", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const json = r => r.json().catch(() => ({}));

  // ── Rules ───────────────────────────────────────────────────────────────
  const v = wordingVersion("Agreement A");
  ok(v === wordingVersion("  Agreement A \r\n") && v !== wordingVersion("Agreement B"), "the wording's fingerprint ignores spacing at the ends, not changes");
  const now = new Date("2027-06-01T12:00:00Z");
  ok(agreementState(null, null, now).state === "no_wording" && agreementState(null, v, now).state === "unsigned", "no wording yet; not signed");
  ok(agreementState({ wordingVersion: v, signedAt: new Date("2027-01-01") }, v, now).state === "signed" && agreementState({ wordingVersion: v, signedAt: new Date("2027-01-01") }, v, now).canBill, "signed and current");
  ok(agreementState({ wordingVersion: v, signedAt: new Date("2026-06-20") }, v, now).state === "review_due" && agreementState({ wordingVersion: v, signedAt: new Date("2026-06-20") }, v, now).canBill, "within 30 days of renewal: due, still billable");
  ok(!agreementState({ wordingVersion: v, signedAt: new Date("2026-05-01") }, v, now).canBill && !agreementState({ wordingVersion: "old", signedAt: new Date("2027-01-01") }, v, now).canBill, "past 12 months, or an old wording: not billable");
  ok(isVatNumber("GB 123 4567 89") && isVatNumber("123456789") && !isVatNumber("GB12345"), "VAT numbers");
  ok("error" in readSignature({ name: "Ann", agree: true, vatRegistered: false }, "Ann Smith") && "error" in readSignature({ name: "Bob Jones", agree: true, vatRegistered: false }, "Ann Smith") && "error" in readSignature({ name: "Ann Smith", agree: false, vatRegistered: false }, "Ann Smith"), "full name, their own, and the tick");
  const sg = readSignature({ name: "Ann  Smith", agree: true, vatRegistered: true, vatNumber: "gb 123456789" }, "Ann Smith");
  ok(sg.data?.name === "Ann Smith" && sg.data.vatNumber === "GB123456789", "a VAT-registered signature");

  // ── On the Hub ──────────────────────────────────────────────────────────
  const before = await db.setting.findUnique({ where: { key: "crewSelfBillWording" } });
  const tag = crypto.randomBytes(4).toString("hex");
  const email = `crew-sb-${tag}@example.test`;
  const made = { crew: [], users: [] };
  try {
    await db.setting.deleteMany({ where: { key: "crewSelfBillWording" } });
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
    const c = await db.crew.create({ data: { name: "ZZ Sb Ann", discipline: "LX", worksFor: "psg", workerType: "crew", email } });
    const fl = await db.crew.create({ data: { name: "ZZ Sb Fran", discipline: "LX", worksFor: "psg", workerType: "freelancer" } });
    made.crew.push(c.id, fl.id);
    const inv = await json(await a(`/api/crew/${c.id}/app-invite`, { method: "POST" }));
    const token = inv.link?.split("/").pop();
    const info = await json(await anon(`/api/invites/${token}`));
    const pw = crypto.randomBytes(9).toString("hex");
    await anon(`/api/invites/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw, acceptTerms: true, termsVersion: info.terms?.version }) });
    const u = await db.user.findUnique({ where: { email } });
    if (u) made.users.push(u.id);
    const jar = new Map();
    const keep = res => { for (const ck of res.headers.getSetCookie()) { const [kv] = ck.split(";"); const [k, ...v2] = kv.split("="); jar.set(k, v2.join("=")); } };
    const cookie = () => [...jar].map(([k, v2]) => `${k}=${v2}`).join("; ");
    let r = await fetch(`${BASE}/api/auth/csrf`); keep(r);
    const { csrfToken } = await r.json();
    r = await fetch(`${BASE}/api/auth/callback/credentials`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: cookie() }, body: new URLSearchParams({ csrfToken, email, password: pw, callbackUrl: BASE }) });
    keep(r);
    const me = (path, init = {}) => fetch(BASE + path, { ...init, redirect: "manual", headers: { ...(init.headers || {}), cookie: cookie(), "Content-Type": "application/json" } });
    const put = (who, wording) => who("/api/crew/self-billing", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ wording }) });
    const signBody = { name: "ZZ Sb Ann Smith", agree: true, vatRegistered: false };

    let x = await json(await me("/api/crew-app/agreement"));
    ok(x.state === "no_wording" && x.wording === null, "no wording yet: nothing to sign");
    ok((await me("/api/crew-app/agreement", { method: "POST", body: JSON.stringify(signBody) })).status === 409, "can't sign before there's wording");
    ok((await f("/api/crew/self-billing")).status === 403, "freelancers can't see the staff list");
    ok((await put(m, "Agreement one")).status === 403, "staff without Finance can't change the wording");
    let s = await json(await put(a, "Agreement one: we make your invoices."));
    ok(s.wording?.startsWith("Agreement one") && s.people.some(p => p.id === c.id && p.state === "unsigned") && !s.people.some(p => p.id === fl.id), "an admin adds the wording; crew listed (not freelancers) as not signed");

    x = await json(await me("/api/crew-app/agreement"));
    ok(x.state === "unsigned" && x.wording.startsWith("Agreement one"), "they see the wording to sign");
    ok((await me("/api/crew-app/agreement", { method: "POST", body: JSON.stringify({ ...signBody, vatRegistered: true, vatNumber: "nope" }) })).status === 400, "a VAT number has to be real");
    const signed = await me("/api/crew-app/agreement", { method: "POST", body: JSON.stringify(signBody) });
    x = await json(signed);
    ok(signed.status === 201 && x.state === "signed" && x.canBill && x.signed?.name === "ZZ Sb Ann Smith" && !x.signed.vatRegistered, "they sign it");
    const row = await db.crewSelfBillAgreement.findFirst({ where: { crewId: c.id } });
    ok(row?.wording.startsWith("Agreement one") && row.userId === u?.id, "the exact wording signed is kept");
    s = await json(await a("/api/crew/self-billing"));
    ok(s.people.find(p => p.id === c.id)?.state === "signed", "staff see they've signed");

    await put(a, "Agreement two: changed.");
    x = await json(await me("/api/crew-app/agreement"));
    ok(x.state === "new_wording" && !x.canBill, "new wording: they're asked to sign again");
    await me("/api/crew-app/agreement", { method: "POST", body: JSON.stringify({ ...signBody, vatRegistered: true, vatNumber: "GB123456789" }) });
    x = await json(await me("/api/crew-app/agreement"));
    ok(x.state === "signed" && x.signed.vatNumber === "GB123456789" && (await db.crewSelfBillAgreement.count({ where: { crewId: c.id } })) === 2, "signed again (both signatures kept)");
    ok((await me("/crew-app/agreement")).status === 200, "the page opens");
  } finally {
    await db.crewSelfBillAgreement.deleteMany({ where: { crewId: { in: made.crew } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
    await db.setting.deleteMany({ where: { key: "crewSelfBillWording" } }).catch(() => {});
    if (before) await db.setting.create({ data: { key: "crewSelfBillWording", value: before.value } }).catch(() => {});
  }
});
