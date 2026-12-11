import crypto from "crypto";
import { run } from "./lib.mjs";

// Needs you: purchase invoices (11 Dec 2026). Only ones still waiting for THIS person's approval show:
// approved ones go (they used to stay until paid), and someone else's stay off. Own test data, removed.
export default () => run("needs-you-approvals", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const tag = crypto.randomBytes(3).toString("hex");
  const ids = [];
  const prefs = await db.user.findMany({ where: { id: { in: [member.id, admin.id] } }, select: { id: true, preferences: true } });
  try {
    await db.user.updateMany({ where: { id: { in: [member.id, admin.id] } }, data: { preferences: JSON.stringify({ newLook: true }) } });
    const mk = (ref, data) => db.companyInvoice.create({ data: { type: "purchase", party: `NYA Test ${tag}`, reference: ref, description: "Test", netAmount: 10, vatAmount: 2, status: "received", ...data } }).then(x => (ids.push(x.id), x));
    await mk("WAIT-MINE", { approval: "waiting", approverId: admin.id });
    await mk("DONE-MINE", { approval: "approved", approverId: admin.id, approvedById: admin.id, approvedAt: new Date() });
    await mk("WAIT-MEMBER", { approval: "waiting", approverId: member.id });
    const a = await login(admin.email), m = await login(member.email);
    const home = async who => (await (await who("/?all=1", { headers: { accept: "text/html" } })).text()).replace(/<!-- -->/g, "");
    let h = await home(a);
    ok(h.includes(`NYA Test ${tag} WAIT-MINE`), "an invoice waiting for my approval shows");
    ok(!h.includes(`NYA Test ${tag} DONE-MINE`), "one I've approved doesn't, even though it isn't paid yet");
    ok(!h.includes(`NYA Test ${tag} WAIT-MEMBER`), "one waiting for someone else doesn't");
    h = await home(m);
    ok(h.includes(`NYA Test ${tag} WAIT-MEMBER`) && !h.includes(`NYA Test ${tag} WAIT-MINE`), "the budget owner sees theirs, without the Finance section");
  } finally {
    await db.companyInvoice.deleteMany({ where: { id: { in: ids } } });
    for (const p of prefs) await db.user.update({ where: { id: p.id }, data: { preferences: p.preferences } });
  }
});
