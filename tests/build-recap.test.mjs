import { run } from "./lib.mjs";
import { parseLesson, bannerPageFor, bannerPagesFrom } from "../lib/buildLessons.ts";

// End of build recap (roadmap idea from TWS, 2 Dec 2026): problems and fixes, what worked well and
// lessons on each build; the workshop's Lessons library; each person's lessons banner.
export default () => run("build-recap", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const json = r => r.json();
  const made = { entity: null, other: null, freeHome: undefined, prefs: new Map() };
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    ok("error" in parseLesson({ kind: "nope", text: "x" }) && "error" in parseLesson({ kind: "lesson", text: "  " }) && "error" in parseLesson({ kind: "lesson", text: "x".repeat(2001) }), "a kind and some text are needed, within the limit");
    const p = parseLesson({ kind: "problem", text: " Flats flexed ", fix: " Smaller stock " });
    ok(p.text === "Flats flexed" && p.fix === "Smaller stock" && parseLesson({ kind: "lesson", text: "x", fix: "y" }).fix === null, "problems keep their fix; other kinds don't have one");
    ok(bannerPageFor("/spaces/tws", "tws") === "home" && bannerPageFor("/spaces/tws/quotes/12", "tws") === "quotes" && bannerPageFor("/spaces/tws/staff", "tws") === null && bannerPageFor("/productions", "tws") === null, "which pages the banner can show on");
    ok(bannerPagesFrom({ lessonBanner: { tws: ["quotes", "bogus", "home"] } }, "tws").join() === "home,quotes" && bannerPagesFrom({}, "tws").length === 0, "saved banner pages are read safely");

    // ── A build ──────────────────────────────────────────────────────────────
    made.entity = await db.entity.create({ data: { name: "Recap test workshop", slug: "recap-test", hasSpace: true } });
    made.other = await db.entity.create({ data: { name: "Recap other workshop", slug: "recap-other", hasSpace: true } });
    const job = await db.job.create({ data: { number: "J-2099-951", title: "Recap test palace", jobType: "workshop", entityId: made.entity.id } });
    const otherJob = await db.job.create({ data: { number: "J-2099-952", title: "Recap other build", jobType: "workshop", entityId: made.other.id } });
    made.freeHome = (await db.user.findUnique({ where: { id: free.id }, select: { homeEntityId: true } })).homeEntityId;
    await db.user.update({ where: { id: free.id }, data: { homeEntityId: made.entity.id } });
    for (const u of [free, member]) made.prefs.set(u.id, (await db.user.findUnique({ where: { id: u.id }, select: { preferences: true } })).preferences);
    const prof = await db.staffProfile.create({ data: { entityId: made.entity.id, name: "Free Lance", email: free.email.toLowerCase() } });
    await db.buildStaff.create({ data: { jobId: job.id, profileId: prof.id, department: "carpentry", status: "booked" } });
    const m = await login(member.email), f = await login(free.email), c = await login(client.email), a = await login(admin.email);
    const post = (who, url, body, method = "POST") => who(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    const R = `/api/build-recap/${job.id}`;

    let r = await post(f, R, { kind: "problem", text: "Heavy pieces still flexed", fix: "Smaller stock in a stronger configuration" });
    ok(r.status === 201, "a freelancer on the build adds a problem with its fix");
    r = await post(m, R, { kind: "lesson", text: "CNC ply plus scenic time beats softwood planks for panelled flats" });
    ok(r.status === 201, "staff add a lesson");
    await post(m, R, { kind: "went_well", text: "Pre-cutting on the CNC saved two days" });
    ok((await post(m, R, { kind: "lesson", text: "" })).status === 400, "an empty one is refused");
    let d = await json(await f(R));
    ok(d.lessons.length === 3 && d.lessons[0].fix === "Smaller stock in a stronger configuration" && d.lessons[0].author === "test-freelancer", "everyone on the build sees the recap, with who wrote it");
    ok([401, 403].includes((await c(R)).status) && [401, 403].includes((await post(c, R, { kind: "lesson", text: "x" })).status), "clients can't see or add to it");
    ok((await f(`/api/build-recap/${otherJob.id}`)).status === 403, "a freelancer can't open another build's recap");

    const mine = d.lessons.find(l => l.kind === "problem"), staffs = d.lessons.find(l => l.kind === "lesson");
    ok(mine.canDelete && !staffs.canDelete, "you can remove your own, not other people's");
    ok((await f(`/api/build-lessons/${staffs.id}`, { method: "DELETE" })).status === 403, "…the server agrees");
    const extra = await json(await post(f, R, { kind: "went_well", text: "Throwaway" }));
    ok((await a(`/api/build-lessons/${extra.id}`, { method: "DELETE" })).ok && !(await db.buildLesson.findUnique({ where: { id: extra.id } })), "the PM (or an admin) can remove anything");

    // ── The Lessons library ──────────────────────────────────────────────────
    await db.buildLesson.create({ data: { jobId: otherJob.id, kind: "lesson", text: "Elsewhere only" } });
    let lib = await json(await m("/api/spaces/recap-test/lessons"));
    ok(Array.isArray(lib) && lib.length === 3 && lib.every(x => x.job.id === job.id), "the library lists this workshop's recaps only");
    lib = await json(await m("/api/spaces/recap-test/lessons?q=softwood"));
    ok(lib.length === 1 && lib[0].kind === "lesson", "search finds the text");
    lib = await json(await m("/api/spaces/recap-test/lessons?q=stronger"));
    ok(lib.length === 1 && lib[0].kind === "problem", "…and the fix");
    lib = await json(await m("/api/spaces/recap-test/lessons?kind=went_well"));
    ok(lib.length === 1, "it can show one kind");
    ok((await f("/api/spaces/recap-test/lessons")).status === 403, "freelancers don't get the library (it's for staff)");

    // ── The banner ───────────────────────────────────────────────────────────
    const B = "/api/spaces/recap-test/lesson-banner";
    d = await json(await m(B));
    ok(d.pages.length === 0 && d.lessons.length === 0, "the banner is off until you choose pages");
    d = await json(await post(m, B, { pages: ["quotes", "planner", "nonsense"] }, "PUT"));
    ok(d.pages.join() === "planner,quotes", "you pick the pages; unknown ones are dropped");
    d = await json(await m(B));
    ok(d.pages.join() === "planner,quotes" && d.lessons.length === 1 && d.lessons[0].text.startsWith("CNC ply") && d.lessons[0].job === "Recap test palace", "it shows this workshop's lessons (not problems or other workshops')");
    const prefs = JSON.parse((await db.user.findUnique({ where: { id: member.id }, select: { preferences: true } })).preferences);
    ok(prefs.lessonBanner["recap-test"].length === 2, "saved with your preferences");
    ok((await a(B)).ok && (await json(await a(B))).pages.length === 0, "it's per person");
    ok((await f(B)).status === 403, "freelancers don't get it (round 4: lessons are for staff)");
    d = await json(await post(m, B, { pages: [] }, "PUT"));
    ok(d.pages.length === 0 && !("recap-test" in JSON.parse((await db.user.findUnique({ where: { id: member.id }, select: { preferences: true } })).preferences).lessonBanner), "untick everything to turn it off");
    ok([401, 403].includes((await c(B)).status), "clients don't get it");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    if (made.freeHome !== undefined) await db.user.update({ where: { id: free.id }, data: { homeEntityId: made.freeHome } }).catch(() => {});
    for (const [id, prefs] of made.prefs) await db.user.update({ where: { id }, data: { preferences: prefs } }).catch(() => {});
    for (const e of [made.entity, made.other]) if (e) {
      await db.staffProfile.deleteMany({ where: { entityId: e.id } }).catch(() => {});
      await db.job.deleteMany({ where: { entityId: e.id } }).catch(() => {});
      await db.entity.delete({ where: { id: e.id } }).catch(() => {});
    }
  }
});
