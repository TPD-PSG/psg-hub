import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

// PSG Hub phone app, stage 11a (19 Dec 2026): Assets from the phone, through the Hub's own Assets routes
// with the phone's sign-in. My kit and the use policy; an asset by its number or its label's address;
// signing for kit issued to you; logging a check; reporting a fault, adding a photo, reporting it lost.
// Freelancers can't. Own test data (example.test, ZZ names, a ZZ asset), removed at the end. Nobody is
// emailed; files stay in this Mac's database.
export default () => run("app-assets", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");
  const today = new Date().toISOString().slice(0, 10);
  // A 1×1 PNG: stands in for a saved signature and a photo
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

  const tag = crypto.randomBytes(3).toString("hex").toUpperCase();
  const emails = ["mem", "oth", "fre"].map(x => `app-as-${x}-${tag.toLowerCase()}@example.test`);
  const made = { users: [], asset: null, entity: null };
  try {
    const user = (email, name, role) => db.user.create({ data: { email, name, role, passwordHash: "x", permissions: JSON.stringify({ modules: [], allProductions: false }) } });
    const mem = await user(emails[0], `ZZ AS Mem ${tag}`, "member"), oth = await user(emails[1], `ZZ AS Oth ${tag}`, "member"), fre = await user(emails[2], `ZZ AS Fre ${tag}`, "freelancer");
    made.users.push(mem.id, oth.id, fre.id);
    const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
    const phone = async (email, code) => {
      await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const m = await phone(emails[0], "581371"), o = await phone(emails[1], "581372"), f = await phone(emails[2], "581373");

    // A ZZ asset, issued to the member, with a PAT check. Its company is the PSG company set in
    // Inter-company settings or, with none set (as on a test Hub), a ZZ company made here.
    const ic = await db.icSettings.findUnique({ where: { id: 1 } });
    let entityId = ic?.psgEntityId ?? null;
    if (!entityId) { const e = await db.entity.create({ data: { name: `ZZ Assets Co ${tag}` } }); made.entity = e.id; entityId = e.id; }
    const reg = await json(await m("/api/assets?q=zz-none"));
    ok(Array.isArray(reg.companies) && reg.companies.some(c => c.id === entityId), "staff on the phone can open the register");
    const number = `A-ZZ${tag}`;
    const asset = await db.asset.create({ data: { number, entityId, type: "it", name: `ZZ Laptop ${tag}`, make: "ZZ Make", serial: `SN${tag}`, location: "ZZ Office" } });
    made.asset = asset.id;
    const issue = await db.assetIssue.create({ data: { assetId: asset.id, userId: mem.id, personName: mem.name, issuedByName: "ZZ Keeper" } });
    const check = await db.assetCheck.create({ data: { assetId: asset.id, kind: "pat", label: "", intervalMonths: 12 } });

    ok((await f("/api/assets/mine")).status === 403 && (await f(`/api/assets/${number}`)).status === 403, "freelancers can't see Assets");

    let r = await m("/api/assets/mine");
    let mine = await json(r);
    const k = mine.kit?.find(x => x.asset.number === number);
    ok(r.status === 200 && k && !k.signedAt && typeof mine.policy?.text === "string" && mine.policy.text.length > 20, "my kit lists it, not signed yet, with the use policy");

    r = await m(`/api/assets/${encodeURIComponent(number.toLowerCase())}`);
    let one = await json(r);
    ok(r.status === 200 && one.asset?.id === asset.id && one.asset.issues?.[0]?.userId === mem.id && one.me === mem.id, "an asset by its number (any case) shows who has it, and who I am");
    ok(one.asset?.bookValue === null, "no book value for ordinary staff");
    const found = await json(await m(`/api/assets?q=${encodeURIComponent(`https://hub.example/k/${number}`)}`));
    ok(found.assets?.length === 1 && found.assets[0].number === number, "a label's address finds it in the search");

    // Signing
    r = await o(`/api/asset-issues/${issue.id}/sign`, { signature: PNG, agreed: true });
    ok(r.status === 400, "only the person it's issued to can sign");
    r = await m(`/api/asset-issues/${issue.id}/sign`, { signature: PNG, agreed: false });
    ok(r.status === 400, "signing needs the tick to agree to the policy");
    r = await m(`/api/asset-issues/${issue.id}/sign`, { signature: "data:image/svg+xml;base64,PHN2Zz4=", agreed: true });
    ok(r.status === 400, "a drawn SVG isn't taken (the phone sends the saved PNG signature)");
    r = await m(`/api/asset-issues/${issue.id}/sign`, { signature: PNG, agreed: true });
    mine = await json(r);
    ok(r.status === 200 && mine.kit?.find(x => x.id === issue.id)?.signedAt, "signed with the saved signature");

    // Checks
    let c = await json(await m(`/api/assets/${number}/checks`));
    ok(c.checks?.length === 1 && c.checks[0].status === "never", "its checks, needing a first record");
    r = await m(`/api/asset-checks/${check.id}/records`, { passed: false, doneAt: today, notes: "" });
    ok(r.status === 400, "a failed check needs to say what failed");
    r = await m(`/api/asset-checks/${check.id}/records`, { passed: true, doneAt: today, notes: "ZZ fine", certificate: { name: "pat.png", dataUrl: PNG } });
    c = await json(await m(`/api/assets/${number}/checks`));
    ok(r.status < 300 && c.checks?.[0]?.status === "ok" && c.checks[0].records?.[0]?.passed === true, "a passed check with a photo makes it OK");

    // Fault, photo, lost
    r = await m(`/api/assets/${asset.id}/care`, { repair: { fault: "" } });
    ok(r.status === 400, "a fault needs to say what's wrong");
    r = await m(`/api/assets/${asset.id}/care`, { repair: { fault: `ZZ won't start ${tag}`, notes: "" } });
    one = await json(await m(`/api/assets/${number}`));
    ok(r.status < 300 && one.asset?.status === "repair", "reporting a fault marks it in repair");
    r = await m(`/api/assets/${asset.id}/files`, { files: [{ name: "photo.png", dataUrl: PNG, kind: "photo" }] });
    one = await json(await m(`/api/assets/${number}`));
    const file = one.asset?.files?.[0];
    ok(r.status < 300 && file?.mime === "image/png", "a photo is added");
    ok(file && (await m(`/api/asset-files/${file.id}`)).status === 200, "…and opens on the phone");
    r = await m(`/api/assets/${asset.id}/care`, { loss: { kind: "stolen", details: "ZZ taken from a van", personalData: undefined } });
    ok(r.status === 400, "lost or stolen needs the personal-data answer");
    r = await m(`/api/assets/${asset.id}/care`, { loss: { kind: "stolen", details: "ZZ taken from a van", place: "ZZ car park", happenedAt: today, personalData: true, policeRef: "ZZ123" } });
    one = await json(await m(`/api/assets/${number}`));
    mine = await json(await m("/api/assets/mine"));
    ok(r.status < 300 && one.asset?.status === "lost" && !one.asset.issues?.length && !mine.kit?.some(x => x.id === issue.id), "reported stolen: marked lost and off my kit");
    ok(one.events?.some(e => /stolen/.test(e.text) && /72 hours/.test(e.text)), "the history says the breach decision is due");
  } finally {
    const id = made.asset;
    if (id) {
      await db.assetCheckRecord.deleteMany({ where: { check: { assetId: id } } }).catch(() => {});
      for (const t of ["assetCheck", "assetIssue", "assetRepair", "assetLoss", "assetFile", "assetEvent"]) await db[t].deleteMany({ where: { assetId: id } }).catch(() => {});
      await db.asset.delete({ where: { id } }).catch(() => {});
    }
    if (made.entity) await db.entity.delete({ where: { id: made.entity } }).catch(() => {});
    await db.appDevice.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email: { in: emails } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
