import { run } from "./lib.mjs";

// Meeting poll emails in PSG navy (5 Dec 2026): the confirmation (with calendar invite) and the
// reminder. Nothing is sent here.
export default () => run("poll-email", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { pollEmailHtml } = await import("../lib/meetingPollsCore.ts");
  const html = pollEmailHtml({ origin: "https://hub.example.test", firstName: "Dana", label: "Meeting confirmed", line: "The time for this meeting has been chosen.", title: "Beau <Production> Meeting",
    rows: [["When", "Tue 8 Dec, 14:00–15:00"], ["Where", "Zoom: https://zoom.example.test/j/1"]], note: "Bring the model box", button: { href: "https://zoom.example.test/j/1?a=1&b=2", text: "Join the meeting" }, footer: "Sent from the PSG Hub by Toby Darvill." });
  ok(html.includes('bgcolor="#000C3B"') && html.includes("linear-gradient(#000C3B,#000C3B)") && html.includes("prefers-color-scheme: dark"), "navy page, painted so Outlook's dark mode leaves it alone");
  ok(html.includes("https://hub.example.test/email/psg-white.png") && html.includes("PSG HUB"), "the PSG logo and Hub name at the top");
  ok(html.includes("MEETING CONFIRMED") && html.includes("Hi Dana,") && html.includes("Tue 8 Dec, 14:00–15:00") && html.includes("Bring the model box"), "label, greeting, the details and the note");
  ok(html.includes("Beau &lt;Production&gt; Meeting") && html.includes("a=1&amp;b=2"), "text and links are escaped");
  ok(/bgcolor="#C9D2F0"[^>]*>.*color:#000C3B[^"]*"[^>]*>Join the meeting/s.test(html), "the button is pale blue with navy text");
  const cancelled = pollEmailHtml({ origin: "x", firstName: "D", label: "Meeting cancelled", line: "Cancelled.", title: "T", rows: [], button: null, footer: "f", tone: "cancelled" });
  ok(cancelled.includes("#FFB4A8") && !cancelled.includes("Join the meeting"), "a cancellation has a red label and no join button");
});
