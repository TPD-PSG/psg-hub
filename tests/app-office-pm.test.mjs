import crypto from "crypto";
import { run, BASE } from "./lib.mjs";
import { contactQuery, dialable } from "../lib/staffOfficeCore.ts";

// PSG Hub phone app, stage 7 (9 Dec 2026): PMs and the office, from More. Contacts (one search, as your Hub
// areas allow, with numbers to ring), meetings with the join link and polls waiting for a vote, marketing
// waiting for my sign-off (approved through the Marketing route), and rentals hires to scan (scanned out and
// back in through the hire's own scan route). Ask the Hub and the invoice reader use paid AI, so they aren't
// called here; their routes are the website's own. Own test data (example.test), removed at the end.
export default () => run("app-office-pm", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`; // its own address for the phone sign-in limit (30 per 15 minutes): CI runs the whole suite from one
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");
  const days = n => new Date(Date.now() + n * 86_400_000);

  // ── Rules ───────────────────────────────────────────────────────────────
  ok(contactQuery("  ann   smith ") === "ann smith" && contactQuery("a") === "" && contactQuery(5) === "" && contactQuery("x".repeat(90)).length === 60, "a search needs two letters, spaces tidied, cut to 60");
  ok(dialable("07700 900123") === "07700900123" && dialable("+44 (0)20 7946 0000") === "+4402079460000" && dialable("ext 12") === null && dialable(null) === null, "numbers made ready to ring; too short isn't");

  const tag = crypto.randomBytes(4).toString("hex");
  const week = "2097-06-02";
  const emails = ["pat", "sam"].map(x => `app-office-${x}-${tag}@example.test`);
  const made = { users: [], crew: [], shows: [], venues: [], clients: [], suppliers: [], brands: [], polls: [], entities: [] };
  try {
    await db.marketingBatch.deleteMany({ where: { weekStart: week } });
    const user = (email, name, modules) => db.user.create({ data: { email, name, role: "member", passwordHash: "x", permissions: JSON.stringify({ modules, allProductions: false }) } });
    const pat = await user(emails[0], `ZZ Office Pat ${tag}`, ["productions", "crew", "marketing", "ask"]);
    const sam = await user(emails[1], `ZZ Office Sam ${tag}`, ["tasks"]);
    made.users.push(pat.id, sam.id);

    // People to find
    const show = await db.production.create({ data: { name: `ZZ Office Show ${tag}`, type: "musical", status: "in-production" } });
    const other = await db.production.create({ data: { name: `ZZ Office Other ${tag}`, type: "play", status: "planning" } });
    made.shows.push(show.id, other.id);
    await db.productionTeam.create({ data: { productionId: show.id, userId: pat.id } });
    await db.productionContact.create({ data: { productionId: show.id, name: `ZZ Office Producer ${tag}`, company: "ZZ Prods", role: "Producer", phone: "07700 900111", email: "producer@example.test" } });
    await db.productionContact.create({ data: { productionId: other.id, name: `ZZ Office Hidden ${tag}`, role: "Producer", phone: "07700 900112" } });
    const crew = await db.crew.create({ data: { name: `ZZ Office Crew ${tag}`, discipline: "LX", phone: "07700 900113", worksFor: "psg", workerType: "freelancer" } });
    made.crew.push(crew.id);
    const venue = await db.venue.create({ data: { name: `ZZ Office Theatre ${tag}`, type: "theatre", city: "Leeds", phone: "0113 496 0000", contacts: { create: [{ name: `ZZ Office Stage door ${tag}`, role: "Stage door", phone: "0113 496 0001" }] } } });
    made.venues.push(venue.id);
    const client = await db.client.create({ data: { name: `ZZ Office Client ${tag}`, type: "promoter", contacts: { create: [{ name: `ZZ Office Buyer ${tag}`, role: "Buyer", phone: "07700 900114" }] } } });
    made.clients.push(client.id);
    const sup = await db.supplier.create({ data: { name: `ZZ Office Timber ${tag}`, phone: "07700 900115" } });
    made.suppliers.push(sup.id);

    const phone = async (email, code) => {
      await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const p = await phone(emails[0], "468021"), s = await phone(emails[1], "468022");

    // ── Contacts ──────────────────────────────────────────────────────────
    const c = await json(await p(`/api/staff-app/contacts?q=${tag}`));
    const names = (c.results ?? []).map(r => r.name);
    const prod = c.results?.find(r => r.kind === "show");
    ok(prod?.name.includes("Producer") && prod.phone === "07700 900111" && prod.org === `ZZ Prods · ${show.name}` && !names.some(n => n.includes("Hidden")), "contacts: the producer on Pat's show, with number and show; not one on a show Pat isn't on");
    ok(names.includes(crew.name) && names.includes(venue.name) && names.some(n => n.includes("Stage door")) && names.some(n => n.includes("Buyer")), "contacts: crew, the venue and its stage door, and the client's buyer");
    ok(!names.includes(sup.name) && !c.kinds.includes("supplier"), "no suppliers for someone without the Suppliers area");
    const staff = c.results?.find(r => r.kind === "staff" && r.name === sam.name);
    ok(staff && staff.phone === null && staff.email === emails[1], "PSG staff by name, email only (no mobiles)");
    const cs = await json(await s(`/api/staff-app/contacts?q=${tag}`));
    ok(cs.kinds?.join() === "staff" && cs.results.every(r => r.kind === "staff"), "someone with no Productions, Crew or Venues area finds staff only");
    ok((await json(await p("/api/staff-app/contacts?q=z"))).results?.length === 0, "one letter finds nothing");

    // ── Meetings ──────────────────────────────────────────────────────────
    const poll = (title, status, startAt, extra = {}) => db.meetingPoll.create({ data: { code: crypto.randomBytes(6).toString("hex"), title, ownerId: sam.id, status, ...extra, slots: { create: [{ startAt }] }, invitees: { create: [{ userId: pat.id, name: pat.name }] } }, include: { slots: true } });
    const fixed = await poll(`ZZ Office Production meeting ${tag}`, "confirmed", days(1), { whereKind: "teams", videoLink: "https://teams.example.test/join/1", productionId: show.id, lengthMins: 45 });
    await db.meetingPoll.update({ where: { id: fixed.id }, data: { confirmedSlotId: fixed.slots[0].id } });
    const later = await poll(`ZZ Office Far off ${tag}`, "confirmed", days(100));
    await db.meetingPoll.update({ where: { id: later.id }, data: { confirmedSlotId: later.slots[0].id } });
    const open = await poll(`ZZ Office When can you do ${tag}`, "open", days(5));
    made.polls.push(fixed.id, later.id, open.id);
    const m = await json(await p("/api/staff-app/meetings"));
    const mine = m.meetings?.find(x => x.id === fixed.id);
    ok(mine?.videoLink === "https://teams.example.test/join/1" && mine.whereKind === "teams" && mine.show === show.name && mine.lengthMins === 45 && !m.meetings.some(x => x.id === later.id), "meetings: the fixed one tomorrow with its Teams link; not one 100 days off");
    ok(m.toVote?.some(x => x.id === open.id && x.owner === sam.name), "a poll waiting for Pat's vote");
    const ms = await json(await s("/api/staff-app/meetings"));
    ok(ms.meetings?.some(x => x.id === fixed.id) && !ms.toVote?.some(x => x.id === open.id), "the owner sees it too, and isn't asked to vote on their own poll");

    // ── Marketing sign-off ────────────────────────────────────────────────
    const ours = await db.marketingBrand.create({ data: { name: `ZZ Office Ours ${tag}`, channels: { create: [{ platform: "linkedin" }] }, approvers: { create: [{ userId: pat.id }] } } });
    const theirs = await db.marketingBrand.create({ data: { name: `ZZ Office Theirs ${tag}`, channels: { create: [{ platform: "linkedin" }] }, approvers: { create: [{ userId: sam.id }] } } });
    made.brands.push(ours.id, theirs.id);
    const batch = await db.marketingBatch.create({ data: { weekStart: week } });
    const post = await db.marketingPost.create({ data: { title: `ZZ Office Post ${tag}`, caption: "Words", status: "in_batch", channel: "linkedin", brandId: ours.id, batchId: batch.id, byBot: true, scheduledAt: days(3), productionId: show.id } });
    const back = await db.marketingPost.create({ data: { title: `ZZ Office Redo ${tag}`, caption: "Words", status: "in_batch", channel: "linkedin", brandId: ours.id, batchId: batch.id, byBot: true, scheduledAt: days(4) } });
    const notMine = await db.marketingPost.create({ data: { title: `ZZ Office Theirs post ${tag}`, status: "in_batch", channel: "linkedin", brandId: theirs.id, batchId: batch.id, byBot: true, scheduledAt: days(3) } });
    await db.marketingPressRelease.create({ data: { brandId: ours.id, headline: `ZZ Office Press ${tag}`, body: "Body" } });
    await db.marketingNewsletter.create({ data: { brandId: ours.id, subject: `ZZ Office News ${tag}`, body: "Body" } });
    const mk = await json(await p("/api/staff-app/marketing"));
    ok(mk.can && mk.posts?.some(x => x.id === post.id && x.batchId === batch.id && x.show === show.name) && !mk.posts.some(x => x.id === notMine.id), "marketing: Pat's brand's posts waiting, with the show; not a brand Sam approves");
    ok(mk.press?.some(x => x.headline.includes(tag)) && mk.newsletters?.some(x => x.subject.includes(tag)), "the draft press release and newsletter for Pat's brand");
    const ap = await p(`/api/marketing/batches/${batch.id}/approve`, { approve: [post.id] });
    ok(ap.status === 200 && (await db.marketingPost.findUnique({ where: { id: post.id } })).status === "scheduled", "Approve from the phone: the Marketing route schedules the post");
    ok((await p(`/api/marketing/batches/${batch.id}/approve`, { sendBack: [back.id] })).status === 400, "sending back needs a note");
    await p(`/api/marketing/batches/${batch.id}/approve`, { sendBack: [back.id], note: "Shorter please" });
    const after = await json(await p("/api/staff-app/marketing"));
    ok((await db.marketingPost.findUnique({ where: { id: back.id } })).status === "sent_back" && !after.posts.some(x => x.id === post.id || x.id === back.id), "sent back with a note; both gone from the list");
    ok((await p(`/api/marketing/batches/${batch.id}/approve`, { approve: [notMine.id] })).status === 403, "Pat can't approve another brand's post");
    const ss = await json(await s("/api/staff-app/marketing"));
    ok(ss.can === false && ss.posts.length === 0, "no Marketing area: nothing to sign off");

    // ── Rentals: hires to scan, scanned out and back in ───────────────────
    const space = await db.entity.create({ data: { name: `ZZ Office Rentals ${tag}`, slug: `zzo-${tag}`, hasSpace: true, spaceKind: "rentals" } });
    made.entities.push(space.id);
    const prodK = await db.rentalProduct.create({ data: { entityId: space.id, name: `ZZ Office Moving head ${tag}`, category: "Lighting" } });
    const code = `ZZO${tag}`.toUpperCase();
    await db.rentalUnit.create({ data: { productId: prodK.id, barcode: code } });
    const hire = await db.rentalHire.create({ data: { entityId: space.id, number: `H-ZZO-${tag}`, title: `ZZ Office Hire ${tag}`, status: "confirmed", outDate: days(1), returnDate: days(5), lines: { create: [{ productId: prodK.id, quantity: 1 }] } } });
    const r = await json(await p("/api/staff-app/rentals"));
    const sp = r.spaces?.find(x => x.slug === space.slug);
    ok(sp?.hires.some(h => h.id === hire.id && h.toScan === 1 && h.status === "confirmed"), "rentals: the space with the hire going out tomorrow, 1 to scan");
    const so = await p(`/api/rentals/hires/${hire.id}/scan`, { barcode: code.toLowerCase(), mode: "out" });
    const sov = await json(so);
    ok(so.status === 200 && sov.view?.progress?.toScan === 0 && sov.view.progress.outNow === 1, "scan out from the phone: nothing left to scan, 1 out");
    ok((await p(`/api/rentals/hires/${hire.id}/scan`, { barcode: code, mode: "out" })).status >= 400, "the same unit can't go out twice");
    const si = await p(`/api/rentals/hires/${hire.id}/scan`, { barcode: code, mode: "in" });
    ok(si.status === 200 && (await db.rentalHire.findUnique({ where: { id: hire.id } })).status === "returned", "check in: everything's back, so the hire is returned");
    ok((await s("/api/staff-app/rentals")).status === 200, "the rentals list opens for staff (scanning is still checked per space)");
  } finally {
    await db.rentalHireUnit.deleteMany({ where: { hire: { entityId: { in: made.entities } } } }).catch(() => {});
    await db.rentalHire.deleteMany({ where: { entityId: { in: made.entities } } }).catch(() => {});
    await db.rentalUnit.deleteMany({ where: { product: { entityId: { in: made.entities } } } }).catch(() => {});
    await db.rentalProduct.deleteMany({ where: { entityId: { in: made.entities } } }).catch(() => {});
    await db.entity.deleteMany({ where: { id: { in: made.entities } } }).catch(() => {});
    await db.marketingAudit.deleteMany({ where: { title: { contains: tag } } }).catch(() => {});
    await db.marketingPost.deleteMany({ where: { brandId: { in: made.brands } } }).catch(() => {});
    await db.marketingBatch.deleteMany({ where: { weekStart: week } }).catch(() => {});
    await db.marketingBrand.deleteMany({ where: { id: { in: made.brands } } }).catch(() => {});
    await db.meetingPoll.deleteMany({ where: { id: { in: made.polls } } }).catch(() => {});
    await db.production.deleteMany({ where: { id: { in: made.shows } } }).catch(() => {});
    await db.venue.deleteMany({ where: { id: { in: made.venues } } }).catch(() => {});
    await db.client.deleteMany({ where: { id: { in: made.clients } } }).catch(() => {});
    await db.supplier.deleteMany({ where: { id: { in: made.suppliers } } }).catch(() => {});
    await db.crew.deleteMany({ where: { id: { in: made.crew } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email: { in: emails } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
