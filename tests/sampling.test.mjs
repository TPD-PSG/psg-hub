import { run, BASE } from "./lib.mjs";
import { uploadBlock, sendBlock, answerBlock, afterAnswer, withMoreRounds, cleanTags, samplingCompleteBlock } from "../lib/samples.ts";

// TWS stage rework step 3: scenic samples and the designer portal. Staff upload up to 3 images a
// round (tagged; recipe and method staff-only) and send the round to the designer, who approves
// an image or asks for the next round with notes; at the last round they can ask for more, and
// staff can allow extra rounds as a variation. Designers come in by private link or login.
export default () => run("sampling", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member] = users;
  const json = r => r.json();
  const anon = (path, init = {}) => fetch(BASE + path, { ...init, headers: { "Content-Type": "application/json", ...(init.headers ?? {}) }, redirect: "manual" });
  const made = { entity: null, emails: [], clientId: undefined };
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    const s1 = { status: "draft", round: 1, maxRounds: 3 };
    ok(uploadBlock(s1, 2) === null && /up to 3/.test(uploadBlock(s1, 3)) && uploadBlock({ ...s1, status: "with_designer" }, 0), "up to 3 images a round, not while it's with the designer");
    ok(/at least one/.test(sendBlock(s1, 0, true)) && /designer/.test(sendBlock(s1, 1, false)) && sendBlock(s1, 1, true) === null, "a round needs an image and a designer to send to");
    const w = { status: "with_designer", round: 1, maxRounds: 3 };
    ok(/Pick/.test(answerBlock(w, "approve", false, null)) && answerBlock(w, "approve", true, null) === null, "approving needs a chosen image");
    ok(/Say what/.test(answerBlock(w, "next", false, null)) && answerBlock(w, "next", false, "darker") === null && /rounds left/.test(answerBlock(w, "more", false, "x")), "the next round needs notes; more rounds only at the last");
    ok(/last round/.test(answerBlock({ ...w, round: 3 }, "next", false, "x")) && answerBlock({ ...w, round: 3 }, "more", false, "x") === null, "at round 3 of 3: approve or ask for more");
    ok(afterAnswer(w, "next").round === 2 && afterAnswer(w, "approve").status === "approved" && afterAnswer({ ...w, round: 3 }, "more").status === "more_asked", "answers move the sample on");
    const m = withMoreRounds({ status: "more_asked", round: 3, maxRounds: 3 }, 2);
    ok(m.maxRounds === 5 && m.round === 4 && m.status === "feedback", "allowing 2 more rounds after the designer asked: round 4 of 5");
    ok(cleanTags(" Brick, #aged ,brick,, Mossy Wall ").join("|") === "brick|aged|mossy wall", "tags are tidied");
    ok(samplingCompleteBlock([]) && /1 sample/.test(samplingCompleteBlock([{ status: "approved" }, { status: "feedback" }])) && samplingCompleteBlock([{ status: "approved" }]) === null, "Scenic Sampling completes once every sample is approved");

    // ── A build with samples ─────────────────────────────────────────────────
    made.entity = await db.entity.create({ data: { name: "Sampling test workshop", slug: "sampling-test", hasSpace: true } });
    const job = await db.job.create({ data: { number: "J-2099-771", title: "Sampling test castle", jobType: "workshop", entityId: made.entity.id, stage: "confirmation" } });
    const part = await db.buildPart.create({ data: { jobId: job.id, label: "Castle wall" } });
    const mm = await login(member.email), f = await login(free.email), c = await login(client.email);
    const post = (who, url, body, method = "POST") => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    const upload = (url, n, extra = {}) => { const fd = new FormData(); for (let i = 0; i < n; i++) fd.append("images", new Blob([PNG], { type: "image/png" }), `s${i}.png`); for (const [k, v] of Object.entries(extra)) fd.append(k, v); return fetch(BASE + url, { method: "POST", body: fd, headers: { cookie: mm.cookie } }); };
    const J = `/api/jobs/${job.id}/samples`;
    ok((await f(J)).status === 403 && (await c(J)).status === 403, "only PSG staff see a build's samples");
    let d = await json(await post(mm, J, { name: "Aged stone", partId: part.id, recipe: "SECRET-RECIPE 2:1 umber", method: "SECRET-METHOD dry brush" }));
    const stone = d.samples[0];
    ok(stone.status === "draft" && stone.part.id === part.id && stone.recipe.startsWith("SECRET"), "a sample on the Castle wall, with its recipe and method");
    ok((await post(mm, J, { name: "x", partId: 999999 })).status === 400, "only this build's pieces");
    let r = await upload(`/api/samples/${stone.id}/images`, 2, { caption: "Option warm", tags: "Stone, aged" });
    d = await json(r);
    ok(r.status === 201 && d.samples[0].images.length === 2 && d.samples[0].images[0].tags.join() === "stone,aged", "two images uploaded to round 1, tagged");
    ok((await upload(`/api/samples/${stone.id}/images`, 2)).status === 400, "a round has up to 3 images");
    // Renaming the sample and changing an image's caption (2 Dec 2026)
    d = await json(await post(mm, `/api/samples/${stone.id}`, { name: "  Aged   stone wall " }, "PATCH"));
    ok(d.samples[0].name === "Aged stone wall", "the sample can be renamed");
    ok((await post(mm, `/api/samples/${stone.id}`, { name: "  " }, "PATCH")).status === 400, "…but not to nothing");
    const img0 = d.samples[0].images[0];
    d = await json(await post(mm, `/api/sample-images/${img0.id}`, { caption: "Option warmer" }, "PATCH"));
    ok(d.samples[0].images.find(i => i.id === img0.id).caption === "Option warmer", "an image's caption can be changed after uploading");
    d = await json(await post(mm, `/api/sample-images/${img0.id}`, { caption: "" }, "PATCH"));
    ok(d.samples[0].images.find(i => i.id === img0.id).caption === null, "…or cleared");
    await post(mm, `/api/sample-images/${img0.id}`, { caption: "Option warm" }, "PATCH");
    await post(mm, `/api/samples/${stone.id}`, { name: "Aged stone" }, "PATCH");
    ok((await post(mm, `/api/samples/${stone.id}`, { action: "send" }, "PATCH")).status === 409, "it can't be sent until the build has a designer with an email");
    const contact = await db.jobContact.create({ data: { jobId: job.id, role: "designer", name: "Dee Signer", email: "dee.designer@example.test" } });
    made.emails.push("dee.designer@example.test");
    d = await json(await mm(J));
    const link = d.designers[0].link;
    ok(d.designers[0].name === "Dee Signer" && /^\/designer-link\/[\w-]{20,}$/.test(link) && !d.designers[0].hasLogin, "the designer gets a private link");
    r = await post(mm, `/api/samples/${stone.id}`, { action: "send" }, "PATCH");
    d = await json(r);
    ok(r.status === 200 && d.samples[0].status === "with_designer" && d.samples[0].rounds.length === 1, "round 1 sent to the designer");
    ok((await upload(`/api/samples/${stone.id}/images`, 1)).status === 409, "no more images while it's with the designer");
    const sentImg = d.samples[0].images[0];
    ok((await post(mm, `/api/sample-images/${sentImg.id}`, undefined, "DELETE")).status === 409, "images sent to the designer stay");
    // A second sample, still being made
    d = await json(await post(mm, J, { name: "Moss", partId: part.id }));
    const moss = d.samples.find(s => s.name === "Moss");
    d = await json(await upload(`/api/samples/${moss.id}/images`, 1, { tags: "moss" }));
    const draftImg = d.samples.find(s => s.id === moss.id).images[0];

    // ── The designer, by private link (no login) ─────────────────────────────
    const token = link.split("/").pop(), L = `/api/designer-link/${token}`;
    r = await anon(L);
    let v = await json(r);
    const raw = JSON.stringify(v);
    ok(r.status === 200 && v.designer === "Dee Signer" && v.samples.length === 1 && v.samples[0].waiting, "the link shows the round waiting for them, without a login");
    ok(!raw.includes("SECRET") && !raw.includes("stone,aged") && !raw.includes('"tags"'), "never the recipe, method or tags");
    const portalImg = v.samples[0].rounds[0].images[0];
    ok((await anon(portalImg.url)).status === 200 && (await anon(`/api/sample-images/${portalImg.id}`)).status === 401 && (await anon(`/api/sample-images/${portalImg.id}?t=not-a-real-token-xxxxxxxx`)).status === 403, "images open with their link, not without");
    ok((await anon(`/api/sample-images/${draftImg.id}?t=${token}`)).status === 403, "…and only rounds that were sent to them");
    ok((await anon("/api/designer-link/not-a-real-token-xxxxxxxx")).status === 404, "a made-up link doesn't work");
    ok((await post(anon, `${L}/samples/${stone.id}`, { outcome: "approve" })).status === 400, "approving needs a chosen image");
    ok((await post(anon, `${L}/samples/${stone.id}`, { outcome: "next" })).status === 400, "the next round needs notes");
    r = await post(anon, `${L}/samples/${stone.id}`, { outcome: "next", chosenImageId: portalImg.id, feedback: "Warmer, more lichen" });
    v = await json(r);
    ok(r.status === 200 && v.samples[0].status === "feedback" && v.samples[0].round === 2 && !v.samples[0].waiting, "they ask for round 2 with notes");
    ok((await db.notification.count({ where: { userId: member.id, title: { contains: "Aged stone" } } })) >= 1, "whoever made the sample is told");
    d = await json(await mm(J));
    ok(d.samples.find(s => s.id === stone.id).rounds[0].feedback === "Warmer, more lichen", "staff see the notes");

    // Rounds 2 and 3, then more rounds as a variation
    for (const round of [2, 3]) {
      await upload(`/api/samples/${stone.id}/images`, 1);
      await post(mm, `/api/samples/${stone.id}`, { action: "send" }, "PATCH");
      if (round === 2) await post(anon, `${L}/samples/${stone.id}`, { outcome: "next", feedback: "Closer: a touch greener" });
    }
    ok((await post(anon, `${L}/samples/${stone.id}`, { outcome: "next", feedback: "x" })).status === 400, "after round 3 of 3 there's no next round");
    v = await json(await post(anon, `${L}/samples/${stone.id}`, { outcome: "more", feedback: "Nearly there, one more go" }));
    ok(v.samples[0].status === "more_asked", "at the last round they ask for more");
    ok((await upload(`/api/samples/${stone.id}/images`, 1)).status === 409, "staff allow more rounds before uploading again");
    r = await post(mm, `/api/samples/${stone.id}`, { action: "more", extra: 1, variation: { price: 150 } }, "PATCH");
    d = await json(r);
    const st = d.samples.find(s => s.id === stone.id);
    const variation = await db.jobVariation.findUnique({ where: { id: d.variationId }, include: { lines: true } });
    ok(st.maxRounds === 4 && st.round === 4 && st.status === "feedback", "one more round allowed: round 4 of 4");
    ok(variation?.status === "draft" && /Extra sampling: Aged stone/.test(variation.title) && variation.lines[0].unitPrice === 150, "…with a draft variation on the build for £150");

    // Approval
    d = await json(await upload(`/api/samples/${stone.id}/images`, 1));
    await post(mm, `/api/samples/${stone.id}`, { action: "send" }, "PATCH");
    v = await json(await anon(L));
    const pick = v.samples.find(s => s.id === stone.id).rounds.find(r => r.round === 4).images[0];
    const oldImg = v.samples.find(s => s.id === stone.id).rounds[0].images[0];
    ok((await post(anon, `${L}/samples/${stone.id}`, { outcome: "approve", chosenImageId: oldImg.id })).status === 400, "they approve an image from the round in front of them");
    v = await json(await post(anon, `${L}/samples/${stone.id}`, { outcome: "approve", chosenImageId: pick.id }));
    const appr = v.samples.find(s => s.id === stone.id);
    ok(appr.status === "approved" && appr.approvedImageId === pick.id && appr.approvedBy === "Dee Signer", "Dee approves round 4's image: it's the Castle wall's approved sample");
    ok((await post(anon, `${L}/samples/${stone.id}`, { outcome: "next", feedback: "x" })).status === 409, "an approved sample can't be answered again");

    // The stage completes once every sample is approved
    await db.jobStage.createMany({ data: [{ jobId: job.id, stage: "quote", status: "done" }, { jobId: job.id, stage: "confirmation", status: "done" }, { jobId: job.id, stage: "sampling", status: "open" }] });
    let stg = await json(await mm(`/api/jobs/${job.id}/stages`));
    ok(/1 sample isn't approved/.test(stg.stages.find(s => s.stage === "sampling").completeWhy ?? ""), "Scenic Sampling waits for the Moss sample");
    // Heads of department see what's been sent to the designer (2 Dec 2026)
    const HS = `/api/build-samples/${job.id}`;
    ok((await f(HS)).status === 403, "a staff login not on the build can't see its samples");
    const fProf = await db.staffProfile.create({ data: { entityId: made.entity.id, name: "Free Lance", email: free.email.toLowerCase() } });
    const fBook = await db.buildStaff.create({ data: { jobId: job.id, profileId: fProf.id, department: "carpentry", status: "booked" } });
    ok((await f(HS)).status === 403, "…nor one on it who isn't a head of department or on the scenic team");
    await db.buildStaff.update({ where: { id: fBook.id }, data: { head: true } });
    const hs = await json(await f(HS));
    const hStone = hs.samples?.find(x => x.id === stone.id);
    ok(hs.canEdit === false && hStone && hStone.status === "approved" && hStone.rounds.length >= 1 && hStone.recipe?.startsWith("SECRET"), "the head of carpentry sees the sent samples, the designer's answers and the recipe");
    ok(!hs.samples.some(x => x.id === moss.id) && !hs.samples.flatMap(x => x.rounds.flatMap(r => r.images)).some(i => i.id === draftImg.id), "…but not samples or images that haven't been sent");
    ok((await f(hStone.rounds[0].images[0].url)).status === 200, "…and can open their images");
    ok((await mm(HS)).status === 200, "PSG staff can see the list too");
    made.freeHome = (await db.user.findUnique({ where: { id: free.id }, select: { homeEntityId: true } })).homeEntityId;
    await db.user.update({ where: { id: free.id }, data: { homeEntityId: made.entity.id } });
    const mwHtml = (await (await f(`/spaces/${made.entity.slug}/my-work`, { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");
    ok(mwHtml.includes(">Samples</button>"), "My work shows a Samples button for the build they head");

    // The scenic team on the build make and send samples themselves (1 Dec)
    await db.buildStaff.create({ data: { jobId: job.id, profileId: fProf.id, department: "scenic", status: "booked" } });
    let sc = await json(await f(HS));
    ok(sc.canEdit && sc.staff === false && sc.samples.some(x => x.id === moss.id) && sc.samples.find(x => x.id === stone.id)?.recipe?.startsWith("SECRET"), "someone on the scenic team gets the full samples, unsent ones and recipes too");
    ok(sc.designers.every(d => d.link === null) && !sc.designers.some(d => d.email && d.email.includes("@")), "…but not the designer's private link or email");
    let rr = await f(HS, { method: "POST", body: JSON.stringify({ name: "Scenic team sample", partId: part.id, recipe: "Umber wash", method: "Dry brush" }) });
    sc = await json(rr);
    const teamS = sc.samples.find(x => x.name === "Scenic team sample");
    ok(rr.status === 201 && teamS?.recipe === "Umber wash", "they add a sample with its recipe and method");
    sc = await json(await f(`/api/samples/${teamS.id}`, { method: "PATCH", body: JSON.stringify({ recipe: "Umber wash, 2 coats" }) }));
    ok(sc.samples.find(x => x.id === teamS.id).recipe === "Umber wash, 2 coats", "…and change the recipe");
    const fd = new FormData(); fd.append("images", new Blob([PNG], { type: "image/png" }), "t.png"); fd.append("caption", "Warm");
    rr = await fetch(BASE + `/api/samples/${teamS.id}/images`, { method: "POST", body: fd, headers: { cookie: f.cookie } });
    ok(rr.status === 201, "…and upload its images");
    ok((await f(`/api/samples/${teamS.id}`, { method: "PATCH", body: JSON.stringify({ action: "more", extra: 1 }) })).status === 403 && (await f(`/api/samples/${teamS.id}`, { method: "DELETE" })).status === 403, "extra rounds and deleting stay with PSG staff");
    ok((await post(mm, `/api/samples/${teamS.id}`, undefined, "DELETE")).status === 200, "(PSG staff can delete it)");
    await post(mm, `/api/samples/${moss.id}`, undefined, "DELETE");
    r = await post(mm, `/api/jobs/${job.id}/stages`, { stage: "sampling", action: "complete" });
    ok(r.status === 200, "with every sample approved, it can be marked complete");

    // ── The designer, by login ───────────────────────────────────────────────
    made.clientId = (await db.user.findUnique({ where: { id: client.id }, select: { clientId: true } })).clientId;
    await db.user.update({ where: { id: client.id }, data: { clientId: null } });
    const c2 = await db.jobContact.create({ data: { jobId: job.id, role: "assistant_designer", name: "Cleo Client", email: client.email.toLowerCase() } });
    const mine = await json(await c("/api/designer"));
    ok(mine.builds.some(b => b.id === job.id), "a Hub login with the designer's email sees the build in their designer portal");
    const home = await c("/", { headers: { accept: "text/html" } });
    ok(home.status === 307 && /\/designer/.test(home.headers.get("location") ?? ""), "…and lands there from Home");
    v = await json(await c(`/api/designer/jobs/${job.id}`));
    ok(v.designer === "Cleo Client" && v.samples.some(s => s.status === "approved"), "their portal shows the build");
    ok((await c(`/api/sample-images/${pick.id}`)).status === 200, "they see sent images with their login");
    ok((await f(`/api/designer/jobs/${job.id}`)).status === 404, "someone who isn't a designer on it can't");

    // Staff manage access
    r = await post(mm, `/api/job-contacts/${contact.id}/portal`, { action: "new_link" });
    const fresh = (await json(r)).link;
    ok(fresh !== link && (await anon(L)).status === 404 && (await anon(`/api/designer-link/${fresh.split("/").pop()}`)).status === 200, "a new link stops the old one working");
    r = await post(mm, `/api/job-contacts/${contact.id}/portal`, { action: "invite" });
    const inv = await db.userInvite.findFirst({ where: { email: "dee.designer@example.test", usedAt: null } });
    ok(r.status === 200 && inv?.role === "client" && !inv.clientId && (await json(r)).link === `/invite/${inv.token}`, "a designer can be given a login (a client login with no company)");
    ok((await post(mm, `/api/job-contacts/${c2.id}/portal`, { action: "invite" })).status === 409, "…unless they already have one");

    // ── The library ──────────────────────────────────────────────────────────
    const lib = await json(await mm(`/api/spaces/${made.entity.slug}/samples?tag=stone`));
    ok(lib.images.length === 2 && lib.images.every(i => i.sample.recipe?.startsWith("SECRET")) && lib.tags.some(t => t.tag === "aged"), "the samples library finds images by tag, with the recipe for staff");
    ok((await json(await mm(`/api/spaces/${made.entity.slug}/samples?q=lichen`))).images.length === 0 && (await json(await mm(`/api/spaces/${made.entity.slug}/samples?q=umber`))).images.length === 5, "…and by search (recipe words too)");
    ok((await f(`/api/spaces/${made.entity.slug}/samples`)).status === 403, "staff only");

    // Pages
    const page = (await (await anon(`/designer-link/${fresh.split("/").pop()}`)).text()).replace(/<!-- -->/g, "");
    ok(page.includes("Designer portal") && page.includes("Sampling test castle") && page.includes("Approved samples") && !page.includes("SECRET"), "the private-link portal page opens without a login");
    const sp = (await (await mm(`/spaces/${made.entity.slug}/jobs/${job.id}/stage/sampling`, { headers: { accept: "text/html" } })).text());
    ok(sp.includes('aria-label="Scenic samples"'), "the Scenic Sampling stage page has the samples panel");
    ok((await (await mm(`/spaces/${made.entity.slug}/samples`, { headers: { accept: "text/html" } })).text()).includes("Aged stone"), "the Samples library page lists them");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    if (made.freeHome !== undefined) await db.user.update({ where: { id: free.id }, data: { homeEntityId: made.freeHome } }).catch(() => {});
    if (made.clientId !== undefined) await db.user.update({ where: { id: client.id }, data: { clientId: made.clientId } }).catch(() => {});
    if (made.entity) { await db.job.deleteMany({ where: { entityId: made.entity.id } }); await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {}); }
    for (const email of made.emails) await db.userInvite.deleteMany({ where: { email } });
    await db.notification.deleteMany({ where: { title: { contains: "Aged stone" } } }).catch(() => {});
  }
});

const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
