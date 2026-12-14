import { run, BASE } from "./lib.mjs";
import { buildVenuePack } from "../lib/venuePackCore.ts";

// Venues: get-in notes and a logo (14 Dec 2026)
export default () => run("venue-getin", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , , admin] = users;
  const pack = buildVenuePack({ production: { name: "ZZ", logoUrl: null }, stop: { stopNumber: 1, loadInDate: null, startDate: null, endDate: null, performanceStart: null, performanceEnd: null, notes: null },
    venue: { id: 7, logoMime: "image/png", name: "ZZ Hall", city: null, techSpecUrl: null }, dropOff: null, detail: null, contacts: [], rider: null, venueNotes: {}, hotels: [],
    getInNotes: [{ text: "Dock opens 8am", createdAt: new Date("2026-03-02T10:00:00Z") }] });
  ok(pack.venueLogoUrl === "/api/venues/7/logo", "the venue pack carries the venue's logo");
  ok(pack.blocks.some(b => b.title === "Get-in notes from past visits" && b.rows[0][0] === "Mar 2026" && b.rows[0][1] === "Dock opens 8am"), "the venue pack lists the get-in notes, dated");

  const tag = Date.now().toString(36).slice(-5);
  let venue;
  try {
    venue = await db.venue.create({ data: { name: `ZZ Get-in Hall ${tag}`, type: "theatre" } });
    const a = await login(admin.email), f = await login(freelancer.email);
    const url = `/api/venues/${venue.id}/get-in-notes`;
    let r = await a(url, { method: "POST", body: JSON.stringify({ text: "Dock opens 8am; 7.5t max on the street" }) });
    ok(r.status === 201, "PSG staff add a get-in note");
    ok((await a(url, { method: "POST", body: JSON.stringify({ text: "  " }) })).status === 400, "a blank note is refused");
    const list = await (await a(url)).json();
    ok(list.length === 1 && list[0].text.startsWith("Dock opens") && list[0].by && list[0].canRemove === true, "notes list who wrote them; an admin can remove any");
    ok((await db.venueFitNote.count({ where: { venueId: venue.id } })) === 1, "it's a known problem for the venue fit check too");
    ok((await f(url)).status === 403 && (await f(url, { method: "POST", body: JSON.stringify({ text: "x" }) })).status === 403, "freelancers can't read or add them");
    ok((await a(`${url}?noteId=${list[0].id}`, { method: "DELETE" })).ok && (await db.venueFitNote.count({ where: { venueId: venue.id } })) === 0, "whoever added it can remove it");

    // A logo: a tiny PNG
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    const fd = () => { const x = new FormData(); x.append("logo", new Blob([png], { type: "image/png" }), "logo.png"); return x; };
    const up = (who, body) => fetch(`${BASE}/api/venues/${venue.id}/logo`, { method: "POST", body, headers: { cookie: who.cookie } });
    ok((await up(f, fd())).status === 403, "only PSG staff upload a logo");
    r = await up(a, fd());
    ok(r.ok && (await db.venue.findUnique({ where: { id: venue.id } })).logoMime === "image/png", "PSG staff upload a venue logo");
    const g = await f(`/api/venues/${venue.id}/logo`);
    ok(g.ok && (g.headers.get("content-type") ?? "").includes("image/png"), "anyone signed in sees it");
    const bad = new FormData(); bad.append("logo", new Blob(["<svg/>"], { type: "image/svg+xml" }), "x.svg");
    ok((await up(a, bad)).status === 400, "SVG logos are refused");
    ok((await a(`/api/venues/${venue.id}/logo`, { method: "DELETE" })).ok && (await db.venue.findUnique({ where: { id: venue.id } })).logoMime === null, "the logo can be removed");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally { if (venue) await db.venue.delete({ where: { id: venue.id } }).catch(() => {}); }
});
