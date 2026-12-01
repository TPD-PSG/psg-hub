import { run, BASE } from "./lib.mjs";
import { sendBlock, answerBlock, inPersonBlock, finalApprovalBlock } from "../lib/finalApproval.ts";
import { packageFields, packagingLines, lineText, packageCompleteBlock, packagedBlock, nextItemNumber, labelFor, labelWeight } from "../lib/packaging.ts";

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
    ok("error" in packageFields({ weightKg: -1 }) && packageFields({ weightKg: "125.25" }).data.weightKg === 125.3 && "error" in packagingLines([{ material: "box of frogs", quantity: 1, unit: "each" }]) && "error" in packagingLines([{ material: "plastic_wrap", quantity: 0, unit: "metres" }]) && "error" in packagingLines([{ material: "plastic_wrap", quantity: 2, unit: "yards" }]), "packaging details are checked: materials, quantities and units from the lists");
    ok(packagingLines([{ material: "plastic_wrap", quantity: "10", unit: "metres" }, { material: "", quantity: 1, unit: "each" }, { material: "edge_protectors", quantity: 8, unit: "each" }]).lines.length === 2 && lineText({ material: "plastic_wrap", quantity: 10, unit: "metres" }) === "Plastic wrap 10 metres" && lineText({ material: "edge_protectors", quantity: 8, unit: "each" }) === "Edge protectors × 8" && lineText({ material: "truck_blankets", quantity: 1, unit: "rolls" }) === "Truck blankets 1 roll", "packaging is lines of material, quantity and unit (blank lines skipped)");
    const base = { lines: 1, locationId: 1, labelPrintedAt: null, photoId: null, completedAt: null };
    ok(/Print its label/.test(packageCompleteBlock(base)) && /photo/.test(packageCompleteBlock({ ...base, labelPrintedAt: new Date() })) && packageCompleteBlock({ ...base, labelPrintedAt: new Date(), photoId: 3 }) === null, "a piece is packaged once its label is printed and a photo is in");
    ok(/where it's stored/.test(packageCompleteBlock({ ...base, locationId: null })) && /packed in/.test(packageCompleteBlock({ ...base, lines: 0 })), "…with its packaging and storage location");
    ok(/1 piece isn't/.test(packagedBlock([{ completedAt: new Date() }], 2)) && packagedBlock([{ completedAt: new Date() }], 1) === null, "Packaged completes once every piece is packaged");
    ok(nextItemNumber([null, 3, 1]) === 4 && nextItemNumber([]) === 1, "item numbers count on");
    const ls = labelFor({ title: "Mamma Mia!", subtitle: "UK tour" }, { label: "Palace arch", weightKg: 1250, weightNote: "not including LED screen", loadingPosition: "Nose", trailer: "2", itemNumber: 7 });
    ok(ls.title === "MAMMA MIA!" && ls.subtitle === "UK TOUR" && ls.piece === "PALACE ARCH" && ls.weight === "1,250 KG" && ls.weightNote === "(NOT INCLUDING LED SCREEN)" && ls.itemNumber === 7, "labels follow the TWS template: capitals, weight in kg with its note; one per piece");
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
    // A third piece still in the workshop: it isn't ready to package
    const flat = await db.buildPart.create({ data: { jobId: job.id, label: "Flat" } });
    await db.pieceWork.create({ data: { partId: flat.id, department: "carpentry", status: "on" } });
    // A fourth, approved, with carpentry on the quote that nobody has opened yet (audit 1 Dec)
    const carp = await db.workshopDiscipline.create({ data: { entityId: made.entity.id, name: "Carpentry" } });
    const wing = await db.buildPart.create({ data: { jobId: job.id, label: "Wing", stages: { create: [{ disciplineId: carp.id, hours: 8 }] } } });
    await db.pieceApproval.create({ data: { partId: wing.id, status: "approved" } });
    const P = `/api/build-packages/${job.id}`;
    d = await json(await f(P));
    const archP = () => d.pieces.find(x => x.id === arch.id);
    ok(d.pieces.length === 2 && !d.pieces.some(x => x.id === flat.id || x.id === wing.id) && d.waiting.find(x => x.label === "Flat")?.left.join() === "Build,Final approval" && !archP().pkg && d.locations.some(l => l.name === "Bay 3") && d.label.title === (prod ? "Approval Test Show" : "Approval test palace"), "pieces complete at every earlier stage are listed (the Flat waits), with the locations; labels use the production name");
    ok(d.waiting.find(x => x.label === "Wing")?.left.join() === "Build" && (await post(f, `/api/piece-packages/${wing.id}`, { weightKg: 5 }, "PUT")).status === 409, "a piece whose build work hasn't been opened yet still waits for its build");
    ok((await post(f, P, { labelSubtitle: "UK TOUR" }, "PATCH")).status === 403, "staff logins don't change the label settings");
    d = await json(await post(m, P, { labelTitle: "Approval Musical", labelSubtitle: "UK tour" }, "PATCH"));
    ok(d.label.title === "Approval Musical" && d.label.subtitle === "UK tour", "PSG staff set the production name and second line");
    r = await form(m, `${P}/artwork`, { artwork: png() });
    d = await json(r);
    ok(r.status === 201 && d.label.artworkUrl && (await f(d.label.artworkUrl)).status === 200 && (await c(d.label.artworkUrl)).status !== 200, "the production artwork is added for the labels");
    ok((await post(f, `/api/piece-packages/${arch.id}`, { locationId: 999999 }, "PUT")).status === 400, "the location must be the workshop's");
    d = await json(await post(f, `/api/piece-packages/${arch.id}`, { lines: [{ material: "plastic_wrap", quantity: 10, unit: "metres" }, { material: "edge_protectors", quantity: 8, unit: "each" }], locationId: bay.id, weightKg: 1250, weightNote: "Not including LED screen", loadingPosition: "Nose", trailer: "2", loadingAt: "2026-12-14T07:30:00.000Z" }, "PUT"));
    const k = archP().pkg;
    ok(k.lines.length === 2 && k.packed === "Plastic wrap 10 metres, Edge protectors × 8" && k.location === "Bay 3" && k.itemNumber === 1 && k.weightKg === 1250, "a staff login fills in the Arch's packaging (plastic wrap and edge protectors): item 1");
    const sp = await db.storedPiece.findFirst({ where: { jobId: job.id, name: "Arch" }, include: { moves: true } });
    ok(sp?.locationId === bay.id && sp.quantity === 1 && sp.moves[0]?.kind === "in", "…and it's in set storage at Bay 3");
    ok(/Print its label/.test(archP().completeWhy) && (await post(f, `/api/piece-packages/${arch.id}`, { action: "complete" })).status === 409, "it can't be completed before its label is printed");

    // The label page
    const html = (await (await f(`/spaces/${made.entity.slug}/jobs/${job.id}/labels?size=small&pieces=${arch.id}`, { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");
    ok(html.includes("APPROVAL MUSICAL") && html.includes("UK TOUR") && html.includes("ARCH") && html.includes("1,250 KG") && html.includes("(NOT INCLUDING LED SCREEN)") && html.includes("LOADING POSITION:") && html.includes("ITEM 1") && html.includes("150mm 100mm") && html.includes("height:96.00mm"), "the label page lays out the TWS label at 100×150mm");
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
    d = await json(await post(m, `/api/piece-packages/${door.id}`, { lines: [{ material: "truck_blankets", quantity: 2, unit: "each" }], weightKg: 80 }, "PUT"));
    ok(d.pieces.find(x => x.id === door.id).pkg.itemNumber === 2 && /where it's stored/.test(d.pieces.find(x => x.id === door.id).completeWhy), "the Door is item 2, and needs a location");
    stg = await json(await m(`/api/jobs/${job.id}/stages`));
    ok(/3 pieces aren't packaged/.test(stg.stages.find(s => s.stage === "packaged").completeWhy ?? ""), "the Packaged stage waits for the Door, the Flat and the Wing");
    ok((await post(m, `/api/piece-packages/${flat.id}`, { weightKg: 10 }, "PUT")).status === 409, "the Flat can't be packaged before its earlier stages are done");
    ok(d.toLoad.length === 1 && d.toLoad[0].piece === "Arch" && d.toLoad[0].packed.startsWith("Plastic wrap") && d.toLoad[0].trailer === "2" && d.toLoad[0].location === "Bay 3" && d.totalKg === 1250, "the to-be-loaded list has only packaged pieces: item, piece, weight, storage, trailer, loading time");
    d = await json(await post(f, `/api/piece-packages/${arch.id}`, { action: "loaded" }));
    ok(d.toLoad[0].loadedAt, "a piece is ticked off as loaded");
    ok((await post(f, `/api/piece-packages/${door.id}`, { action: "loaded" })).status === 409, "a piece that isn't packaged can't be ticked as loaded");
    d = await json(await post(f, `/api/piece-packages/${arch.id}`, { action: "reopen" }));
    ok(!d.pieces.find(x => x.id === arch.id).pkg.completedAt && !d.pieces.find(x => x.id === arch.id).pkg.loadedAt, "a packaged piece can be reopened, which clears its loaded tick");
    await post(f, `/api/piece-packages/${arch.id}`, { locationId: "" }, "PUT");
    const cleared = await db.storedPiece.findFirst({ where: { jobId: job.id, name: "Arch" }, include: { moves: { orderBy: { id: "desc" }, take: 1 } } });
    ok(cleared.locationId === null && cleared.moves[0]?.note?.includes("cleared"), "clearing its location takes it off the old one in Storage");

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
