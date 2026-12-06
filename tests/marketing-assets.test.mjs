import { run, BASE } from "./lib.mjs";

// Marketing module stage 1b (6 Dec 2026): asset library, image rights, production Marketing
// sign-off, client sign-off requests, and "only cleared images go on a post". No email is sent
// (locally the mail isn't set up, so sending fails safely) and no Claude calls are made.
export default () => run("marketing-assets", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const tag = `Ma${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
  const upload = (who, fields, files = [[PNG, "image/png", "set.png"]]) => {
    const fd = new FormData();
    for (const [b, t, n] of files) fd.append("files", new Blob([b], { type: t }), n);
    for (const [k, v] of Object.entries(fields)) fd.append(k, String(v));
    return fetch(`${BASE}/api/marketing/assets`, { method: "POST", body: fd, headers: { cookie: who.cookie } });
  };
  const orig = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
  const setPerms = p => db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify(p) } });
  let entity = null;
  try {
    const a = await login(admin.email);
    const brand = await db.marketingBrand.create({ data: { name: `${tag} Brand`, channels: { create: [{ platform: "linkedin" }] } } });
    const prod = await db.production.create({ data: { name: `${tag} Lyric Show`, type: "Other" } });

    // ── Uploading ─────────────────────────────────────────────────────────
    ok((await upload(a, { brandId: brand.id }, [["<script>1</script>", "text/html", "x.html"]])).status === 415, "only pictures and video can be uploaded");
    ok((await upload(a, { brandId: brand.id }, [])).status === 400, "at least one file");
    let r = await upload(a, { brandId: brand.id, creditLine: "Ours", tags: "workshop" });
    const own = (await json(r)).assets?.[0];
    ok(r.status === 201 && own?.rights === "cleared" && own.kind === "photo", "our own photo goes in cleared");
    ok((await upload(a, { brandId: brand.id, productionId: prod.id, rights: "cleared" })).status === 400, "a show photo can't be cleared before the client signs off");
    r = await upload(a, { brandId: brand.id, productionId: prod.id, needsCredit: true, creditLine: "Set design: A. Designer" }, [[PNG, "image/png", "show1.png"], [PNG, "image/png", "show2.png"]]);
    const show = (await json(r)).assets ?? [];
    ok(r.status === 201 && show.length === 2 && show.every(x => x.rights === "awaiting_client" && x.needsCredit), "a production's photos wait for the client, with the designer credit");
    const file = await a(`/api/marketing/assets/${own.id}/file`);
    ok(file.status === 200 && file.headers.get("content-type") === "image/png", "the picture opens");
    ok((await send(a, `/api/marketing/assets/${show[0].id}`, "PUT", { rights: "cleared" })).status === 400, "and can't be cleared by hand either");
    let list = await json(await a("/api/marketing/assets"));
    const w = list.waiting?.find(x => x.id === prod.id);
    ok(w?.photos === 2 && w.request === null, "the production is listed as waiting for sign-off");

    // ── Only cleared pictures go on a post ────────────────────────────────
    r = await send(a, "/api/marketing", "POST", { title: `${tag} post`, brandId: brand.id, channel: "linkedin", assetIds: [own.id, show[0].id] });
    ok(r.status === 400 && /cleared/i.test((await json(r)).error ?? ""), "a post with an uncleared picture is refused");
    r = await send(a, "/api/marketing", "POST", { title: `${tag} post`, brandId: brand.id, channel: "linkedin", assetIds: [own.id] });
    const post = await json(r);
    ok(r.status === 201 && post.assets?.[0]?.asset.id === own.id, "a cleared one goes on");
    ok((await send(a, `/api/marketing/${post.id}`, "PUT", { assetIds: [show[1].id] })).status === 400, "and can't be swapped for an uncleared one");

    // ── Asking the client (no email goes locally) ─────────────────────────
    const draft = await json(await a(`/api/marketing/rights-requests?productionId=${prod.id}`));
    ok(draft.subject?.includes(`${tag} Lyric Show`) && /2 photos/.test(draft.body ?? ""), "the request email is drafted for checking");
    ok((await send(a, "/api/marketing/rights-requests", "POST", { productionId: prod.id, toEmail: "nope", subject: "s", body: "b" })).status === 400, "it needs a real address");
    r = await send(a, "/api/marketing/rights-requests", "POST", { productionId: prod.id, toEmail: "producer@example.test", subject: draft.subject, body: draft.body });
    ok(r.status === 502 && (await db.marketingRightsRequest.count({ where: { productionId: prod.id } })) === 0, "if the email doesn't go, nothing is logged as sent");
    const req = await db.marketingRightsRequest.create({ data: { productionId: prod.id, toEmail: "producer@example.test", toName: "Pat Producer", sentAt: new Date(Date.now() - 2 * 86400000), lastSentAt: new Date(Date.now() - 2 * 86400000) } });
    const remind = await json(await a(`/api/marketing/rights-requests/${req.id}`));
    ok(/^Reminder/.test(remind.subject ?? "") && remind.body?.startsWith("Hi Pat"), "a reminder is drafted");
    r = await send(a, `/api/marketing/rights-requests/${req.id}`, "POST", { subject: remind.subject, body: remind.body });
    ok(r.status === 502 && (await db.marketingRightsRequest.findUnique({ where: { id: req.id } })).reminders === 0, "an unsent reminder isn't counted");
    list = await json(await a("/api/marketing/assets"));
    ok(list.waiting?.find(x => x.id === prod.id)?.request?.id === req.id, "the waiting list shows the request");

    // ── Sign-off ──────────────────────────────────────────────────────────
    ok((await json(await a(`/api/marketing/signoff?productionId=${prod.id}`))).waiting === 2, "the production's tick says 2 photos wait");
    r = await send(a, "/api/marketing/signoff", "POST", { productionId: prod.id, signedOff: true });
    const after = await db.marketingAsset.findMany({ where: { productionId: prod.id } });
    ok(r.status === 200 && after.every(x => x.rights === "cleared"), "ticking Marketing sign-off clears its photos");
    ok((await db.marketingRightsRequest.findUnique({ where: { id: req.id } })).outcome === "signed_off" && (await json(await a(`/api/marketing/signoff?productionId=${prod.id}`))).signedOffAt, "and closes the request");
    ok((await send(a, `/api/marketing/${post.id}`, "PUT", { assetIds: [own.id, show[1].id] })).status === 200, "now they can go on a post");
    await send(a, "/api/marketing/signoff", "POST", { productionId: prod.id, signedOff: false });
    ok((await db.marketingAsset.findMany({ where: { productionId: prod.id } })).every(x => x.rights === "awaiting_client"), "unticking puts them back to awaiting client");
    const req2 = await db.marketingRightsRequest.create({ data: { productionId: prod.id, toEmail: "producer@example.test" } });
    await send(a, `/api/marketing/rights-requests/${req2.id}`, "PUT", { outcome: "declined" });
    ok((await db.marketingAsset.findMany({ where: { productionId: prod.id } })).every(x => x.rights === "not_for_use" && x.rightsNote === "Client declined"), "if the client says no, they become not for use");

    // ── Deleting ──────────────────────────────────────────────────────────
    await db.marketingPost.update({ where: { id: post.id }, data: { status: "approved" } });
    ok((await send(a, `/api/marketing/assets/${own.id}`, "DELETE")).status === 409, "a picture on an approved post is kept");
    await db.marketingPost.update({ where: { id: post.id }, data: { status: "draft" } });
    ok((await send(a, `/api/marketing/assets/${own.id}`, "DELETE")).status === 200 && !(await db.marketingAsset.findUnique({ where: { id: own.id } })), "otherwise it can be deleted");

    // ── Who sees what ─────────────────────────────────────────────────────
    const f = await login(free.email);
    ok((await f("/api/marketing/assets")).status === 403, "freelancers can't see the library");
    let m = await login(member.email);
    ok((await m("/api/marketing/assets")).status === 403 && (await m(`/api/marketing/signoff?productionId=${prod.id}`)).status === 403, "nor staff without Marketing (so no sign-off tick shows for them)");
    entity = await db.entity.create({ data: { name: `${tag} Co` } });
    const other = await db.marketingBrand.create({ data: { name: `${tag} Mine`, entityId: entity.id } });
    const mineAsset = await db.marketingAsset.create({ data: { title: `${tag} mine`, brandId: other.id, fileName: "m.png", fileMime: "image/png", fileSize: 10, fileData: PNG.toString("base64") } });
    await setPerms({ modules: ["productions", "marketing"], allProductions: false, entityIds: [entity.id] });
    m = await login(member.email);
    const seen = (await json(await m("/api/marketing/assets"))).assets?.map(x => x.id) ?? [];
    ok(seen.includes(mineAsset.id) && !seen.some(id => show.some(s => s.id === id)), "staff limited to a company see only its assets");
    ok((await m(`/api/marketing/assets/${show[0].id}/file`)).status === 404 && (await m(`/api/marketing/signoff?productionId=${prod.id}`)).status === 404, "and can't open others' files or productions");
    ok((await upload(m, {})).status === 400, "their uploads must say which brand");
  } finally {
    await db.marketingPost.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingAsset.deleteMany({ where: { OR: [{ brand: { name: { startsWith: tag } } }, { production: { name: { startsWith: tag } } }, { title: { startsWith: tag } }] } });
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: tag } } });
    await db.production.deleteMany({ where: { name: { startsWith: tag } } });
    if (entity) await db.entity.delete({ where: { id: entity.id } }).catch(() => {});
    await db.user.update({ where: { id: member.id }, data: { permissions: orig } }).catch(() => {});
  }
});
