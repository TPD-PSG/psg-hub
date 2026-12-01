import { run, BASE } from "./lib.mjs";
import { profileFields, bookingFields, departmentFor, staffingSummary, staffingCompleteBlock, DEPARTMENTS } from "../lib/staffing.ts";

// TWS stage rework step 2: staff profiles (photo, contact, disciplines, experience, available dates,
// day/week/month rates seen only by workshop managers and admins; a basic login for anyone with an
// email) and the Staffing stage (a head and staff per department, contacted/pencil/booked, quoted vs
// assigned days; the stage completes once everyone is booked).
export default () => run("staffing", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, client, member, admin] = users;
  const json = r => r.json();
  const made = { entity: null, other: null, emails: [], freeHome: undefined };
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    ok(DEPARTMENTS.map(d => `${d.head}/${d.staff}`).join() === "Head of Carpentry/Carpenters,Head of Fabrication/Fabricators,Head of Scenic/Scenic artists,Head of Prop Making/Prop makers,Loadmaster/Crew", "the director's heads and staff for each department");
    ok("error" in profileFields({}, true, true) && "error" in profileFields({ name: "A", email: "nope" }, true, true), "a profile needs a name and a proper email");
    ok("error" in profileFields({ name: "A", primaryDiscipline: "plumbing" }, true, true) && "error" in profileFields({ name: "A", experience: "god" }, true, true), "disciplines and experience come from the lists");
    const noRates = profileFields({ name: "A", dayRate: 200 }, true, false);
    ok(!("dayRate" in noRates.data), "rates are ignored from someone who can't see them");
    ok(profileFields({ name: " Sam  Saw ", email: "SAM@Example.TEST", dayRate: "180.5", weekRate: "" }, true, true).data.email === "sam@example.test", "emails are kept in lower case");
    ok("error" in profileFields({ name: "A", availability: [{ from: "2099-02-02", to: "2099-02-01" }] }, true, true), "an available period can't end before it starts");
    ok("error" in bookingFields({ profileId: 1, department: "plumbing" }, true) && "error" in bookingFields({ status: "maybe" }, false), "bookings need a department and a known status");
    ok(departmentFor("Carpentry") === "carpentry" && departmentFor("CNC") === "carpentry" && departmentFor("Scenic") === "scenic" && departmentFor("Prop making") === "props" && departmentFor("Pre-production") === null, "workshop disciplines count towards departments");
    const sum = staffingSummary({ carpentry: 3, scenic: 2 }, [{ department: "carpentry", days: 2 }, { department: "scenic", days: 3.5 }]);
    ok(sum[0].remaining === 1 && sum[0].over === 0 && sum.find(s => s.department === "scenic").over === 1.5, "quoted vs assigned: days left, or how far over");
    ok(staffingCompleteBlock([]) && /1 person/.test(staffingCompleteBlock([{ status: "booked" }, { status: "pencil" }])) && staffingCompleteBlock([{ status: "booked" }]) === null, "Staffing completes only once everyone is booked");

    // ── Profiles ─────────────────────────────────────────────────────────────
    made.entity = await db.entity.create({ data: { name: "Staffing test workshop", slug: "staffing-test", hasSpace: true } });
    made.other = await db.entity.create({ data: { name: "Staffing other workshop", slug: "staffing-other", hasSpace: true } });
    const a = await login(admin.email), m = await login(member.email), f = await login(free.email), c = await login(client.email);
    const S = `/api/spaces/${made.entity.slug}/staff`;
    const post = (who, url, body, method = "POST") => who(url, { method, body: JSON.stringify(body) });
    ok((await f(S)).status === 403 && (await c(S)).status === 403, "freelancers and clients can't see staff profiles");
    let r = await post(m, S, { name: "Mel Member-Added", email: "mel.staff@example.test", phone: "07700 900111", primaryDiscipline: "carpentry", tertiaryDiscipline: "crew", experience: "senior", dayRate: 999,
      availability: [{ from: "2099-03-01", to: "2099-03-31", note: "Not weekends" }] });
    made.emails.push("mel.staff@example.test");
    let d = await json(r);
    const mel = d.profile;
    ok(r.status === 201 && mel.name === "Mel Member-Added" && mel.availability.length === 1 && mel.availability[0].note === "Not weekends", "a member adds a staff profile with disciplines and available dates");
    ok(!("dayRate" in mel) && (await db.staffProfile.findUnique({ where: { id: mel.id } })).dayRate === null, "a member can't set or see rates");
    const inv = await db.userInvite.findFirst({ where: { email: "mel.staff@example.test", usedAt: null } });
    ok(d.invite?.link === `/invite/${inv?.token}` && inv.role === "freelancer" && inv.homeEntityId === made.entity.id && mel.login === "invited", "having an email gives them a basic login: a freelancer invite for this workshop, with the link to pass on");
    ok((await post(m, S, { name: "Mel again", email: "MEL.STAFF@example.test" })).status === 409, "one profile per email in a workshop");
    r = await post(a, S, { name: "Ada Admin-Added", primaryDiscipline: "scenic", dayRate: 220, weekRate: 1000, monthRate: 3800 });
    const ada = (await json(r)).profile;
    ok(ada.dayRate === 220 && ada.monthRate === 3800 && ada.login === "no_email", "an admin sets day, week and month rates; no email, no login");
    ok((await post(a, `/api/staff-profiles/${ada.id}/invite`, {})).status === 409, "…and can't be given one until they have an email");
    // Adding their email later invites them, as adding them with one does (2 Dec 2026)
    made.emails.push("ada.later@example.test");
    d = await json(await post(a, `/api/staff-profiles/${ada.id}`, { email: "Ada.Later@example.test" }, "PATCH"));
    const adaInv = await db.userInvite.findFirst({ where: { email: "ada.later@example.test", usedAt: null } });
    ok(d.login === "invited" && d.invite?.link === `/invite/${adaInv?.token}` && adaInv.role === "freelancer" && adaInv.homeEntityId === made.entity.id, "adding an email later sends them a login invite, with the link to pass on");
    d = await json(await post(a, `/api/staff-profiles/${ada.id}`, { phone: "07700 900222" }, "PATCH"));
    ok(!d.invite && (await db.userInvite.count({ where: { email: "ada.later@example.test" } })) === 1, "…once: other changes don't invite them again");
    const list = await json(await m(S));
    ok(list.profiles.length === 2 && !list.canSeeRates && list.profiles.every(p => !("dayRate" in p)), "members see the list without rates");
    ok((await json(await a(S))).profiles.find(p => p.id === ada.id).dayRate === 220, "admins see rates");
    r = await post(m, S, { name: "Already Here", email: member.email });
    const here = (await json(r)).profile;
    ok(here.login === "login" && !(await db.userInvite.count({ where: { email: member.email.toLowerCase(), usedAt: null, expiresAt: { gt: new Date() } } })), "someone who already has a Hub login isn't invited again");
    r = await post(m, `/api/staff-profiles/${mel.id}`, { experience: "head", availability: [{ from: "2099-04-01", to: "2099-04-10" }], dayRate: 1 }, "PATCH");
    d = await json(r);
    ok(r.status === 200 && d.experience === "head" && d.availability.length === 1 && (await db.staffProfile.findUnique({ where: { id: mel.id } })).dayRate === null, "a profile can be edited (rates still only by managers)");
    ok((await post(f, `/api/staff-profiles/${mel.id}`, { name: "x" }, "PATCH")).status === 403, "…not by a freelancer");

    // Photo
    const png = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
    const fd = new FormData(); fd.append("photo", new Blob([png], { type: "image/png" }), "mel.png");
    const upload = (who, url, body) => fetch(`${BASE}${url}`, { method: "POST", body, headers: { cookie: who.cookie } });
    r = await upload(m, `/api/staff-profiles/${mel.id}/photo`, fd);
    d = await json(r);
    ok(r.status === 200 && d.photoUrl?.startsWith(`/api/staff-profiles/${mel.id}/photo`), "a photo can be added");
    ok((await m(d.photoUrl)).status === 200 && (await f(d.photoUrl)).status === 403, "staff see it; others don't");
    const bad = new FormData(); bad.append("photo", new Blob(["hi"], { type: "text/plain" }), "x.txt");
    ok((await upload(m, `/api/staff-profiles/${mel.id}/photo`, bad)).status === 400, "only JPEG, PNG or WebP photos");

    // ── Staffing a build ─────────────────────────────────────────────────────
    const job = await db.job.create({ data: { number: "J-2099-661", title: "Staffing test arch", jobType: "workshop", entityId: made.entity.id, stage: "confirmation" } });
    const carp = await db.workshopDiscipline.create({ data: { entityId: made.entity.id, name: "Carpentry" } });
    const scen = await db.workshopDiscipline.create({ data: { entityId: made.entity.id, name: "Scenic" } });
    const part = await db.buildPart.create({ data: { jobId: job.id, label: "Arch", days: 3, stages: { create: [{ disciplineId: carp.id, hours: 24, days: 3 }, { disciplineId: scen.id, hours: 16, days: 2 }] } } });
    const B = `/api/jobs/${job.id}/staffing`;
    d = await json(await m(B));
    ok(d.summary.find(s => s.department === "carpentry").quoted === 3 && d.summary.find(s => s.department === "scenic").quoted === 2 && d.bookings.length === 0 && d.completeBlock, "the readout starts from the quote's labour days per department");
    ok((await f(B)).status === 403, "freelancers can't staff builds");
    r = await post(m, B, { profileId: mel.id, department: "carpentry", head: true, days: 2, pieces: [part.id] });
    d = await json(r);
    ok(r.status === 201 && d.bookings[0].head && d.bookings[0].status === "contacted" && d.bookings[0].pieces[0] === part.id, "Mel goes on as Head of Carpentry (contacted), on the Arch");
    ok((await post(m, B, { profileId: mel.id, department: "carpentry" })).status === 409, "…once per department");
    const otherP = await db.staffProfile.create({ data: { entityId: made.other.id, name: "Elsewhere" } });
    ok((await post(m, B, { profileId: otherP.id, department: "carpentry" })).status === 400, "only this workshop's staff");
    d = await json(await post(m, B, { profileId: ada.id, department: "carpentry", head: true, days: 2 }));
    ok(d.bookings.filter(b => b.department === "carpentry" && b.head).length === 1 && d.bookings.find(b => b.profile.id === ada.id).head, "one head per department: a new head takes over");
    d = await json(await post(m, B, { profileId: ada.id, department: "scenic", days: 3.5 }));
    const carpRow = d.summary.find(s => s.department === "carpentry"), scenRow = d.summary.find(s => s.department === "scenic");
    ok(carpRow.assigned === 4 && carpRow.over === 1 && scenRow.assigned === 3.5 && scenRow.over === 1.5, "assigned days add up per department, showing how far over the quote");
    const melB = d.bookings.find(b => b.profile.id === mel.id);
    ok((await post(m, `/api/build-staff/${melB.id}`, { status: "maybe" }, "PATCH")).status === 400, "contacted, pencil or booked only");
    d = await json(await post(m, `/api/build-staff/${melB.id}`, { status: "pencil", days: 1 }, "PATCH"));
    ok(d.bookings.find(b => b.id === melB.id).status === "pencil" && d.summary.find(s => s.department === "carpentry").remaining === 0, "Mel pencilled for 1 day");

    // The stage completes once everyone is booked
    await db.jobStage.createMany({ data: [{ jobId: job.id, stage: "quote", status: "done" }, { jobId: job.id, stage: "confirmation", status: "done" }, { jobId: job.id, stage: "staffing", status: "open" }] });
    const st = await json(await m(`/api/jobs/${job.id}/stages`));
    ok(/3 people aren't booked/.test(st.stages.find(s => s.stage === "staffing").completeWhy ?? ""), "the Staffing stage says how many aren't booked yet");
    ok((await post(m, `/api/jobs/${job.id}/stages`, { stage: "staffing", action: "complete" })).status === 409, "…and can't be marked complete");
    for (const b of d.bookings) await post(m, `/api/build-staff/${b.id}`, { status: "booked" }, "PATCH");
    d = await json(await m(B));
    ok(d.completeBlock === null, "everyone booked");
    r = await post(m, `/api/jobs/${job.id}/stages`, { stage: "staffing", action: "complete" });
    ok(r.status === 200 && (await json(r)).stages.find(s => s.stage === "staffing").status === "done", "now Staffing can be marked complete");

    // Their own view: a staff member with a login sees the builds they're on in My work
    made.freeHome = (await db.user.findUnique({ where: { id: free.id }, select: { homeEntityId: true } })).homeEntityId;
    await db.user.update({ where: { id: free.id }, data: { homeEntityId: made.entity.id } });
    const freeP = await db.staffProfile.create({ data: { entityId: made.entity.id, name: "Free Lance", email: free.email.toLowerCase() } });
    await post(m, B, { profileId: freeP.id, department: "crew", status: "pencil", days: 1 });
    const mw = await json(await f(`/api/spaces/${made.entity.slug}/my-work`));
    ok(mw.bookings?.some(b => b.job.id === job.id && b.department === "crew" && b.status === "pencil"), "a staff member sees the builds they're on (and how far the booking has got) in My work");
    ok((await f(`/api/staff-profiles/${freeP.id}/photo`)).status === 404, "(no photo yet: nothing to show)");

    // Removing people
    d = await json(await post(m, `/api/build-staff/${d.bookings.find(b => b.profile.id === ada.id && b.department === "scenic").id}`, undefined, "DELETE"));
    ok(!d.bookings.some(b => b.profile.id === ada.id && b.department === "scenic"), "someone can be taken off a department");
    r = await post(m, `/api/staff-profiles/${mel.id}`, undefined, "DELETE");
    ok((await json(r)).archived && (await db.staffProfile.findUnique({ where: { id: mel.id } })).archived, "removing someone who's been on a build keeps them, as not in use");
    ok((await post(m, B, { profileId: mel.id, department: "props" })).status === 400, "…and they can't be put on builds");
    r = await post(m, `/api/staff-profiles/${here.id}`, undefined, "DELETE");
    ok((await json(r)).deleted && !(await db.staffProfile.findUnique({ where: { id: here.id } })), "someone never on a build is deleted");

    // Pages
    const page = (await (await m(`/spaces/${made.entity.slug}/staff`, { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");
    ok(page.includes("Ada Admin-Added") && page.includes("Invited") && page.includes("1 not in use") && !page.includes("£220"), "the Staff page lists people (no rates for members)");
    const apage = (await (await a(`/spaces/${made.entity.slug}/staff`, { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");
    ok(apage.includes("£220"), "…and shows rates to admins");
    const sp = (await (await m(`/spaces/${made.entity.slug}/jobs/${job.id}/stage/staffing`, { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");
    ok(sp.includes('aria-label="Staffing"') && sp.includes("Stage 4 · Staffing"), "the Staffing stage page has the staffing panel");
  } catch (e) {
    ok(false, `threw: ${e instanceof Error ? e.stack : e}`);
  } finally {
    if (made.freeHome !== undefined) await db.user.update({ where: { id: free.id }, data: { homeEntityId: made.freeHome } }).catch(() => {});
    for (const e of [made.entity, made.other]) if (e) { await db.job.deleteMany({ where: { entityId: e.id } }); await db.entity.delete({ where: { id: e.id } }).catch(() => {}); }
    for (const email of made.emails) await db.userInvite.deleteMany({ where: { email } });
  }
});
