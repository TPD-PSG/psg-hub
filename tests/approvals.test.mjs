import crypto from "crypto";
import { run } from "./lib.mjs";

// Approvals page (11 Dec 2026): everything waiting for you to approve, from every part of the Hub.
// Own test data, removed at the end.
export default () => run("approvals", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [free, , member, admin] = users;
  const tag = crypto.randomBytes(3).toString("hex");
  let leave = null, company = null, po = null, coster = null;
  try {
    const { isHsSignOff } = await import("../lib/approvalsCore.ts");
    ok(isHsSignOff("Countersign PSG-RA-3 Get-in") && isHsSignOff("Read and sign the H&S policy") && !isHsSignOff("RIDDOR: INC-4") && !isHsSignOff("Your action on INC-2"), "only H&S sign-offs count, not actions or reviews");

    const a = await login(admin.email), m = await login(member.email), f = await login(free.email);
    ok((await f("/api/approvals")).status === 403, "freelancers have no Approvals");

    // A holiday request waiting for the admin, as the member's named approver
    await db.user.update({ where: { id: member.id }, data: { leaveApproverId: admin.id } });
    leave = await db.leaveRequest.create({ data: { userId: member.id, kind: "holiday", startDate: new Date("2027-03-01"), endDate: new Date("2027-03-02"), days: 2 } });
    // A recruitment job waiting for the member, as the company's named approver
    company = await db.recCompany.create({ data: { code: `Z${tag}`.slice(0, 6).toUpperCase(), name: `ZZ Approvals ${tag}`, approverIds: JSON.stringify([member.id]) } });
    await db.recJob.create({ data: { companyId: company.id, slug: `zz-approvals-${tag}`, title: `ZZ Approvals job ${tag}`, approval: "pending" } });

    // A PO made 5 days ago, sent back, and sent for approval again 2 days ago
    po = await db.purchaseOrder.create({ data: { number: `ZZ-APPR-${tag}`, status: "awaiting_approval", supplierName: "ZZ Approvals supplier", createdAt: new Date(Date.now() - 5 * 86_400_000), approvalAskedAt: new Date(Date.now() - 2 * 86_400_000) } });

    // A staffing coster sent to the member at PSG to sign off (16 Dec 2026: was only on the phone app)
    const show = await db.production.findFirst({ select: { id: true } });
    if (show) coster = await db.staffingCoster.create({ data: { productionId: show.id, name: `ZZ Approvals coster ${tag}`, content: JSON.stringify({ days: [], departments: [], rows: [], notes: "" }), status: "sent", route: "psg", sentAt: new Date(), approverId: member.id } });
    const ga = await (await a("/api/approvals")).json();
    const gm = await (await m("/api/approvals")).json();
    const group = (d, k) => d.groups?.find(g => g.key === k);
    ok(group(ga, "leave")?.items.some(i => i.text.startsWith(member.email.split("@")[0]) && i.href === "/leave?tab=approve"), "the approver sees the holiday request, linking to where it's approved");
    const lvItem = group(ga, "leave")?.items.find(i => i.text.startsWith(member.email.split("@")[0]));
    ok(lvItem?.requestedAt && Math.abs(Date.parse(lvItem.requestedAt) - leave.createdAt.getTime()) < 1000, "each line says when it was asked for");
    const poItem = group(ga, "pos")?.items.find(i => i.text.startsWith(`ZZ-APPR-${tag}`));
    ok(poItem && Date.parse(poItem.submittedAt) === po.createdAt.getTime() && Date.parse(poItem.requestedAt) === po.approvalAskedAt.getTime(), "a PO sent again shows when it was made and when approval was last asked for");
    ok(lvItem?.submittedAt === lvItem?.requestedAt, "a holiday request was asked for when it was made");
    ok(group(gm, "recruitment")?.items.find(i => i.text.includes(`ZZ Approvals job ${tag}`))?.requestedAt, "a job waiting has its date too");
    ok(!group(gm, "leave")?.items.some(i => i.text.startsWith(member.email.split("@")[0])), "nobody approves their own holiday");
    ok(group(gm, "recruitment")?.items.some(i => i.text.includes(`ZZ Approvals job ${tag}`) && i.href.startsWith("/recruitment/jobs/")), "a named approver sees the job waiting");
    ok(!group(ga, "recruitment")?.items.some(i => i.text.includes(`ZZ Approvals job ${tag}`)), "with approvers named, an admin who isn't one doesn't");
    ok(ga.total === ga.groups.reduce((n, g) => n + g.items.length, 0) && ga.groups.every(g => g.items.length), "the total adds up and empty kinds are left out");
    if (coster) {
      ok(group(gm, "costers")?.items.some(i => i.text.includes(`ZZ Approvals coster ${tag}`) && i.href === `/productions/${coster.productionId}/costers/${coster.id}`), "a staffing coster sent to you shows, linking to the coster");
      ok(!group(ga, "costers")?.items.some(i => i.text.includes(`ZZ Approvals coster ${tag}`)), "and only to the person it was sent to");
    }
  } finally {
    if (coster) await db.staffingCoster.delete({ where: { id: coster.id } }).catch(() => {});
    if (po) await db.purchaseOrder.delete({ where: { id: po.id } }).catch(() => {});
    if (leave) await db.leaveRequest.delete({ where: { id: leave.id } }).catch(() => {});
    await db.user.update({ where: { id: member.id }, data: { leaveApproverId: null } }).catch(() => {});
    if (company) { await db.recJob.deleteMany({ where: { companyId: company.id } }); await db.recCompany.delete({ where: { id: company.id } }).catch(() => {}); }
  }
});
