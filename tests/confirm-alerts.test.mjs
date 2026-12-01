import { run } from "./lib.mjs";

// "Build confirmed" emails (2 Dec 2026): each workshop's list of people told when one of its builds
// is confirmed (its Confirmation stage complete, or moved past it), once per build. Email isn't
// set up in tests, so this checks the Hub notification that goes with it.
export default () => run("confirm-alerts", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const json = r => r.json();
  const made = { entity: null };
  const title = "Confirm alert test palace";
  try {
    made.entity = await db.entity.create({ data: { name: "Confirm alert test workshop", slug: "confirm-alert-test", hasSpace: true } });
    const m = await login(member.email), a = await login(admin.email), f = await login(free.email);
    const post = (who, url, body, method = "POST") => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    const A = `/api/spaces/${made.entity.slug}/confirm-alerts`;

    // The list
    let d = await json(await m(A));
    ok(d.people.length === 0 && !d.canChange && d.options.length === 0, "PSG staff see the (empty) list; only admins change it");
    ok((await post(m, A, { userIds: [member.id] }, "PUT")).status === 403, "a member can't change it");
    ok([401, 403].includes((await f(A)).status), "staff logins don't see it");
    ok((await post(a, A, { userIds: [free.id] }, "PUT")).status === 400, "only PSG staff can be on it");
    d = await json(await post(a, A, { userIds: [admin.id, member.id] }, "PUT"));
    ok(d.people.map(p => p.id).join() === `${admin.id},${member.id}` && d.canChange, "an admin puts two people on the list");

    // A build is confirmed by completing its Confirmation stage
    const job = await db.job.create({ data: { number: "J-2099-911", title, jobType: "workshop", entityId: made.entity.id, stage: "confirmation" } });
    await db.jobStage.createMany({ data: [{ jobId: job.id, stage: "quote", status: "done" }, { jobId: job.id, stage: "confirmation", status: "open" }] });
    const told = () => db.notification.count({ where: { title: `Build confirmed: ${title}` } });
    await post(m, `/api/jobs/${job.id}/stages`, { stage: "confirmation", action: "notes", notes: "Waiting on PO" });
    ok((await told()) === 0, "nothing goes out before it's confirmed");
    const r = await post(m, `/api/jobs/${job.id}/stages`, { stage: "confirmation", action: "complete" });
    ok(r.status === 200 && (await told()) === 2, "marking Confirmation complete tells both people");
    const n = await db.notification.findFirst({ where: { userId: admin.id, title: `Build confirmed: ${title}` } });
    ok(n?.link === `/spaces/${made.entity.slug}/jobs/${job.id}` && /J-2099-911/.test(n.body ?? "") && /Confirmed by/.test(n.body ?? ""), "with the build's number, who confirmed it and a link");
    ok((await db.job.findUnique({ where: { id: job.id } })).confirmAlerted, "the build is marked as told");
    await post(m, `/api/jobs/${job.id}/stages`, { stage: "confirmation", action: "reopen" });
    await post(m, `/api/jobs/${job.id}/stages`, { stage: "confirmation", action: "complete" });
    ok((await told()) === 2, "reopening and confirming again doesn't send it twice");

    // Moving a build past Confirmation the old way counts too
    const job2 = await db.job.create({ data: { number: "J-2099-912", title: `${title} two`, jobType: "workshop", entityId: made.entity.id, stage: "quote" } });
    await post(m, `/api/jobs/${job2.id}/build`, { stage: "technical_design" }, "PATCH");
    ok((await db.notification.count({ where: { title: `Build confirmed: ${title} two` } })) === 2, "moving a build past Confirmation sends it too");

    // Nobody on the list: nothing sent, still only once
    await post(a, A, { userIds: [] }, "PUT");
    const job3 = await db.job.create({ data: { number: "J-2099-913", title: `${title} three`, jobType: "workshop", entityId: made.entity.id, stage: "quote" } });
    await post(m, `/api/jobs/${job3.id}/build`, { stage: "technical_design" }, "PATCH");
    ok((await db.notification.count({ where: { title: `Build confirmed: ${title} three` } })) === 0 && (await db.job.findUnique({ where: { id: job3.id } })).confirmAlerted, "with nobody on the list, nothing goes out");

    const page = await (await m(`/spaces/${made.entity.slug}/jobs`, { headers: { accept: "text/html" } })).text();
    ok(page.includes("Build jobs"), "the Build jobs page still loads");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    if (made.entity) { await db.job.deleteMany({ where: { entityId: made.entity.id } }); await db.entity.delete({ where: { id: made.entity.id } }).catch(() => {}); }
    await db.notification.deleteMany({ where: { title: { startsWith: `Build confirmed: ${title}` } } }).catch(() => {});
  }
});
