import { run } from "./lib.mjs";

// More than one property (18 Dec 2026, Toby: "add Cameo House as another property"). Cockshute stays property 1;
// each property has its own contacts, documents, maintenance, rent, keys and alarms; admins add and rename them.
export default () => run("property-many", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const a = await login(admin.email), m = await login(member.email);
  const json = r => r.json().catch(() => ({}));
  const send = (who, url, method, body) => who(url, { method, body: JSON.stringify(body) });
  const made = [];
  try {
    const first = await json(await a("/api/property"));
    ok(first.id === 1 && first.properties?.some(p => p.id === 1) && first.properties.some(p => /^Cameo House/.test(p.name)), "Cockshute is still the first property, and Cameo House is in the list");
    ok((await send(m, "/api/property", "POST", { name: "ZZ Prop" })).status === 403, "only an admin can add a property");
    ok((await send(a, "/api/property", "POST", { name: "  " })).status === 400, "a property needs a name");
    const r = await send(a, "/api/property", "POST", { name: "ZZ Prop", address: "1 ZZ Street" });
    const { id } = await json(r); made.push(id);
    ok(r.status === 201 && id > 1, "an admin adds a property");
    ok((await send(a, "/api/property/contacts", "POST", { name: "ZZ Landlord", role: "Landlord", propertyId: id })).status === 201, "a contact is added to it");
    ok((await send(a, "/api/property/rent", "PUT", { amount: "1200", frequency: "monthly", propertyId: id })).status === 200, "and its rent");
    const zz = await json(await a(`/api/property?id=${id}`));
    ok(zz.name === "ZZ Prop" && zz.address === "1 ZZ Street" && zz.contacts.length === 1 && zz.contacts[0].name === "ZZ Landlord" && zz.rent?.amount === 1200, "opening it shows its own details");
    const again = await json(await a("/api/property"));
    ok(!again.contacts.some(c => c.name === "ZZ Landlord") && again.rent?.amount !== 1200, "Cockshute's details are untouched");
    ok((await send(a, "/api/property", "PATCH", { id, name: "ZZ Prop 2", address: "" })).status === 200 && (await json(await a(`/api/property?id=${id}`))).name === "ZZ Prop 2", "an admin renames it");
    ok((await send(m, "/api/property", "PATCH", { id, name: "x" })).status === 403, "others can't");
    ok((await a("/api/property?id=999999")).status === 404 && (await send(a, "/api/property/keys", "POST", { description: "k", propertyId: 999999 })).status === 404, "an id that isn't a property is refused");
    const noId = await send(a, "/api/property/keys", "POST", { description: "ZZ key" });
    const key = await json(noId);
    ok(noId.status === 201 && key.propertyId === 1, "with no property given, it goes on Cockshute as before");
    if (key.id) await db.propertyKey.delete({ where: { id: key.id } });
  } finally {
    if (made.length) await db.property.deleteMany({ where: { id: { in: made.filter(Boolean) } } });
  }
});
