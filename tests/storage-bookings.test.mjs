import { run, BASE } from "./lib.mjs";
import {
  money, staffCost, tierDiscount, mustClearBy, minTermEnds, depositCoversTo, endAfterNotice, overlaps, spaceBookingState, actionsFor,
  parseBooking, parseRates, BookingInputError, DEFAULT_RATES, cardRate, quoteData, quoteLines, quoteMoney,
} from "../lib/storageBookingCore.ts";

// Storage, stage 2 (9 Dec 2026): bookings and quotes. Uses its own ZB- spaces, a ZB client and its
// bookings, all removed at the end. No email goes out (email isn't set up for tests).
export default () => run("storage-bookings", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, client, member, admin] = users;
  const json = r => r.json().catch(() => ({}));
  const throws = fn => { try { fn(); return false; } catch (e) { return e instanceof BookingInputError; } };
  const D = s => new Date(`${s}T00:00:00Z`);
  const iso = d => new Date(d).toISOString().slice(0, 10);

  // ── The money and the dates ─────────────────────────────────────────────
  const m = money({ rates: [90, 50], discountPct: 10, minWeeks: 12, depositWeeks: 8, staffRate: 27.5, minCallHours: 4, unloadStaff: 2, unloadHours: 3, loadOutStaff: 0, loadOutHours: 0 });
  ok(m.weeklyGross === 140 && m.discount === 14 && m.weekly === 126, "weekly fee: the spaces' rates less the long-term discount");
  ok(m.minTerm === 1512 && m.deposit === 1008, "minimum term and deposit are weeks × the weekly fee");
  ok(m.unloading === 220 && staffCost(2, 6, 27.5, 4) === 330 && staffCost(0, 4, 27.5, 4) === 0, "staff: people × hours (4-hour minimum call) × rate");
  ok(cardRate("container20", DEFAULT_RATES) === 50 && cardRate("container40", DEFAULT_RATES) === 90 && cardRate("bay", DEFAULT_RATES) === null, "rate card: £50 a 20ft, £90 a 40ft, inside spaces by hand");
  ok(DEFAULT_RATES.staffRate === 27.5 && DEFAULT_RATES.minCallHours === 4 && DEFAULT_RATES.noticeWeeks === 2, "loading staff £27.50 an hour, 4-hour call, 2 weeks' notice");
  ok(tierDiscount(30, [{ minWeeks: 12, pct: 5 }, { minWeeks: 26, pct: 10 }]) === 10 && tierDiscount(8, [{ minWeeks: 12, pct: 5 }]) === 0 && tierDiscount(52, []) === 0, "long-term discount: the highest tier reached, none without tiers");
  ok(iso(mustClearBy(D("2027-01-11"))) === "2027-01-08", "the deposit must clear by the working day before (Mon start → Fri)");
  ok(iso(minTermEnds(D("2027-01-11"), 12)) === "2027-04-04" && iso(depositCoversTo(D("2027-01-11"), 12)) === "2027-04-04" && depositCoversTo(D("2027-01-11"), 0) === null, "12 weeks from Mon 11 Jan runs to Sun 4 Apr");
  ok(iso(endAfterNotice(D("2027-01-20"), D("2027-01-11"), 12, 2)) === "2027-04-04", "notice inside the minimum term: still ends with the term");
  ok(iso(endAfterNotice(D("2027-05-03"), D("2027-01-11"), 12, 2)) === "2027-05-16", "notice after the term: ends after 2 weeks");
  const bk = (status, start, end = null) => ({ id: 1, status, startDate: D(start), endDate: end ? D(end) : null });
  ok(overlaps(bk("live", "2027-01-01"), bk("pencil", "2030-01-01")) && !overlaps(bk("live", "2027-01-01", "2027-02-01"), bk("pencil", "2027-02-02")), "a rolling booking overlaps anything later; an ended one doesn't");
  const today = D("2027-03-01");
  ok(spaceBookingState([bk("live", "2027-01-01")], today) === "Full" && spaceBookingState([bk("confirmed", "2027-04-01")], today) === "Reserved", "map: live is Full, confirmed is Reserved");
  ok(spaceBookingState([bk("quote", "2027-04-01")], today) === "Pencilled" && spaceBookingState([bk("live", "2027-01-01", "2027-02-01")], today) === null, "map: quotes are Pencilled; past bookings don't show");
  ok(actionsFor("pencil").includes("confirm") && actionsFor("live").includes("notice") && !actionsFor("live").includes("cancel") && actionsFor("ended").length === 0, "each status has its own next steps");
  ok(throws(() => parseBooking({}, true)) && throws(() => parseBooking({ startDate: "2027-01-11", spaces: [] }, true)), "a booking needs a date and a space");
  ok(throws(() => parseBooking({ startDate: "2027-01-11", spaces: [{ spaceId: 1, weeklyRate: 50 }] }, true)), "a booking needs a client or a contact");
  ok(throws(() => parseBooking({ spaces: [{ spaceId: 1, weeklyRate: 50 }, { spaceId: 1, weeklyRate: 50 }] }, false)) && throws(() => parseBooking({ discountPct: 95 }, false)) && throws(() => parseBooking({ contactEmail: "nope" }, false)), "no space twice, discount up to 90%, real emails");
  ok(throws(() => parseRates({ ...DEFAULT_RATES, tiers: [{ minWeeks: 12, pct: 5 }, { minWeeks: 12, pct: 8 }] })) && parseRates({ ...DEFAULT_RATES, tiers: [{ minWeeks: 26, pct: 10 }, { minWeeks: 12, pct: 5 }] }).tiers[0].minWeeks === 12, "discount tiers: one per number of weeks, kept in order");
  const q = quoteData({ number: "ST-1", status: "quote", client: { name: "Co" }, contactName: null, forWhat: null, startDate: D("2027-01-11"), minWeeks: 12, discountPct: 0, depositWeeks: 12, noticeWeeks: 2, staffRate: 27.5, unloadStaff: 2, unloadHours: 4, loadOutStaff: 0, loadOutHours: 0, acceptedAt: null, acceptedBy: null, quoteSentAt: null, notes: "secret", spaces: [{ weeklyRate: 90, space: { code: "C05", kind: "container40", stackedOnId: 3 } }] }, DEFAULT_RATES);
  const lines = Object.fromEntries(quoteLines(q, quoteMoney(q)));
  ok(lines.Deposit === "12 weeks × £90 = £1,080 + VAT" && /Fri 8 Jan 2027/.test(lines["Must clear by"]) && lines["Unloading in"] === "£220 + VAT", "the quote: £1,080 deposit, clears by Fri 8 Jan, unloading £220 (as the mock-up)");
  ok(!("notes" in q) && q.spaces[0].top && q.canAccept, "the client's quote has no internal notes, shows a top box, and can be accepted");

  // ── The API ─────────────────────────────────────────────────────────────
  const A = await login(admin.email), M = await login(member.email), F = await login(freelancer.email);
  const memberPerms = (await db.user.findUnique({ where: { id: member.id } })).permissions;
  const oldRates = await db.setting.findUnique({ where: { key: "storage.rates" } });
  const made = { spaces: [], bookings: [], invoices: [], client: null };
  const post = (as, url, body) => as(url, { method: "POST", body: JSON.stringify(body) });
  try {
    made.client = await db.client.create({ data: { name: "ZB Storage Client", type: "other", billingEmail: "zb-billing@example.test" } });
    await db.user.update({ where: { id: client.id }, data: { clientId: made.client.id } });
    for (const [code, kind, extra] of [["ZB-1", "container40", {}], ["ZB-2", "container20", {}], ["ZB-3", "container20", { planned: true }], ["ZB-4", "bay", {}]]) {
      made.spaces.push((await db.storageSpace.create({ data: { code, kind, x: 10, y: 10, ...extra } })).id);
    }
    const [s40, s20, sPlan, sBay] = made.spaces;

    ok((await F("/api/storage/bookings")).status === 403 && (await M("/api/storage/bookings")).status === 403, "freelancers and staff without Storage can't see bookings");
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "storage"], allProductions: false }) } });
    const M2 = await login(member.email);
    const opts = await json(await M2("/api/storage/bookings?options=1"));
    ok(opts.options?.rates?.container40 === 90 && opts.options.clients.some(c => c.id === made.client.id), "staff with Storage get the clients, won deals and rate card for the form");

    ok((await M2("/api/storage/rates", { method: "PUT", body: JSON.stringify(DEFAULT_RATES) })).status === 403, "only admins change the rates");
    let r = await A("/api/storage/rates", { method: "PUT", body: JSON.stringify({ ...DEFAULT_RATES, tiers: [{ minWeeks: 26, pct: 10 }] }) });
    ok(r.status === 200 && (await json(await M2("/api/storage/rates"))).rates.tiers[0].pct === 10, "an admin sets the discount tiers");

    const base = { clientId: made.client.id, startDate: "2099-01-11", minWeeks: 12, depositWeeks: 12, unloadStaff: 2, unloadHours: 4 };
    r = await post(M2, "/api/storage/bookings", { ...base, spaces: [{ spaceId: sPlan, weeklyRate: 50 }] });
    ok(r.status === 400, "a planned plot can't be booked");
    r = await post(M2, "/api/storage/bookings", { ...base, spaces: [{ spaceId: s40, weeklyRate: 90 }] });
    let j = await json(r);
    if (j.booking) made.bookings.push(j.booking.id);
    const b1 = j.booking;
    ok(r.status === 201 && b1.status === "pencil" && /^ST-\d{2}-\d{3}$/.test(b1.number) && b1.noticeWeeks === 2, "staff with Storage pencil a booking with an ST- number");

    // A second pencil on the same space only warns
    r = await post(M2, "/api/storage/bookings", { ...base, contactName: "Other show", clientId: null, startDate: "2099-02-01", spaces: [{ spaceId: s40, weeklyRate: 90 }, { spaceId: sBay, weeklyRate: 40 }] });
    j = await json(r);
    if (j.booking) made.bookings.push(j.booking.id);
    const b2 = j.booking;
    ok(r.status === 201 && j.warnings.some(w => w.includes(b1.number)), "a second pencil on a booked space is warned about, not blocked");

    let map = await json(await A("/api/storage/spaces"));
    ok(map.spaces.find(s => s.id === s40).booking?.state === "Pencilled", "the map shows a pencilled space");

    // Send the quote: no email here, but the link works
    r = await post(M2, `/api/storage/bookings/${b1.id}/action`, { action: "send" });
    j = await json(r);
    ok(r.status === 200 && j.booking.status === "quote" && j.emailed === null && /^\/storage-quote\/[A-Za-z0-9_-]{20,}$/.test(j.link), "sending the quote makes its link (no email sent in tests)");
    const token = j.link.split("/").pop();
    const anon = (url, init = {}) => fetch(`${BASE}${url}`, { ...init, headers: { "Content-Type": "application/json" } });
    j = await json(await anon(`/api/storage-quote/${token}`));
    ok(j.quote?.number === b1.number && j.quote.canAccept && !("notes" in j.quote) && !("opportunityId" in j.quote), "the quote link works without a login and shows nothing internal");
    ok((await anon("/api/storage-quote/not-a-real-token-at-all-xx")).status === 404, "a made-up link shows nothing");
    ok((await anon(`/api/storage-quote/${token}`, { method: "POST", body: JSON.stringify({ name: "Pat", agree: false }) })).status === 400, "accepting needs the terms ticked");
    r = await anon(`/api/storage-quote/${token}`, { method: "POST", body: JSON.stringify({ name: "Pat Example", agree: true }) });
    j = await json(r);
    ok(r.status === 200 && j.quote.acceptedAt && /Pat Example/.test(j.quote.acceptedBy) && !j.quote.canAccept, "the client accepts by the link");
    ok((await anon(`/api/storage-quote/${token}`, { method: "POST", body: JSON.stringify({ name: "Pat", agree: true }) })).status === 409, "only the first acceptance counts");
    ok((await db.notification.count({ where: { title: { contains: `accepted storage quote ${b1.number}` } } })) > 0, "the storage team hears it was accepted");

    // Changing an accepted quote un-accepts it
    r = await M2(`/api/storage/bookings/${b1.id}`, { method: "PATCH", body: JSON.stringify({ minWeeks: 26 }) });
    j = await json(r);
    ok(r.status === 200 && j.unaccepted && !j.booking.acceptedAt && j.booking.minWeeks === 26, "changing the charges un-accepts the quote (send it again)");

    // The client in their login
    const C = await login(client.email);
    j = await json(await C("/api/my-storage"));
    ok(j.bookings?.length === 1 && j.bookings[0].quote.number === b1.number, "the client sees their quote in their login (not other people's)");
    r = await C(`/api/my-storage/${b1.id}/accept`, { method: "POST", body: JSON.stringify({ agree: true }) });
    ok(r.status === 200 && (await json(r)).bookings[0].quote.acceptedAt, "the client accepts in their login");
    ok((await C(`/api/my-storage/${b2.id}/accept`, { method: "POST", body: JSON.stringify({ agree: true }) })).status === 404, "a client can't accept someone else's quote");

    // Confirm, then a second firm booking is blocked
    r = await post(M2, `/api/storage/bookings/${b1.id}/action`, { action: "confirm" });
    ok(r.status === 200 && (await json(r)).booking.status === "confirmed", "confirming holds the space");
    ok((await M2(`/api/storage/bookings/${b1.id}`, { method: "PATCH", body: JSON.stringify({ minWeeks: 30 }) })).status === 400, "charges are fixed once confirmed");
    // 14 Dec 2026: a confirmed booking's details still change (what the form sends when it's locked)
    const det = await M2(`/api/storage/bookings/${b1.id}`, { method: "PATCH", body: JSON.stringify({ productionId: null, contactName: "ZZ New contact", contactEmail: "new@example.test", forWhat: "Set and merch", notes: "Moved to the back" }) });
    const after = await db.storageBooking.findUnique({ where: { id: b1.id } });
    ok(det.ok && after.contactName === "ZZ New contact" && after.forWhat === "Set and merch" && after.notes === "Moved to the back", "a confirmed booking's contact, what's going in and notes can be changed");
    ok((await post(M2, `/api/storage/bookings/${b2.id}/action`, { action: "confirm" })).status === 409, "another booking can't be confirmed on a held space");
    map = await json(await A("/api/storage/spaces"));
    ok(map.spaces.find(s => s.id === s40).booking?.state === "Reserved", "the map shows the space reserved");
    ok((await A(`/api/storage/spaces/${s40}`, { method: "DELETE" })).status === 409, "a booked space can't be removed from the map");

    // Live (start moved to today so it shows Full), extend, notice, end
    await db.storageBooking.update({ where: { id: b1.id }, data: { startDate: D(iso(new Date())) } });
    ok((await post(M2, `/api/storage/bookings/${b1.id}/action`, { action: "live" })).status === 409, "items can't go in before the deposit clears (stage 3)");
    const depInv = (await db.storageBooking.findUnique({ where: { id: b1.id }, select: { depositInvoiceId: true } })).depositInvoiceId;
    if (depInv) made.invoices.push(depInv);
    await post(A, `/api/storage/bookings/${b1.id}/action`, { action: "depositCleared", date: iso(new Date()) });
    r = await post(M2, `/api/storage/bookings/${b1.id}/action`, { action: "live" });
    ok(r.status === 200 && (await json(r)).booking.status === "live", "items in: the booking goes live");
    map = await json(await A("/api/storage/spaces"));
    ok(map.spaces.find(s => s.id === s40).booking?.state === "Full", "the map shows the space full");
    r = await post(M2, `/api/storage/bookings/${b1.id}/action`, { action: "extend", weeks: 4 });
    ok((await json(r)).booking.minWeeks === 30, "extending adds weeks to the minimum term");
    r = await post(M2, `/api/storage/bookings/${b1.id}/action`, { action: "notice", date: iso(new Date()) });
    j = await json(r);
    ok(j.booking.status === "ending" && iso(j.booking.endDate) === iso(minTermEnds(D(iso(new Date())), 30)), "notice inside the minimum term ends it with the term");
    ok((await post(M2, `/api/storage/bookings/${b1.id}/action`, { action: "confirm" })).status === 409, "a step that doesn't fit the status is refused");
    r = await post(M2, `/api/storage/bookings/${b1.id}/action`, { action: "withdrawNotice" });
    ok((await json(r)).booking.status === "live", "notice can be withdrawn");
    r = await post(M2, `/api/storage/bookings/${b1.id}/action`, { action: "end", date: iso(new Date()) });
    ok((await json(r)).booking.status === "ended", "a booking can be ended");
    r = await post(M2, `/api/storage/bookings/${b2.id}/action`, { action: "cancel" });
    ok((await json(r)).booking.status === "cancelled", "a pencil can be cancelled");
    ok((await anon(`/api/storage-quote/${token}`)).status === 200, "the ended booking's link still shows (as a record)");
  } finally {
    await db.storageBooking.deleteMany({ where: { id: { in: made.bookings } } });
    await db.companyInvoice.deleteMany({ where: { id: { in: made.invoices } } });
    await db.notification.deleteMany({ where: { title: { startsWith: "Storage deposit to invoice: ST-" }, body: { startsWith: "ZB Storage Client" } } }).catch(() => {});
    await db.storageSpace.deleteMany({ where: { id: { in: made.spaces } } });
    await db.notification.deleteMany({ where: { title: { contains: "accepted storage quote ST-" }, body: { contains: "Pat Example" } } }).catch(() => {});
    await db.notification.deleteMany({ where: { title: { startsWith: "ZB Storage Client accepted" } } }).catch(() => {});
    await db.user.update({ where: { id: client.id }, data: { clientId: null } }).catch(() => {});
    if (made.client) await db.client.delete({ where: { id: made.client.id } }).catch(() => {});
    if (oldRates) await db.setting.update({ where: { key: "storage.rates" }, data: { value: oldRates.value } });
    else await db.setting.deleteMany({ where: { key: "storage.rates" } });
    await db.user.update({ where: { id: member.id }, data: { permissions: memberPerms } });
  }
});
