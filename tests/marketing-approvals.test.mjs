import { run } from "./lib.mjs";

// Marketing module stage 1d (6 Dec 2026): approving a week's batch. Ticked posts are scheduled,
// unticked ones go back to the bot with a note, only each brand's approvers can approve it, an
// approved post that's changed needs approving again, and every decision is on the record.
export default () => run("marketing-approvals", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const tag = `Mp${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const send = (who, path, method, body) => who(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const orig = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
  const week = "2099-02-02";
  const at = (h) => new Date(`2099-02-03T${String(h).padStart(2, "0")}:00:00Z`);
  try {
    const a = await login(admin.email);
    const ours = await db.marketingBrand.create({ data: { name: `${tag} Ours`, channels: { create: [{ platform: "linkedin" }] } } });
    const theirs = await db.marketingBrand.create({ data: { name: `${tag} Theirs`, channels: { create: [{ platform: "instagram" }] }, approvers: { create: [{ userId: member.id }] } } });
    const batch = await db.marketingBatch.create({ data: { weekStart: week } });
    const mk = (brandId, title, extra = {}) => db.marketingPost.create({ data: { title: `${tag} ${title}`, caption: "Words", status: "in_batch", channel: "linkedin", brandId, batchId: batch.id, byBot: true, scheduledAt: at(9), ...extra } });
    const p1 = await mk(ours.id, "one");
    const p2 = await mk(ours.id, "two");
    const p3 = await mk(ours.id, "three");
    const late = await mk(ours.id, "late", { scheduledAt: new Date(Date.now() - 3600e3) });
    const t1 = await mk(theirs.id, "theirs", { channel: "instagram" });
    const prod = await db.production.create({ data: { name: `${tag} Show`, type: "Other" } });
    const pic = await db.marketingAsset.create({ data: { title: `${tag} pic`, brandId: ours.id, productionId: prod.id, rights: "awaiting_client", fileName: "p.png", fileMime: "image/png", fileSize: 1, fileData: "AA==" } });
    const withPic = await mk(ours.id, "pic", { assets: { create: [{ assetId: pic.id }] } });

    // What the screen gets
    const d = await json(await a(`/api/marketing/batches/${batch.id}`));
    ok(d.posts?.length === 6 && d.approves?.[ours.id] === true && d.approves?.[theirs.id] === false, "the batch shows its posts and which brands you approve");

    // Refusals
    const ap = (who, body) => send(who, `/api/marketing/batches/${batch.id}/approve`, "POST", body);
    ok((await ap(a, { approve: [t1.id] })).status === 403, "a brand with a named approver can't be approved by anyone else, even an admin");
    ok((await ap(a, { sendBack: [p3.id] })).status === 400, "sending back needs a note for the bot");
    ok((await ap(a, { approve: [late.id] })).status === 400, "a post whose time has passed can't be scheduled");
    ok((await ap(a, { approve: [withPic.id] })).status === 400, "nor one whose picture isn't cleared any more");
    ok((await ap(a, { approve: [999999] })).status === 409, "posts not waiting in the batch are refused");

    // Approve two, send one back
    let r = await ap(a, { approve: [p1.id, p2.id], sendBack: [p3.id], note: "Shorter please" });
    const out = await json(r);
    const after = await db.marketingPost.findMany({ where: { id: { in: [p1.id, p2.id, p3.id] } }, orderBy: { id: "asc" } });
    ok(r.status === 200 && out.approved === 2 && out.sentBack === 1, "ticked posts are approved and unticked sent back");
    ok(after[0].status === "scheduled" && after[1].status === "scheduled" && after[2].status === "sent_back" && after[2].sentBackNote === "Shorter please", "approved ones are scheduled; the sent-back one carries the note for the bot");
    ok((await db.marketingAudit.count({ where: { batchId: batch.id, action: "approved", userId: admin.id } })) === 2 && (await db.marketingAudit.count({ where: { postId: p3.id, action: "sent_back", detail: "Shorter please" } })) === 1, "who approved and sent back what is recorded");
    ok(!(await db.marketingBatch.findUnique({ where: { id: batch.id } })).approvedAt, "the batch stays open while posts still wait");
    ok((await ap(a, { approve: [p1.id] })).status === 409, "an approved post can't be approved twice");

    // Changing an approved post sends it back for approval
    r = await send(a, `/api/marketing/${p2.id}`, "PUT", { caption: "Changed words" });
    ok(r.status === 200 && (await db.marketingPost.findUnique({ where: { id: p2.id } })).status === "in_batch", "editing an approved post puts it back in the batch to approve again");
    ok((await db.marketingAudit.count({ where: { postId: p2.id, action: "changed" } })) === 1, "and that's recorded");
    ok((await send(a, `/api/marketing/${p1.id}`, "PUT", { status: "cancelled" })).status === 200 && (await db.marketingPost.findUnique({ where: { id: p1.id } })).status === "cancelled", "an approved post can still be cancelled");

    // The named approver finishes the batch
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "marketing"] }) } });
    const m = await login(member.email);
    ok((await ap(m, { approve: [p2.id] })).status === 403, "staff approve only their own brands");
    await db.marketingPost.updateMany({ where: { id: { in: [p2.id, late.id, withPic.id] } }, data: { status: "cancelled" } });
    r = await ap(m, { approve: [t1.id] });
    ok(r.status === 200 && (await json(r)).waiting === 0, "the named approver approves their brand");
    const done = await db.marketingBatch.findUnique({ where: { id: batch.id } });
    ok(!!done.approvedAt && done.approvedById === member.id, "once nothing waits, the batch is approved");

    // The record
    const hist = await json(await m(`/api/marketing/audit?postId=${t1.id}`));
    ok(Array.isArray(hist) && hist[0]?.action === "approved" && hist[0].user?.id === member.id, "a post's history shows who approved it");
    ok((await m("/api/marketing/audit")).status === 403 && (await a("/api/marketing/audit")).status === 200, "the whole record is for admins");
  } finally {
    await db.marketingAudit.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingPost.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingAsset.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingBatch.deleteMany({ where: { weekStart: week } });
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: tag } } });
    await db.production.deleteMany({ where: { name: { startsWith: tag } } });
    await db.user.update({ where: { id: member.id }, data: { permissions: orig } }).catch(() => {});
  }
});
