import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { readInsurance, insuranceInDate } from "../lib/crewInsuranceCore.ts";

// Crew insurance from the person themselves (8 Dec 2026): required on the private details link (unless
// some is in date already), with a copy of the certificate; renewed in the crew app (Me › Insurance);
// the Crew people are told; booking warns about missing insurance for everyone now, not just freelancers.
// Own test data (example.test), removed at the end. No real email.
export default () => run("crew-own-insurance", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const admin = users[3];
  const json = r => r.json().catch(() => ({}));
  const tag = crypto.randomBytes(4).toString("hex");
  const email = `crew-ins-${tag}@example.test`;
  const made = { crew: [], users: [] };
  const future = new Date(Date.now() + 300 * 86_400_000).toISOString().slice(0, 10);
  const later = new Date(Date.now() + 600 * 86_400_000).toISOString().slice(0, 10);
  const pdf = (name = "cert.pdf") => new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34])], name, { type: "application/pdf" });
  const linkPost = (tok, body, file) => { const f = new FormData(); f.append("json", JSON.stringify(body)); if (file) f.append("insuranceFile", file); return anon(`/api/crew-details/${tok}`, { method: "POST", body: f }); };

  // ── Rules ───────────────────────────────────────────────────────────────
  const good = { provider: " Example  Insurer ", policyNo: "PL-123", coverType: "£5 million", expiresAt: future };
  const r0 = readInsurance(good);
  ok(!("error" in r0) && r0.insurance.provider === "Example Insurer", "the details are tidied");
  ok("error" in readInsurance({ ...good, provider: "" }) && "error" in readInsurance({ ...good, policyNo: "" }) && "error" in readInsurance({ ...good, coverType: "" }) && "error" in readInsurance({ ...good, expiresAt: "2001-01-01" }) && "error" in readInsurance({ ...good, expiresAt: "31/12/2099" }), "all four are needed, and it mustn't have run out");
  ok(insuranceInDate(future) && !insuranceInDate("2001-01-01") && !insuranceInDate(null), "in date or not");

  try {
    const a = await login(admin.email);
    const until = new Date(Date.now() + 86_400_000);
    const tok = crypto.randomBytes(24).toString("base64url"), tok2 = crypto.randomBytes(24).toString("base64url");
    const c = await db.crew.create({ data: { name: "ZZ Ins Ann", discipline: "LX", workerType: "crew", isFreelance: false, email, detailsToken: tok, detailsUntil: until } });
    const had = await db.crew.create({ data: { name: "ZZ Ins Bob", discipline: "Sound", workerType: "freelancer", email: `crew-ins-b-${tag}@example.test`, detailsToken: tok2, detailsUntil: until, insuranceProvider: "Old Insurer", insuranceExpiry: new Date(`${future}T00:00:00Z`) } });
    made.crew.push(c.id, had.id);

    // ── The private details link ──────────────────────────────────────────
    let d = await json(await anon(`/api/crew-details/${tok}`));
    ok(d.insurance?.needed === true && d.insurance.onFile === null, "the link asks for insurance when there's none on file");
    d = await json(await anon(`/api/crew-details/${tok2}`));
    ok(d.insurance?.needed === false && d.insurance.onFile.includes("Old Insurer"), "but not when there's some in date (it shows what we have)");
    let r = await linkPost(tok, { diet: "Vegan" });
    ok(r.status === 400 && (await json(r)).error.includes("insurance"), "without insurance the form is refused for someone who has none");
    r = await linkPost(tok, { diet: "Vegan", insurance: good });
    ok(r.status === 400 && (await json(r)).error.includes("certificate"), "the certificate is needed too");
    ok(!(await db.crewPrivate.findUnique({ where: { crewId: c.id } })) && !!(await db.crew.findUnique({ where: { id: c.id } })).detailsToken, "and nothing is saved, so the link still works");
    r = await linkPost(tok, { diet: "Vegan", insurance: good }, new File(["hi"], "cert.txt", { type: "text/plain" }));
    ok(r.status === 400, "a certificate that isn't a PDF or photo is refused");
    r = await linkPost(tok, { diet: "Vegan", insurance: good }, pdf());
    ok(r.status === 200, "with insurance and a certificate it saves");
    let row = await db.crew.findUnique({ where: { id: c.id } });
    ok(row.insuranceProvider === "Example Insurer" && row.insurancePolicyNo === "PL-123" && row.insuranceCoverType === "£5 million" && row.insuranceExpiry.toISOString().slice(0, 10) === future && row.insuranceFileName === "cert.pdf" && row.insuranceByThemselves && row.detailsToken === null, "the insurance and its certificate are saved on their record");
    ok((await db.notification.count({ where: { userId: admin.id, kind: "crew_insurance", title: "ZZ Ins Ann added their insurance" } })) === 1, "the Crew people are told to check it");
    r = await linkPost(tok2, { diet: "None" });
    ok(r.status === 200 && (await db.crew.findUnique({ where: { id: had.id } })).insuranceProvider === "Old Insurer", "someone with insurance in date can save without adding it again");

    // ── The office sees it ────────────────────────────────────────────────
    d = await json(await a(`/api/crew/${c.id}/profile`));
    ok(d.insurance?.copy?.name === "cert.pdf" && d.insurance.byThemselves === true, "their profile shows the certificate and that they added it");
    r = await a(`/api/crew/${c.id}/insurance-file`);
    ok(r.status === 200 && (r.headers.get("content-type") ?? "").includes("pdf"), "and the office can open it");
    ok((await anon(`/api/crew/${c.id}/insurance-file`)).status !== 200, "nobody else can");
    const list = await json(await a("/api/crew"));
    const mine = Array.isArray(list) && list.find(x => x.id === c.id);
    ok(mine && !("insuranceData" in mine) && !("detailsToken" in mine), "the crew list doesn't send the certificate file or the private link");

    // ── The crew app ──────────────────────────────────────────────────────
    const inv = await json(await a(`/api/crew/${c.id}/app-invite`, { method: "POST" }));
    const token = inv.link?.split("/").pop();
    const info = await json(await anon(`/api/invites/${token}`));
    const pw = crypto.randomBytes(9).toString("hex");
    await anon(`/api/invites/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw, acceptTerms: true, termsVersion: info.terms?.version }) });
    const u = await db.user.findUnique({ where: { email } });
    if (u) made.users.push(u.id);
    const jar = new Map();
    const keep = res => { for (const ck of res.headers.getSetCookie()) { const [kv] = ck.split(";"); const [k, ...v] = kv.split("="); jar.set(k, v.join("=")); } };
    const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    r = await fetch(`${BASE}/api/auth/csrf`); keep(r);
    const { csrfToken } = await r.json();
    r = await fetch(`${BASE}/api/auth/callback/credentials`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", cookie: cookie() }, body: new URLSearchParams({ csrfToken, email, password: pw, callbackUrl: BASE }) });
    keep(r);
    const me = (path, init = {}) => fetch(BASE + path, { ...init, redirect: "manual", headers: { ...(init.headers || {}), cookie: cookie() } });

    ok((await a("/api/crew-app/me/insurance")).status === 403, "the crew app's insurance card is for crew logins only");
    d = await json(await me("/api/crew-app/me/insurance"));
    ok(d.insurance?.provider === "Example Insurer" && d.insurance.expiresAt === future && d.insurance.hasCopy === true, "they see their insurance in the app");
    const form = new FormData();
    for (const [k, v] of Object.entries({ provider: "New Insurer", policyNo: "PL-999", coverType: "£10 million", expiresAt: later })) form.append(k, v);
    ok((await me("/api/crew-app/me/insurance", { method: "POST", body: form })).status === 400, "renewing needs the certificate");
    form.append("file", pdf("renewed.pdf"));
    r = await me("/api/crew-app/me/insurance", { method: "POST", body: form });
    d = await json(r);
    row = await db.crew.findUnique({ where: { id: c.id } });
    ok(r.status === 201 && d.insurance.provider === "New Insurer" && row.insuranceExpiry.toISOString().slice(0, 10) === later && row.insuranceFileName === "renewed.pdf", "they add their renewed insurance in the app, and it replaces the old one");

    // ── Booking checks it for everyone ────────────────────────────────────
    const { outOfDate } = await import("../lib/crewPickCore.ts");
    ok(outOfDate("2099-05-05", [], null, true).includes("No public liability insurance on file"), "booking warns when there's no insurance, crew or freelancer");
  } finally {
    await db.notification.deleteMany({ where: { title: { contains: "ZZ Ins " } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.userInvite.deleteMany({ where: { email } }).catch(() => {});
    await db.termsAcceptance.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
