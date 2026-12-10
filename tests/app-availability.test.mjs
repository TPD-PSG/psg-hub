import crypto from "crypto";
import { run, BASE } from "./lib.mjs";

// PSG Hub phone app, stage 7c (11 Dec 2026): what's free, and stored items, from the phone.
// Storage: /api/staff-app/storage says which spaces are free, pencilled, booked or out of use for some dates
// or rolling on, and only for staff with Storage. Kit: the rentals space's own availability route answers the
// phone (read only). Stored items: add one to a booking with a photo, find it, note its condition (marks need
// a note), remove the photo. Own test data (example.test, ZZ spaces), removed at the end.
export default () => run("app-availability", async ({ db, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const json = r => r.json().catch(() => ({}));
  const sha = s => crypto.createHash("sha256").update(s).digest("hex");
  const day = n => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return new Date(d.getTime() + n * 86_400_000); };
  const iso = n => day(n).toISOString().slice(0, 10);
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

  const tag = crypto.randomBytes(3).toString("hex").toUpperCase();
  const emails = ["sto", "none", "adm"].map(x => `app-avail-${x}-${tag.toLowerCase()}@example.test`);
  const made = { users: [], spaces: [], bookings: [], entity: null };
  try {
    const user = (email, name, modules, role = "member") => db.user.create({ data: { email, name, role, passwordHash: "x", permissions: JSON.stringify({ modules, allProductions: false }) } });
    const sto = await user(emails[0], `ZZ Avail Sto ${tag}`, ["storage"]), none = await user(emails[1], `ZZ Avail None ${tag}`, ["tasks"]), adm = await user(emails[2], `ZZ Avail Adm ${tag}`, [], "admin");
    made.users.push(sto.id, none.id, adm.id);
    // Its own made-up address for the sign-in limit (30 per 15 minutes per address): the whole suite runs from one
    const IP = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`; // in CI, and app-api alone uses half
    const phone = async (email, code) => {
      await db.appSignInCode.create({ data: { email, codeHash: sha(`${email}:${code}`), expiresAt: new Date(Date.now() + 600_000) } });
      const v = await json(await fetch(`${BASE}/api/app/v1/auth/verify`, { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": IP }, body: JSON.stringify({ email, code, app: "psg", deviceName: "Test phone", platform: "ios" }) }));
      return (path, body, method) => fetch(BASE + path, { method: method ?? (body ? "POST" : "GET"), redirect: "manual", headers: { Authorization: `Bearer ${v.token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    };
    const s = await phone(emails[0], "571311"), n = await phone(emails[1], "571312"), a = await phone(emails[2], "571313");

    // ── Storage spaces: free, booked, pencilled, out of use ───────────────
    const space = (code, kind, extra = {}) => db.storageSpace.create({ data: { code: `Z${tag}-${code}`, kind, ...extra } });
    const free = await space("F", "container20"), firm = await space("B", "container40"), pen = await space("P", "bay"), out = await space("O", "cage", { outOfUse: true, outOfUseReason: "Roof leak" });
    const plot = await space("X", "container20", { planned: true });
    made.spaces.push(free.id, firm.id, pen.id, out.id, plot.id);
    const booking = async (status, startDate, endDate, spaceId, depositWeeks = 12) => { const b = await db.storageBooking.create({ data: { number: `ZZ-${tag}-${made.bookings.length}`, status, startDate, endDate, depositWeeks, contactName: `ZZ Client ${tag}`, spaces: { create: { spaceId, weeklyRate: 50 } } } }); made.bookings.push(b.id); return b; };
    const bFirm = await booking("confirmed", day(10), day(40), firm.id, 0);
    const bPen = await booking("pencil", day(20), null, pen.id);
    const mine = d => Object.fromEntries((d.spaces ?? []).filter(x => x.code.startsWith(`Z${tag}-`)).map(x => [x.code.slice(-1), x]));

    let r = await s(`/api/staff-app/storage?from=${iso(0)}&to=${iso(5)}`);
    let g = mine(await json(r));
    ok(r.status === 200 && g.F?.state === "free" && g.B?.state === "free" && g.P?.state === "free" && g.O?.state === "out" && !g.X, "the next 5 days: all free but the cage out of use; the planned plot isn't listed");
    ok(g.O?.outOfUseReason === "Roof leak" && g.B?.kindLabel === "40ft container", "with the reason and what each space is");
    g = mine(await json(await s(`/api/staff-app/storage?from=${iso(15)}&to=${iso(25)}`)));
    ok(g.B?.state === "booked" && g.P?.state === "pencilled" && g.F?.state === "free", "days 15 to 25: the container is booked, the bay pencilled");
    ok(g.B?.bookings?.[0]?.number === bFirm.number && g.B.bookings[0].firm && g.B.bookings[0].who === `ZZ Client ${tag}` && g.B.bookings[0].endDate === iso(40), "…with the booking, who it's for and its dates");
    g = mine(await json(await s(`/api/staff-app/storage?from=${iso(45)}`)));
    ok(g.B?.state === "free" && g.P?.state === "pencilled" && g.P.bookings[0].endDate === null, "from day 45 rolling: the container is free again; the bay's rolling pencil still shows");
    ok((await s(`/api/staff-app/storage?from=${iso(5)}&to=${iso(1)}`)).status === 400, "an end before the start is refused");
    ok((await n(`/api/staff-app/storage`)).status === 403, "someone without Storage can't look");

    // ── Kit availability (the rentals space's own route) ──────────────────
    const rentals = await db.entity.create({ data: { name: `ZZ Rentals ${tag}`, slug: `zz-rentals-${tag.toLowerCase()}`, hasSpace: true, spaceKind: "rentals" } });
    made.entity = rentals.id;
    const prod = await db.rentalProduct.create({ data: { entityId: rentals.id, name: `ZZ Moving light ${tag}`, category: "Lighting" } });
    for (const k of [1, 2, 3]) await db.rentalUnit.create({ data: { productId: prod.id, barcode: `ZZ${tag}${k}` } });
    const hire = (status, out, back, quantity) => db.rentalHire.create({ data: { entityId: rentals.id, number: `ZZ-H-${tag}-${status}`, title: `ZZ hire ${tag}`, status, outDate: day(out), returnDate: day(back), lines: { create: { productId: prod.id, quantity } } } });
    const hFirm = await hire("confirmed", 3, 5, 2), hQuote = await hire("quote", 4, 6, 1);
    r = await a(`/api/spaces/${rentals.slug}/rentals/availability?from=${iso(0)}&to=${iso(13)}`);
    g = await json(r);
    const p = g.products?.find(x => x.id === prod.id);
    ok(r.status === 200 && g.from === iso(0) && g.to === iso(13) && p?.owned === 3 && p.byDay.length === 14, "the phone gets kit availability for 14 days, day by day");
    ok(p?.free === 1 && p.held === 2 && p.pencilled === 1, "…the lowest free on any day, with what's held and pencilled");
    const d4 = p?.byDay.find(x => x.day === iso(4)), d8 = p?.byDay.find(x => x.day === iso(8));
    ok(d4?.held === 2 && d4.pencilled === 1 && d4.free === 1 && d8?.free === 3, "day 4: 2 held, 1 pencilled; day 8: all 3 free");
    ok([hFirm.id, hQuote.id].every(id => g.hires.some(h => h.id === id && h.productIds.includes(prod.id))), "…and which hires have it");
    ok((await a(`/api/spaces/${rentals.slug}/rentals/availability?from=${iso(0)}&to=${iso(70)}`)).status === 400, "more than 62 days is refused");
    ok((await fetch(`${BASE}/api/spaces/${rentals.slug}/rentals/availability`, { redirect: "manual" })).status !== 200, "without signing in, nothing is shown");

    // ── Stored items ──────────────────────────────────────────────────────
    ok((await s(`/api/storage/bookings/${bPen.id}/items`, { name: "ZZ wall", spaceId: pen.id })).status === 409, "nothing goes into a pencilled booking");
    r = await s(`/api/storage/bookings/${bFirm.id}/items`, { name: `ZZ Truck 2 wall ${tag}`, kind: "scenery", quantity: "2", spaceId: firm.id, position: "Back left", clientRef: `T2-${tag}`, lengthMm: "2400", condition: "marked", conditionNote: "" });
    ok(r.status === 400, "marked with no note is refused");
    r = await s(`/api/storage/bookings/${bFirm.id}/items`, { name: `ZZ Truck 2 wall ${tag}`, kind: "scenery", quantity: "2", spaceId: firm.id, position: "Back left", clientRef: `T2-${tag}`, lengthMm: "2400", condition: "good", photos: [{ name: "wall.png", dataUrl: PNG }] });
    g = await json(r);
    const code = g.made?.[0]?.code;
    ok(r.status === 201 && /^SB-\d+$/.test(code ?? ""), "an item is checked in from the phone with a new SB- code");
    const item = await db.storageItem.findUnique({ where: { code }, include: { photos: true } });
    ok(item?.quantity === 2 && item.lengthMm === 2400 && item.position === "Back left" && item.photos.length === 1, "saved with its size, where it is and the photo");
    ok((await db.storageBooking.findUnique({ where: { id: bFirm.id } })).status === "live", "the first item in makes the booking live");
    g = await json(await s(`/api/storage/items?q=T2-${tag}`));
    ok(g.items?.length === 1 && g.items[0].code === code, "found by the client's own label");
    g = await json(await s(`/api/storage/items/${encodeURIComponent(code.toLowerCase())}`));
    ok(g.item?.id === item.id && g.moves?.length === 1 && g.spaces?.some(x => x.id === firm.id), "opened by its code as the label scans, with its history");
    ok((await n(`/api/storage/items/${item.id}`)).status === 403, "someone without Storage can't open it");
    ok((await s(`/api/storage/items/${item.id}`, { condition: "damaged", conditionNote: "" }, "PATCH")).status === 400, "damaged with no note is refused");
    r = await s(`/api/storage/items/${item.id}`, { condition: "damaged", conditionNote: "Split corner, 10 cm", notes: "Seen at check" }, "PATCH");
    g = await json(r);
    ok(r.status === 200 && g.item?.condition === "damaged" && g.item.conditionNote === "Split corner, 10 cm", "the condition and note are changed from the phone");
    r = await s(`/api/storage/items/${item.id}/photos`, { photos: [{ name: "damage.png", dataUrl: PNG }] });
    g = await json(r);
    ok(r.status === 201 && g.photos?.length === 2, "a second photo is added");
    const ph = await s(`/api/storage/item-photos/${g.photos[0].id}`);
    ok(ph.status === 200 && (ph.headers.get("content-type") ?? "").startsWith("image/"), "the phone can load the photo");
    for (const p of g.photos) await s(`/api/storage/item-photos/${p.id}`, undefined, "DELETE");
    ok(await db.storageItemPhoto.count({ where: { itemId: item.id } }) === 0, "photos are removed");

    // ── A current booking, opened from the phone ──────────────────────────
    g = await json(await s(`/api/storage/bookings`));
    ok(g.bookings?.some(x => x.id === bFirm.id && x.status === "live") && g.bookings.some(x => x.id === bPen.id), "the phone lists the bookings (the first item made this one live)");
    r = await s(`/api/storage/bookings/${bFirm.id}`);
    g = await json(r);
    ok(r.status === 200 && g.booking?.number === bFirm.number && g.booking.spaces?.[0]?.space?.code === firm.code, "a booking opens with its spaces");
    g = await json(await s(`/api/storage/bookings/${bFirm.id}/items`));
    ok(g.items?.some(x => x.id === item.id) && g.block === null, "…with the items in it, and items can go in");
    ok((await n(`/api/storage/bookings/${bFirm.id}`)).status === 403, "someone without Storage can't open a booking");
  } finally {
    const items = await db.storageItem.findMany({ where: { bookingId: { in: made.bookings } }, select: { id: true } }).catch(() => []);
    const ids = items.map(i => i.id);
    await db.storageItemPhoto.deleteMany({ where: { itemId: { in: ids } } }).catch(() => {});
    await db.storageMoveItem.deleteMany({ where: { itemId: { in: ids } } }).catch(() => {});
    await db.storageItem.deleteMany({ where: { id: { in: ids } } }).catch(() => {});
    await db.storageBooking.deleteMany({ where: { id: { in: made.bookings } } }).catch(() => {});
    await db.storageSpace.deleteMany({ where: { id: { in: made.spaces } } }).catch(() => {});
    if (made.entity) {
      await db.rentalHireLine.deleteMany({ where: { hire: { entityId: made.entity } } }).catch(() => {});
      await db.rentalHire.deleteMany({ where: { entityId: made.entity } }).catch(() => {});
      await db.rentalUnit.deleteMany({ where: { product: { entityId: made.entity } } }).catch(() => {});
      await db.rentalProduct.deleteMany({ where: { entityId: made.entity } }).catch(() => {});
      await db.entity.delete({ where: { id: made.entity } }).catch(() => {});
    }
    await db.appDevice.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.appSignInCode.deleteMany({ where: { email: { in: emails } } }).catch(() => {});
    await db.notification.deleteMany({ where: { userId: { in: made.users } } }).catch(() => {});
    await db.user.deleteMany({ where: { id: { in: made.users } } }).catch(() => {});
  }
});
