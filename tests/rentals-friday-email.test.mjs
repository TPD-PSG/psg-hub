import { run } from "./lib.mjs";

// Rentals website, stage 5 (11 Dec 2026): the Friday offers email. Drafted, approved by a named
// approver, sent on Friday 11:30 to clients who hired in the last year and website sign-ups (less
// unsubscribes), with opens, clicks and quotes counted. No email is sent: mail isn't set up locally, so
// each send is logged as failed, which is checked here.
export default () => run("rentals-friday-email", async ({ db, users, login, anon, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  let entity = null;
  const OUT = ["fe-a@example.test", "fe-b@example.test", "fe-c@example.test", "fe-d@example.test"];
  try {
    // ── The rules ────────────────────────────────────────────────────────────
    const C = await import("../lib/rentalEmailCore.ts");
    ok(C.ukTime("2027-01-08", "11:30").toISOString() === "2027-01-08T11:30:00.000Z" && C.ukTime("2027-06-11", "11:30").toISOString() === "2027-06-11T10:30:00.000Z", "11:30 UK time in winter and in summer time");
    ok(C.fridaySendAt(new Date("2027-01-07T09:00:00Z")).toISOString() === "2027-01-08T11:30:00.000Z", "drafted on Thursday: goes Friday 11:30");
    ok(C.fridaySendAt(new Date("2027-01-08T10:00:00Z")).toISOString() === "2027-01-08T11:30:00.000Z" && C.fridaySendAt(new Date("2027-01-08T12:00:00Z")).toISOString() === "2027-01-15T11:30:00.000Z", "on a Friday: today if before 11:30, else next week");
    const m = C.mergeRecipients([{ email: "A@Example.test", name: "Al" }, { email: "a@example.test", clientId: 4 }, { email: "bad" }, { email: "gone@example.test" }, { email: null }], new Set(["gone@example.test"]));
    ok(m.length === 1 && m[0].to === "a@example.test" && m[0].name === "Al" && m[0].clientId === 4, "recipients: one each (any case), bad and unsubscribed addresses left out");
    ok(C.safeSiteLink("https://production-solutions.group/rentals/item/x", "https://production-solutions.group") && !C.safeSiteLink("https://evil.example/x", "https://production-solutions.group") && !C.safeSiteLink("javascript:alert(1)", "https://production-solutions.group"), "the click counter only ever goes on to the PSG website");
    ok(C.markedLink(new URL("https://production-solutions.group/rentals?x=1"), "tok123") === "https://production-solutions.group/rentals?x=1&src=friday&ft=tok123", "the website link carries the email's mark");
    ok("error" in C.emailInput({ subject: " " }) && "error" in C.emailInput({ intro: "hi" }) && C.emailInput({ subject: "  Up  to 40% " }).subject === "Up to 40%", "subject and opening lines checked");
    ok(C.isDue({ status: "approved", sendAt: "2027-01-08T11:30:00Z" }, new Date("2027-01-08T11:31:00Z")) && !C.isDue({ status: "approved", sendAt: "2027-01-08T11:30:00Z" }, new Date("2027-01-08T11:29:00Z")) && !C.isDue({ status: "draft", sendAt: "2020-01-01" }), "only approved, and only once its time comes");
    const html = C.fridayEmailHtml({ subject: "S", intro: "Hi", name: "Jo Bloggs", c: { offers: [{ slug: "k", name: "Kit <b>", photo: null, dayRate: 100, offerPct: 30 }], popular: [], newKit: [], offerFrom: "2027-01-08", offerTo: "2027-02-04", maxPct: 30 }, hiredBefore: [],
      link: u => `https://hub.test/c?u=${encodeURIComponent(u)}`, unsubscribeUrl: "https://hub.test/unsub", pixelUrl: "https://hub.test/o", reason: "R" });
    ok(html.includes("Hello Jo,") && html.includes("£70 a day") && html.includes("Kit &lt;b&gt;") && html.includes("https://hub.test/unsub") && html.includes("https://hub.test/o") && !/href="https:\/\/production/.test(html), "the email: their name, offer prices, every link through the counter, unsubscribe and open counter");

    // ── In the Hub ───────────────────────────────────────────────────────────
    const admin = await login("test-admin@example.test");
    const member = users.find(u => u.role === "member");
    entity = await db.entity.create({ data: { name: "Friday email test co", shortName: "FE", slug: "rentals-email-test", hasSpace: true, spaceKind: "rentals" } });
    const S = "/api/spaces/rentals-email-test/rentals/emails";
    const p = await db.rentalProduct.create({ data: { entityId: entity.id, name: "FE Spot", category: "Lighting", dayRate: 100, weekRate: 300, onWebsite: true, webSlug: "fe-test-spot" } });
    await db.rentalUnit.createMany({ data: [1, 2].map(n => ({ productId: p.id, barcode: `FETEST${p.id}-${n}`, status: "available" })) });
    const ago = d => new Date(Date.now() - d * 86400e3);
    const hire = (n, email, status, out, extra = {}) => db.rentalHire.create({ data: { entityId: entity.id, number: `FE-TEST-${p.id}-${n}`, title: "FE", status, clientEmail: email, clientName: "Fe Client", outDate: out, returnDate: new Date(out.getTime() + 2 * 86400e3), vatRate: 20, lines: { create: [{ productId: p.id, quantity: 1, dayRate: 100 }] }, ...extra } });
    await hire(1, OUT[0], "returned", ago(60));                                    // hired this year: gets it
    await hire(2, OUT[1], "quote", ago(5), { source: "website", offersOptIn: true }); // asked on the website: gets it
    await hire(3, OUT[2], "returned", ago(500));                                   // hired 2 years ago: doesn't
    await hire(4, OUT[3], "returned", ago(30));                                    // unsubscribed: doesn't
    await db.rentalEmailOptOut.create({ data: { email: OUT[3] } });

    let j = await (await admin(S)).json();
    ok(j.recipients === 2 && j.fromClients === 1, `(${j.recipients}/${j.fromClients}) recipients: the client who hired this year and the website sign-up, not old or unsubscribed`);
    let r = await admin(S, { method: "POST" });
    j = await r.json();
    const id = j.email?.id;
    ok(r.status === 201 && j.email.status === "draft" && j.email.subject.length > 5, "a draft for this Friday 11:30");
    r = await admin(S, { method: "POST" });
    ok(r.status === 200 && (await r.json()).email.id === id, "drafting again gives the same week's email");
    ok((await anon(`/api/rentals/emails/${id}`, { method: "PATCH", body: "{}" })).status !== 200, "only staff can change it");
    r = await admin(`/api/rentals/emails/${id}`, { method: "PATCH", body: JSON.stringify({ subject: "This week: test offers", intro: "Hello from the test." }) });
    ok(r.status === 200 && (await r.json()).email.subject === "This week: test offers", "subject and opening lines saved");
    const prev = await admin(`/api/rentals/emails/${id}/preview?as=${OUT[0]}`);
    const ph = await prev.text();
    ok(prev.status === 200 && ph.includes("Hello Fe,") && ph.includes("You've hired before") && ph.includes("FE Spot"), "the preview as a client: their name and the kit they hired before");
    r = await admin(`/api/rentals/emails/${id}/test`, { method: "POST", body: JSON.stringify({ to: "fe-test@example.test" }) });
    ok(r.status === 503, "a test isn't sent where email isn't set up (it says so)");

    // Named approvers
    r = await admin(`${S}/settings`, { method: "PUT", body: JSON.stringify({ approverIds: [member.id], autoDraft: true }) });
    ok(r.status === 200, `approvers saved ${r.status} ${r.status !== 200 ? await r.text() : ""}`);
    r = await admin(`/api/rentals/emails/${id}`, { method: "PATCH", body: JSON.stringify({ status: "approved" }) });
    ok(r.status === 403, "someone who isn't a named approver can't approve it (even an admin)");
    await admin(`${S}/settings`, { method: "PUT", body: JSON.stringify({ approverIds: [users.find(u => u.role === "admin").id], autoDraft: true }) });
    r = await admin(`/api/rentals/emails/${id}`, { method: "PATCH", body: JSON.stringify({ status: "approved" }) });
    j = await r.json();
    ok(r.status === 200 && j.email.status === "approved" && j.email.approvedBy, "a named approver approves it");
    r = await admin(`/api/rentals/emails/${id}`, { method: "PATCH", body: JSON.stringify({ subject: "Sneaky change" }) });
    ok(r.status === 409, "once approved it can't be changed without going back to draft");

    // Sending (mail isn't set up here, so each one fails and nothing leaves)
    await db.rentalEmail.update({ where: { id }, data: { sendAt: new Date(Date.now() + 3600e3) } });
    j = await (await admin(`${S}/run`, { method: "POST" })).json();
    ok(j.sent === 0 && j.failed === 0 && (await db.rentalEmail.findUnique({ where: { id } })).status === "approved", "not before its time");
    await db.rentalEmail.update({ where: { id }, data: { sendAt: new Date(Date.now() - 60e3) } });
    j = await (await admin(`${S}/run`, { method: "POST" })).json();
    const e = await db.rentalEmail.findUnique({ where: { id }, include: { sends: true } });
    ok(e.recipients === 2 && e.sends.length === 2 && e.sends.every(s => !s.sentAt && s.error) && e.status === "sent" && j.sent === 0, "at its time: the list is taken and each send tried (here none leave: no email set up)");
    ok(e.sends.map(s => s.to).sort().join() === [OUT[0], OUT[1]].join(), "…to the right two people");

    // Opens, clicks, unsubscribe
    const s0 = e.sends.find(s => s.to === OUT[0]), s1 = e.sends.find(s => s.to === OUT[1]);
    r = await anon(`/api/rentals-email/o/${s0.token}`);
    ok(r.status === 200 && r.headers.get("content-type") === "image/gif" && (await db.rentalEmailSend.findUnique({ where: { id: s0.id } })).openedAt, "the open counter");
    r = await anon(`/api/rentals-email/c/${s1.token}?u=${encodeURIComponent("https://production-solutions.group/rentals/item/fe-test-spot")}`);
    const loc = r.headers.get("location") ?? "";
    const c1 = await db.rentalEmailSend.findUnique({ where: { id: s1.id } });
    ok(r.status === 302 && loc.startsWith("https://production-solutions.group/rentals/item/fe-test-spot?") && loc.includes(`ft=${s1.token}`) && c1.clicks === 1 && c1.clickedAt && c1.openedAt, "a click: counted (and counts as opened), then on to the website with the mark");
    r = await anon(`/api/rentals-email/c/${s1.token}?u=${encodeURIComponent("https://evil.example/x")}`);
    ok((r.headers.get("location") ?? "").startsWith("https://production-solutions.group/rentals?"), "a link to anywhere else goes to the rentals page instead");
    r = await anon(`/rentals-unsubscribe/${s0.token}`);
    ok(r.status === 200 && (await r.text()).includes("Unsubscribe from the Friday offers?") && !(await db.rentalEmailOptOut.findUnique({ where: { email: OUT[0] } })), "opening the unsubscribe page alone doesn't unsubscribe (mail scanners)");
    r = await anon(`/api/rentals-email/u/${s0.token}`, { method: "POST" });
    ok(r.status === 200 && (await db.rentalEmailOptOut.findUnique({ where: { email: OUT[0] } })), "one click on the page unsubscribes");
    ok((await (await admin(S)).json()).recipients === 1, "…and they're off next week's list");

    // A quote from the email counts
    const ip = `10.8.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    const y = new Date().getUTCFullYear() + 1;
    r = await anon("/api/rentals-web/request?space=rentals-email-test", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip, origin: "https://production-solutions.group" },
      body: JSON.stringify({ from: `${y}-05-04`, to: `${y}-05-06`, items: [{ slug: "fe-test-spot", quantity: 2 }], name: "Fe Example", email: OUT[1], startedAt: String(Date.now() - 60_000), source: "friday_email", emailToken: s1.token }) });
    const q = await db.rentalHire.findFirst({ where: { entityId: entity.id, offerEmailId: id } });
    ok(r.status === 201 && q?.source === "friday_email", "a basket sent after clicking the email is marked as from it");
    j = await (await admin(`/api/rentals/emails/${id}`)).json();
    ok(j.email.results.opened === 2 && j.email.results.clicked === 1 && j.email.results.quotes.length === 1 && j.email.results.quoteValue > 0 && j.email.results.failed === 2, "results: opens, clicks, quotes from it with their value");
    // Ticking "send me the offers" again puts them back on
    r = await anon("/api/rentals-web/request?space=rentals-email-test", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": `${ip}9`, origin: "https://production-solutions.group" },
      body: JSON.stringify({ from: `${y}-06-04`, to: `${y}-06-06`, items: [{ slug: "fe-test-spot", quantity: 1 }], name: "Fe A", email: OUT[0], offersOptIn: true, startedAt: String(Date.now() - 60_000) }) });
    ok(r.status === 201 && !(await db.rentalEmailOptOut.findUnique({ where: { email: OUT[0] } })), "ticking the Friday offers box again on the website puts them back on");
    ok((await admin(`/api/rentals/emails/${id}`, { method: "DELETE" })).status === 409, "a sent email can't be deleted");
  } finally {
    await db.rentalEmailOptOut.deleteMany({ where: { email: { in: OUT } } });
    if (entity) {
      await db.rentalEmail.deleteMany({ where: { entityId: entity.id } });
      await db.rentalOfferSettings.deleteMany({ where: { entityId: entity.id } });
      await db.notification.deleteMany({ where: { title: { contains: "Website quote request from Fe" } } }).catch(() => null);
      await db.rentalHire.deleteMany({ where: { entityId: entity.id } });
      await db.rentalUnit.deleteMany({ where: { product: { entityId: entity.id } } });
      await db.rentalProduct.deleteMany({ where: { entityId: entity.id } });
      await db.entity.delete({ where: { id: entity.id } }).catch(e => results.push(`FAIL  cleanup: ${e.message}`));
    }
  }
});
