import { run, BASE } from "./lib.mjs";
import { sendBlock, answerBlock, inPersonBlock, finalApprovalBlock } from "../lib/finalApproval.ts";
import { packageFields, packageCompleteBlock, packagedBlock, nextItemNumber, labelsFor, labelWeight } from "../lib/packaging.ts";

// TWS stage rework step 5: Final Approval (each finished piece photographed and sent to the
// designer, who approves it or says it requires attention; re-photo and resend) and Packaged
// (packaging, storage, load details, TWS-layout labels, a photo; complete once the label's printed
// and the photo's in; the to-be-loaded list).
export default () => run("approval-packaging", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const json = r => r.json();
  const made = { entity: null, freeHome: undefined };
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    ok(sendBlock("todo") === null && sendBlock("attention") === null && sendBlock("with_designer") && sendBlock("approved"), "a piece is sent when it's new or needs attention, not while it's with the designer");
    ok(answerBlock("with_designer", "approved", null) === null && /needs attention/.test(answerBlock("with_designer", "attention", null)) && answerBlock("todo", "approved", null), "attention needs feedback; only a piece with the designer is answered");
    ok(/project manager/.test(inPersonBlock("todo", false, "Dee")) && /who approved/.test(inPersonBlock("todo", true, null)) && inPersonBlock("attention", true, "Dee") === null, "only the PM records an approval in person, with who gave it");
    ok(/1 piece isn't/.test(finalApprovalBlock([{ status: "approved" }, { status: "attention" }])) && finalApprovalBlock([{ status: "approved" }]) === null && finalApprovalBlock([]), "Final Approval completes once every piece is approved");
    ok("error" in packageFields({ packaging: "box of frogs" }) && "error" in packageFields({ quantity: 0 }) && "error" in packageFields({ weightKg: -1 }) && packageFields({ weightKg: "125.25", quantity: "2" }).data.weightKg === 125.3, "packaging details are checked");
    const base = { packaging: "crate", locationId: 1, labelPrintedAt: null, photoId: null, completedAt: null };
    ok(/Print its label/.test(packageCompleteBlock(base)) && /photo/.test(packageCompleteBlock({ ...base, labelPrintedAt: new Date() })) && packageCompleteBlock({ ...base, labelPrintedAt: new Date(), photoId: 3 }) === null, "a piece is packaged once its label is printed and a photo is in");
    ok(/where it's stored/.test(packageCompleteBlock({ ...base, locationId: null })) && /type of packaging/.test(packageCompleteBlock({ ...base, packaging: null })), "…with its packaging and storage location");
    ok(/1 piece isn't/.test(packagedBlock([{ completedAt: new Date() }], 2)) && packagedBlock([{ completedAt: new Date() }], 1) === null, "Packaged completes once every piece is packaged");
    ok(nextItemNumber([null, 3, 1]) === 4 && nextItemNumber([]) === 1, "item numbers count on");
    const ls = labelsFor({ title: "Mamma Mia!", subtitle: "UK tour" }, { label: "Palace arch", quantity: 2, weightKg: 1250, weightNote: "not including LED screen", loadingPosition: "Nose", trailer: "2", itemNumber: 7 });
    ok(ls.length === 2 && ls[0].title === "MAMMA MIA!" && ls[0].subtitle === "UK TOUR" && ls[0].piece === "PALACE ARCH" && ls[0].weight === "1,250 KG" && ls[0].weightNote === "(NOT INCLUDING LED SCREEN)" && ls[1].of?.n === 2, "labels follow the TWS template: capitals, weight in kg with its note, one per unit");
    ok(labelWeight(null) === "" && labelWeight(80.5) === "80.5 KG", "weights read as KG");

    // ── A build ──────────────────────────────────────────────────────────────
    made.entity = await db.entity.create({ data: { name: "Approval test workshop", slug: "approval-test", hasSpace: true } });
    const prod = await db.production.create({ data: { name: "Approval Test Show" } }).catch(() => null);
    const job = await db.job.create({ data: { number: "J-2099-891", title: "Approval test palace", jobType: "workshop", entityId: made.entity.id, stage: "final_approval", pmUserId: admin.id, ...(prod ? { forProductionId: prod.id } : {}) } });
    made.prod = prod;
    const arch = await db.buildPart.create({ data: { jobId: job.id, label: "Arch" } });
    const door = await db.buildPart.create({ data: { jobId: job.id, label: "Door" } });
    const other = await db.job.create({ data: { number: "J-2099-892", title: "Approval other job", jobType: "workshop", entityId: made.entity.id } });
    await db.jobStage.createMany({ data: [{ jobId: job.id, stage: "quote", status: "done" }, { jobId: job.id, stage: "confirmation", status: "done" }, { jobId: job.id, stage: "final_approval", status: "open" }, { jobId: job.id, stage: "packaged", status: "open" }] });
    made.freeHome = (await db.user.findUnique({ where: { id: free.id }, select: { homeEntityId: true } })).homeEntityId;
    await db.user.update({ where: { id: free.id }, data: { homeEntityId: made.entity.id } });
    const prof = await db.staffProfile.create({ data: { entityId: made.entity.id, name: "Free Lance", email: free.email.toLowerCase() } });
    await db.buildStaff.create({ data: { jobId: job.id, profileId: prof.id, department: "scenic", status: "booked" } });
    await db.jobContact.create({ data: { jobId: job.id, role: "designer", name: "Dee Signer", email: "dee.approval@example.test", portalToken: "approval-test-token-abcdefghijkl" } });
    const bay = await db.storageLocation.create({ data: { entityId: made.entity.id, name: "Bay 3" } });
    const m = await login(member.email), a = await login(admin.email), f = await login(free.email), c = await login(client.email);
    const anon = (url, init) => fetch(BASE + url, init);
    const post = (who, url, body, method = "POST") => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    const form = (who, url, fields, method = "POST") => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.append(k, v); return fetch(BASE + url, { method, body: fd, headers: who ? { cookie: who.cookie } : {} }); };
    const png = () => new Blob([PNG], { type: "image/png" });
    const A = `/api/build-approvals/${job.id}`, L = "/api/designer-link/approval-test-token-abcdefghijkl";

    // ── Final Approval ───────────────────────────────────────────────────────
    let d = await json(await f(A));
    const archA = () => d.pieces.find(p => p.id === arch.id);
    ok(d.pieces.length === 2 && archA().status === "todo" && d.hasDesigner && /2 pieces aren't/.test(d.stageBlock), "every piece starts not sent; the stage waits for both");
    ok((await f(`/api/build-approvals/${other.id}`)).status === 403 && [401, 403].includes((await c(A)).status), "only people on the build see it");
    ok((await form(f, `/api/piece-approvals/${arch.id}`, { note: "x" })).status === 400, "sending needs a photo");
    let r = await form(f, `/api/piece-approvals/${arch.id}`, { photo: png(), note: "Shown under workshop lights" });
    d = await json(r);
    ok(r.status === 201 && archA().status === "with_designer" && archA().rounds.length === 1 && archA().rounds[0].note === "Shown under workshop lights", "a staff login sends the finished Arch to the designer with a photo");
    ok((await form(f, `/api/piece-approvals/${arch.id}`, { photo: png() })).status === 409, "it can't be sent again while it's with the designer");
    const photoUrl = archA().rounds[0].url;
    ok((await f(photoUrl)).status === 200 && (await anon(photoUrl)).status === 401 && (await anon(`${photoUrl}?t=approval-test-token-abcdefghijkl`)).status === 200 && (await anon(`${photoUrl}?t=wrong-token-xxxxxxxxxxxxxxxx`)).status === 403, "the photo: the build's people and the designer's link see it, nobody else");

    // The designer, by their link
    let p = await json(await anon(L));
    const pa = () => p.pieces.find(x => x.id === arch.id);
    ok(pa()?.waiting && pa().rounds[0].url.includes("?t=") && !p.pieces.some(x => x.id === door.id), "the designer sees the Arch waiting (and not the unsent Door)");
    ok((await anon(`${L}/pieces/${arch.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: "attention" }) })).status === 400, "requires attention needs their notes");
    r = await anon(`${L}/pieces/${arch.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: "attention", feedback: "Top edge needs more ageing" }) });
    p = await json(r);
    ok(r.status === 200 && pa().status === "attention" && !pa().waiting, "the designer says the Arch requires attention");
    ok((await db.notification.count({ where: { userId: { in: [admin.id, free.id] }, title: { contains: "needs attention: Arch" } } })) === 2, "the PM and whoever sent it are told");
    d = await json(await f(A));
    ok(archA().status === "attention" && archA().rounds[0].feedback === "Top edge needs more ageing" && archA().sendWhy === null, "the workshop sees the feedback and can send it again");
    d = await json(await form(f, `/api/piece-approvals/${arch.id}`, { photo: png(), note: "Aged the top edge" }));
    ok(archA().status === "with_designer" && archA().rounds.length === 2, "re-photographed and sent again");
    r = await anon(`${L}/pieces/${arch.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: "approved" }) });
    p = await json(r);
    ok(r.status === 200 && pa().status === "approved" && pa().approvedBy === "Dee Signer", "the designer approves it");
    ok((await anon(`${L}/pieces/${arch.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer: "approved" }) })).status === 409, "…once");

    // The PM records the Door's approval in person
    ok((await post(m, `/api/piece-approvals/${door.id}`, { by: "Dee Signer" }, "PUT")).status === 403, "a member who isn't the PM can't record an approval");
    let stg = await json(await m(`/api/jobs/${job.id}/stages`));
    ok(/1 piece isn't approved/.test(stg.stages.find(s => s.stage === "final_approval").completeWhy ?? ""), "the stage waits for the Door");
    d = await json(await post(a, `/api/piece-approvals/${door.id}`, { by: "Dee Signer" }, "PUT"));
    ok(d.pieces.find(x => x.id === door.id).status === "approved" && /in person/.test(d.pieces.find(x => x.id === door.id).approvedBy), "the PM records the Door approved in person");
    ok((await post(m, `/api/jobs/${job.id}/stages`, { stage: "final_approval", action: "complete" })).status === 200, "with every piece approved, Final Approval can be marked complete");

    // ── Packaged ─────────────────────────────────────────────────────────────
    const P = `/api/build-packages/${job.id}`;
    d = await json(await f(P));
    const archP = () => d.pieces.find(x => x.id === arch.id);
    ok(d.pieces.length === 2 && !archP().pkg && d.locations.some(l => l.name === "Bay 3") && d.label.title === (prod ? "Approval Test Show" : "Approval test palace"), "every piece is listed with the workshop's locations; labels use the production name");
    ok((await post(f, P, { labelSubtitle: "UK TOUR" }, "PATCH")).status === 403, "staff logins don't change the label settings");
    d = await json(await post(m, P, { labelTitle: "Approval Musical", labelSubtitle: "UK tour" }, "PATCH"));
    ok(d.label.title === "Approval Musical" && d.label.subtitle === "UK tour", "PSG staff set the production name and second line");
    r = await form(m, `${P}/artwork`, { artwork: png() });
    d = await json(r);
    ok(r.status === 201 && d.label.artworkUrl && (await f(d.label.artworkUrl)).status === 200 && (await c(d.label.artworkUrl)).status !== 200, "the production artwork is added for the labels");
    ok((await post(f, `/api/piece-packages/${arch.id}`, { packaging: "crate", locationId: 999999 }, "PUT")).status === 400, "the location must be the workshop's");
    d = await json(await post(f, `/api/piece-packages/${arch.id}`, { packaging: "crate", quantity: 2, unit: "crates", locationId: bay.id, weightKg: 1250, weightNote: "Not including LED screen", loadingPosition: "Nose", trailer: "2", loadingAt: "2026-12-14T07:30:00.000Z" }, "PUT"));
    const k = archP().pkg;
    ok(k.packaging === "crate" && k.quantity === 2 && k.location === "Bay 3" && k.itemNumber === 1 && k.weightKg === 1250, "a staff login fills in the Arch's packaging: item 1");
    const sp = await db.storedPiece.findFirst({ where: { jobId: job.id, name: "Arch" }, include: { moves: true } });
    ok(sp?.locationId === bay.id && sp.quantity === 2 && sp.moves[0]?.kind === "in", "…and it's in set storage at Bay 3");
    ok(/Print its label/.test(archP().completeWhy) && (await post(f, `/api/piece-packages/${arch.id}`, { action: "complete" })).status === 409, "it can't be completed before its label is printed");

    // The label page
    const html = (await (await f(`/spaces/${made.entity.slug}/jobs/${job.id}/labels?size=small&pieces=${arch.id}`, { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");
    ok(html.includes("APPROVAL MUSICAL") && html.includes("UK TOUR") && html.includes("ARCH") && html.includes("1,250 KG") && html.includes("(NOT INCLUDING LED SCREEN)") && html.includes("LOADING POSITION:") && html.includes("1 OF 2") && html.includes("150mm 100mm"), "the label page lays out the TWS label at 100×150mm, one per crate");
    const a4 = await (await m(`/spaces/${made.entity.slug}/jobs/${job.id}/labels`, { headers: { accept: "text/html" } })).text();
    ok(a4.includes("297mm 210mm") && (await (await c(`/spaces/${made.entity.slug}/jobs/${job.id}/labels`, { headers: { accept: "text/html" } })).text()).includes("APPROVAL MUSICAL") === false, "A4 too; clients can't open it");
    d = await json(await post(f, P, { printed: [arch.id] }));
    ok(archP().pkg.labelPrintedAt && /photo/.test(archP().completeWhy), "printing notes the label as printed; a photo is still needed");
    r = await form(f, `/api/piece-packages/${arch.id}/photo`, { photo: png() });
    d = await json(r);
    ok(r.status === 201 && archP().pkg.photoUrl && archP().completeWhy === null, "a photo of it packed goes in");
    d = await json(await post(f, `/api/piece-packages/${arch.id}`, { action: "complete" }));
    ok(archP().pkg.completedAt, "the Arch is packaged");
    ok((await post(f, `/api/piece-packages/${arch.id}`, { trailer: "3" }, "PUT")).status === 409, "a packaged piece is locked until it's reopened");

    // The Door, with no location yet, then the stage and the load list
    d = await json(await post(m, `/api/piece-packages/${door.id}`, { packaging: "soft_cover", weightKg: 80 }, "PUT"));
    ok(d.pieces.find(x => x.id === door.id).pkg.itemNumber === 2 && /where it's stored/.test(d.pieces.find(x => x.id === door.id).completeWhy), "the Door is item 2, and needs a location");
    stg = await json(await m(`/api/jobs/${job.id}/stages`));
    ok(/1 piece isn't packaged/.test(stg.stages.find(s => s.stage === "packaged").completeWhy ?? ""), "the Packaged stage waits for the Door");
    ok(d.toLoad.length === 2 && d.toLoad[0].piece === "Arch" && d.toLoad[0].trailer === "2" && d.toLoad[0].location === "Bay 3" && d.totalKg === 2580, "the to-be-loaded list: item, piece, weight, storage, trailer, loading time; 2,580 kg in all");
    d = await json(await post(f, `/api/piece-packages/${arch.id}`, { action: "loaded" }));
    ok(d.toLoad[0].loadedAt, "a piece is ticked off as loaded");
    ok((await post(f, `/api/piece-packages/${arch.id}`, { action: "reopen" })).status === 200, "a packaged piece can be reopened");

    // Pages
    const sp2 = await (await m(`/spaces/${made.entity.slug}/jobs/${job.id}/stage/packaged`, { headers: { accept: "text/html" } })).text();
    const fa = await (await m(`/spaces/${made.entity.slug}/jobs/${job.id}/stage/final_approval`, { headers: { accept: "text/html" } })).text();
    ok(sp2.includes('aria-label="Packaged"') && fa.includes('aria-label="Final approval"'), "the stage pages have their panels");
    const portal = (await (await anon(`/designer-link/approval-test-token-abcdefghijkl`)).text()).replace(/<!-- -->/g, "");
    ok(portal.includes("Finished pieces to approve") && portal.includes("Arch"), "the designer portal shows the finished pieces");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    if (made.freeHome !== undefined) await db.user.update({ where: { id: free.id }, data: { homeEntityId: made.freeHome } }).catch(() => {});
    if (made.entity) {
      await db.storedPiece.deleteMany({ where: { entityId: made.entity.id } }).catch(() => {});
      await db.job.deleteMany({ where: { entityId: made.entity.id } });
      await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {});
    }
    if (made.prod) await db.production.delete({ where: { id: made.prod.id } }).catch(() => {});
    await db.notification.deleteMany({ where: { OR: [{ title: { contains: "Approval test palace" } }, { title: { contains: ": Arch" } }, { title: { contains: ": Door" } }] } }).catch(() => {});
  }
});

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
