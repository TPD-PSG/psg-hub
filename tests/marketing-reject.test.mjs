import { run } from "./lib.mjs";

// Marketing (19 Dec 2026): rejecting one post on its own. "Just reject" drops it with the note kept;
// "reject & redraft" needs a note saying what's wanted instead and has the bot redraft it straight
// away. Only the brand's approvers can reject, posted posts can't be, and it's all on the record.
// These tests never reach Claude: the redraft case uses a post the bot can't redraft (no channel),
// which must stay sent back for the weekly run.
export default () => run("marketing-reject", async ({ db, users, login, results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const [, , member, admin] = users;
  const tag = `Mr${Date.now().toString(36)}`;
  const json = r => r.json().catch(() => ({}));
  const week = "2099-03-02";
  const at = new Date("2099-03-03T09:00:00Z");
  const orig = (await db.user.findUnique({ where: { id: member.id }, select: { permissions: true } })).permissions;
  try {
    await db.user.update({ where: { id: member.id }, data: { permissions: JSON.stringify({ modules: ["productions", "marketing"] }) } });
    const a = await login(admin.email);
    const m = await login(member.email);
    const ours = await db.marketingBrand.create({ data: { name: `${tag} Ours`, channels: { create: [{ platform: "linkedin" }] } } });
    const theirs = await db.marketingBrand.create({ data: { name: `${tag} Theirs`, channels: { create: [{ platform: "linkedin" }] }, approvers: { create: [{ userId: member.id }] } } });
    const batch = await db.marketingBatch.create({ data: { weekStart: week } });
    const mk = (brandId, title, extra = {}) => db.marketingPost.create({ data: { title: `${tag} ${title}`, caption: "Words", status: "in_batch", channel: "linkedin", brandId, batchId: batch.id, byBot: true, scheduledAt: at, ...extra } });
    const rej = (who, id, body) => who(`/api/marketing/${id}/reject`, { method: "POST", body: JSON.stringify(body) });

    const drop = await mk(ours.id, "drop");
    const sched = await mk(ours.id, "scheduled", { status: "scheduled" });
    const posted = await mk(ours.id, "posted", { status: "posted" });
    const noChannel = await mk(ours.id, "no channel", { channel: null });
    const t1 = await mk(theirs.id, "theirs");

    // Refusals
    ok((await rej(a, t1.id, { redraft: false })).status === 403, "only the brand's named approver can reject its posts, not even an admin");
    ok((await rej(m, drop.id, { redraft: false })).status === 403, "staff can't reject brands they don't approve");
    ok((await rej(a, drop.id, { redraft: true, note: "  " })).status === 400, "redrafting needs a note saying what's wanted instead");
    ok((await rej(a, posted.id, { redraft: false })).status === 409, "a post that's gone out can't be rejected");
    ok((await rej(a, 999999, { redraft: false })).status === 404, "an unknown post isn't found");
    ok((await db.marketingPost.findUnique({ where: { id: drop.id } })).status === "in_batch", "a refused rejection changes nothing");

    // Just reject
    let r = await rej(a, drop.id, { redraft: false, note: "Not this one" });
    let p = await db.marketingPost.findUnique({ where: { id: drop.id } });
    ok(r.status === 200 && p.status === "cancelled" && p.sentBackNote === "Not this one", "just rejecting drops the post and keeps the note");
    ok((await db.marketingAudit.count({ where: { postId: drop.id, action: "rejected", userId: admin.id, detail: "Not this one" } })) === 1, "who rejected it, and why, is recorded");
    ok((await rej(a, drop.id, { redraft: false })).status === 409, "a rejected post can't be rejected again");

    // A scheduled (approved) post can still be rejected before it goes out
    r = await rej(a, sched.id, { redraft: false });
    ok(r.status === 200 && (await db.marketingPost.findUnique({ where: { id: sched.id } })).status === "cancelled", "an approved post can be rejected before it goes out");

    // Reject & redraft, where the bot can't redraft it: it waits for the weekly run
    r = await rej(a, noChannel.id, { redraft: true, note: "Make it about the get-in" });
    const out = await json(r);
    p = await db.marketingPost.findUnique({ where: { id: noChannel.id } });
    ok(r.status === 502 && out.redrafted === false && typeof out.error === "string", "if the bot can't redraft it, the approver is told");
    ok(p.status === "sent_back" && p.sentBackNote === "Make it about the get-in", "and the post stays sent back with the note, for the weekly run");
    ok((await db.marketingAudit.count({ where: { postId: noChannel.id, action: "sent_back" } })) === 1, "the send-back is recorded");

    // A post already sent back (from the Approvals bar) can be redrafted now with a new note
    r = await rej(a, noChannel.id, { redraft: true, note: "Thank the crew instead" });
    p = await db.marketingPost.findUnique({ where: { id: noChannel.id } });
    ok(r.status === 502 && p.status === "sent_back" && p.sentBackNote === "Thank the crew instead", "a sent-back post can be redrafted again with a new note");
    ok((await rej(a, noChannel.id, { redraft: false })).status === 409, "but 'just reject' is only for posts still waiting or scheduled");

    // The named approver can reject their own brand's post
    r = await rej(m, t1.id, { redraft: false });
    ok(r.status === 200 && (await db.marketingPost.findUnique({ where: { id: t1.id } })).status === "cancelled", "the named approver rejects their brand's post");
  } finally {
    await db.marketingAudit.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingPost.deleteMany({ where: { title: { startsWith: tag } } });
    await db.marketingBatch.deleteMany({ where: { weekStart: week } });
    await db.marketingBrand.deleteMany({ where: { name: { startsWith: tag } } });
    await db.user.update({ where: { id: member.id }, data: { permissions: orig } }).catch(() => {});
  }
});
