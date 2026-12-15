import { run } from "./lib.mjs";
import { bookingLogoUrl } from "../lib/storageBookingLogo.ts";

// Storage (15 Dec 2026): a booking's logo. One of our productions → the show's logo; anyone else's
// show → the logo uploaded on the booking. Staff only. Uses its own ZZ booking and production, removed after.
const BASE = process.env.TEST_BASE ?? "http://localhost:3000";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

export default () => run("storage-booking-logo", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, client, member, admin] = users;
  const made = {};
  try {
    // The rules
    ok(bookingLogoUrl({ id: 4, production: { logoUrl: "/api/production-logos/9.png" }, logoAt: new Date() }) === "/api/production-logos/9.png", "a show's logo comes first");
    ok(bookingLogoUrl({ id: 4, production: null, logoAt: new Date(1000) }) === "/api/storage/bookings/4/logo?v=1000", "otherwise the booking's own logo");
    ok(bookingLogoUrl({ id: 4, production: null, logoAt: null }) === null, "no logo when neither");

    made.b = await db.storageBooking.create({ data: { number: "ZZ-LOGO-1", startDate: new Date("2027-01-04T00:00:00Z"), contactName: "ZZ Logo Client" } });
    const M = await login(member.email), A = await login(admin.email), C = await login(client.email), F = await login(freelancer.email);
    const up = (who, blob, name) => { const fd = new FormData(); fd.append("logo", blob, name); return fetch(`${BASE}/api/storage/bookings/${made.b.id}/logo`, { method: "POST", body: fd, headers: { cookie: who.cookie } }); };
    const url = `/api/storage/bookings/${made.b.id}/logo`;

    ok((await up(C, new Blob([PNG], { type: "image/png" }), "zz.png")).status === 403, "a client login can't upload a booking logo");
    ok((await up(F, new Blob([PNG], { type: "image/png" }), "zz.png")).status === 403, "a freelancer can't either");
    ok((await up(A, new Blob(["not a picture"], { type: "text/plain" }), "zz.txt")).status === 400, "only a picture is taken");
    const r = await up(A, new Blob([PNG], { type: "image/png" }), "zz-logo.png");
    const j = await r.json().catch(() => ({}));
    ok(r.status === 201 && j.logoName === "zz-logo.png", "staff with storage editing upload the client's logo");
    const g = await A(url);
    ok(g.status === 200 && g.headers.get("content-type") === "image/png" && Buffer.from(await g.arrayBuffer()).equals(PNG), "the logo comes back as uploaded");
    ok((await C(url)).status === 403 && (await M(url)).status === 403, "a client login, or staff without Storage, can't fetch it");
    const view = await (await A(`/api/storage/bookings/${made.b.id}`)).json();
    ok(!!view.booking?.logoAt && view.booking.logoName === "zz-logo.png", "the booking shows it has a logo");
    ok(bookingLogoUrl(view.booking)?.startsWith(url), "so the inventory PDF uses the uploaded logo");

    made.p = await db.production.create({ data: { name: "ZZ Logo Show", type: "play", status: "planning", logoUrl: "/api/production-logos/zz.png" } });
    await db.storageBooking.update({ where: { id: made.b.id }, data: { productionId: made.p.id } });
    const v2 = await (await A(`/api/storage/bookings/${made.b.id}`)).json();
    ok(bookingLogoUrl(v2.booking) === "/api/production-logos/zz.png", "linked to one of our shows, the show's logo is used");

    ok((await A(url, { method: "DELETE" })).status === 200 && (await A(url)).status === 404, "the uploaded logo can be taken off");
  } finally {
    if (made.b) await db.storageBooking.delete({ where: { id: made.b.id } }).catch(() => {});
    if (made.p) await db.production.delete({ where: { id: made.p.id } }).catch(() => {});
  }
});
