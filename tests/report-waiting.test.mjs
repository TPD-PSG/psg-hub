import { run } from "./lib.mjs";

// A report email that could be for either of two same-named shows: banner on each show and an alert (5 Dec 2026). Nothing is sent.
export default () => run("report-waiting", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { waitingFor } = await import("../lib/importAttention.ts");
  const { whichShowAlert } = await import("../lib/showReportAlertCore.ts");
  const choices = [{ id: 5, name: "Sleeping Beauty", place: "Harrow Arts Centre" }, { id: 9, name: "Sleeping Beauty", place: "Hackney Empire" }];
  const att = { at: "2026-12-05T15:00:00Z", items: [
    { subject: "Show 1 sleeping beauty.", from: "sm@example.test", receivedAt: "2026-12-04T21:21:55Z", reason: "which_show", messageId: "m1", choices },
    { subject: "Other show report", from: "x@example.test", receivedAt: null, reason: "no_match" },
    { subject: "Cinderella report", from: "y@example.test", receivedAt: null, reason: "which_show", messageId: "m2", choices: [{ id: 7, name: "Cinderella", place: null }, { id: 8, name: "Cinderella", place: null }] },
  ] };
  ok(waitingFor(att, 5).length === 1 && waitingFor(att, 9)[0]?.messageId === "m1", "the waiting email shows on both Sleeping Beautys");
  ok(waitingFor(att, 7).length === 1 && waitingFor(att, 7)[0].messageId === "m2", "…and only the emails that could be for that show");
  ok(waitingFor(att, 3).length === 0 && waitingFor(null, 5).length === 0, "nothing for other shows, or before any import has run");
  const a = whichShowAlert(choices[0], [choices[1]], "Show 1 sleeping beauty.", "sm@example.test");
  ok(a.title === "Sleeping Beauty: which show is this report for?", "the alert asks which show");
  ok(a.body.includes("this show at Harrow Arts Centre") && a.body.includes("the one at Hackney Empire") && a.body.includes("sm@example.test"), "…names both venues and the sender");
  ok(a.link === "/productions/5?section=reports", "…and opens the show's Reports tab");
  ok(a.body.length + a.link.length < 300, "…short enough for WhatsApp");

  // An email that names no show (6 Dec 2026, "Show report 4") can be given one in Hub Settings
  const { attentionFrom, isReplyWithoutReport } = await import("../lib/importAttention.ts");
  // Reply-all chat on a report isn't a report (14 Dec 2026); a reply carrying one still is
  ok(isReplyWithoutReport({ subject: "RE: Show report 17.", hasAttachments: false }) && isReplyWithoutReport({ subject: "Re: Show report 14", hasAttachments: false }), "a reply with no attachment is talk, not a report");
  ok(!isReplyWithoutReport({ subject: "RE: Show report 17.", hasAttachments: true }) && !isReplyWithoutReport({ subject: "Show report 17.", hasAttachments: false }) && !isReplyWithoutReport({ subject: "Rehearsal report 3", hasAttachments: false }), "replies with a report, and reports themselves, still import");
  ok(attentionFrom([{ subject: "RE: Show report 17.", status: "skipped_reply" }]).items.length === 0, "replies aren't listed as needing attention");
  // A reply whose attachments are only a signature logo or a photo is chat too (17 Dec 2026, "RE: Show report 21")
  ok(isReplyWithoutReport({ subject: "RE: Show report 21", hasAttachments: true, attachments: [{ name: "image001.png", contentType: "image/png" }] }), "a reply with only a picture attached isn't a report");
  ok(!isReplyWithoutReport({ subject: "RE: Show report 21", hasAttachments: true, attachments: [{ name: "image001.png", contentType: "image/png" }, { name: "Show report 21.pdf", contentType: "application/pdf" }] }) && !isReplyWithoutReport({ subject: "Show report 21", hasAttachments: true, attachments: [{ name: "logo.png", contentType: "image/png" }] }), "a reply carrying a PDF still imports, and so does a report that isn't a reply");
  const nm = attentionFrom([{ subject: "Show report 4", from: "sm@example.test", receivedAt: "2026-12-06T15:14:58Z", status: "skipped_no_match", messageId: "m9" }]);
  ok(nm.items[0]?.reason === "no_match" && nm.items[0].messageId === "m9" && !nm.items[0].choices, "an email that names no show keeps its id, so someone can choose its show");
  ok(waitingFor(nm, 5).length === 0, "…without showing on every show's Reports tab");
});
