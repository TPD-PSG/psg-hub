import { run, BASE } from "./lib.mjs";

// Recruitment (19 Dec 2026): a job's private preview link. Every job (draft included) has one; the
// careers websites fetch the job from it whatever its state, with its state shown; a made-up or
// altered link gets nothing; and a preview never lets anyone apply to an unpublished job.
export default () => run("recruitment-preview", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member] = users;
  const made = [];
  try {
    const m = await login(member.email);
    const closing = new Date(Date.now() + 20 * 86400e3).toISOString().slice(0, 10);
    let r = await m("/api/recruitment/jobs", { method: "POST", body: JSON.stringify({ company: "PSG", title: "ZZ Preview draft", advert: "ZZ Run the shop.\n\n- Tidy\n- Safe", closingDate: closing, salary: "£30k" }) });
    const id = (await r.json()).id; made.push(id);
    r = await m("/api/recruitment/jobs", { method: "POST", body: JSON.stringify({ company: "TWS", title: "ZZ Preview TWS", advert: "ZZ", closingDate: closing }) });
    const twsId = (await r.json()).id; made.push(twsId);

    const job = await (await m(`/api/recruitment/jobs/${id}`)).json();
    const tws = await (await m(`/api/recruitment/jobs/${twsId}`)).json();
    ok(/^https:\/\/www\.production-solutions\.group\/careers\/preview\/\d+\.[A-Za-z0-9_-]{32}$/.test(job.previewUrl ?? ""), "a PSG draft has a preview link on the PSG careers page");
    ok(/^https:\/\/www\.workshop-stoke\.co\.uk\/careers\/preview\//.test(tws.previewUrl ?? ""), "a TWS job's preview opens on the TWS site");

    const token = job.previewUrl.split("/").pop();
    r = await fetch(`${BASE}/api/careers/preview/${token}`);
    const p = await r.json();
    ok(r.status === 200 && p.title === "ZZ Preview draft" && p.salary === "£30k" && p.advert.includes("- Tidy") && p.applyForm?.cv === "required", "the website gets the draft job, as its careers page will show it");
    ok(p.preview?.approval === "none" && p.preview?.visibility === "draft" && p.preview?.status === "open", "with its state, so the page can say it's a draft");
    ok(r.headers.get("cache-control") === "no-store" && r.headers.get("x-robots-tag") === "noindex", "previews aren't cached or indexed");

    const [num, sig] = token.split(".");
    ok((await fetch(`${BASE}/api/careers/preview/${twsId}.${sig}`)).status === 404, "another job's number with this signature gets nothing");
    ok((await fetch(`${BASE}/api/careers/preview/${num}`)).status === 404 && (await fetch(`${BASE}/api/careers/preview/${num}.${"A".repeat(32)}`)).status === 404, "a made-up link gets nothing");
    const feed = await (await fetch(`${BASE}/api/careers/jobs?site=psg`)).json();
    ok(!feed.jobs.some(j => j.title === "ZZ Preview draft"), "the draft still isn't on the careers pages");
    const fd = new FormData();
    fd.append("job", p.slug); fd.append("name", "ZZ"); fd.append("email", "zz@example.test");
    ok((await fetch(`${BASE}/api/careers/apply`, { method: "POST", body: fd, headers: { "x-forwarded-for": "10.9.9.9" } })).status !== 200, "and nobody can apply to it");
  } finally {
    if (made.length) await db.recJob.deleteMany({ where: { id: { in: made } } });
  }
});
