import { run } from "./lib.mjs";
import { contactIsStale } from "../lib/venueDirectoryCore.ts";

// "Last confirmed" on venue contacts and spec sections (14 Dec 2026)
export default () => run("venue-confirmed", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [freelancer, , , admin] = users;
  const now = new Date("2026-12-14T12:00:00Z");
  ok(contactIsStale(null, now) && contactIsStale("2025-12-01T00:00:00Z", now) && !contactIsStale("2026-06-01T00:00:00Z", now), "a contact not confirmed for a year (or ever) is flagged");
  let venue;
  try {
    venue = await db.venue.create({ data: { name: "ZZ Confirm Test Theatre", type: "theatre" } });
    const a = await login(admin.email), f = await login(freelancer.email);
    const c = await (await a(`/api/venues/${venue.id}/contacts`, { method: "POST", body: JSON.stringify({ name: "ZZ Stage Door", role: "Stage door" }) })).json();
    ok(!!c.confirmedAt && !!c.confirmedByName, "a new contact counts as confirmed today, by whoever added it");
    await db.venueContact.update({ where: { id: c.id }, data: { confirmedAt: new Date("2024-01-01") } });
    ok((await f(`/api/venue-contacts/${c.id}`, { method: "PATCH" })).status === 403, "freelancers can't confirm venue contacts");
    const r = await a(`/api/venue-contacts/${c.id}`, { method: "PATCH" });
    const row = await db.venueContact.findUnique({ where: { id: c.id } });
    ok(r.ok && Date.now() - row.confirmedAt.getTime() < 60_000 && row.name === "ZZ Stage Door", "Still right confirms it today without changing it");
    const d = await a(`/api/venues/${venue.id}/directory`, { method: "PUT", body: JSON.stringify({ section: "rooms", confirm: true }) });
    const j = await d.json();
    ok(d.ok && j.checkedAt?.rooms && Date.now() - new Date(j.checkedAt.rooms).getTime() < 60_000, "a spec section can be marked still right");
    ok((await a(`/api/venues/${venue.id}/directory`, { method: "PUT", body: JSON.stringify({ section: "nonsense", confirm: true }) })).status === 400, "only real sections");
    ok((await f(`/api/venues/${venue.id}/directory`, { method: "PUT", body: JSON.stringify({ section: "rooms", confirm: true }) })).status === 403, "freelancers can't mark sections checked");
  } catch (e) { ok(false, `threw: ${e instanceof Error ? e.stack : e}`); }
  finally { if (venue) await db.venue.delete({ where: { id: venue.id } }).catch(() => {}); }
});
