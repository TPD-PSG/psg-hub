import { run } from "./lib.mjs";

// "A show report came in" notification (5 Dec 2026): the title and summary the show's team gets in
// the Hub, by email, WhatsApp or Teams. Nothing here calls Claude or sends anything.
export default () => run("show-report-alert", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { reportAlert, noteSections } = await import("../lib/showReportAlertCore.ts");
  const { NOTIFY_KINDS } = await import("../lib/notifyKinds.ts");
  const { templateParams } = await import("../lib/whatsappRules.ts");
  const { hubCard } = await import("../lib/teamsRules.ts");

  const notes = `**Timings**
House open: 18:55  FOH clearance: 19:30
Act 1: 19:32 – 20:35 (63m)

**General**
Good show. Ella covered Aurora.

**Technical – Sound**
Mic 4 crackled in Act 2, swapped at interval.

**Health & Safety / Incidents**
Audience member fainted in row F, St John's attended.`;
  const a = reportAlert("Sleeping Beauty", { id: 42, reportDate: "2026-12-04T19:30:00Z", venue: "Harrow Arts Centre", performance: "Evening", performanceNumber: 3, attendance: 412, houseCapacity: 500, runningTime: "2:24", playingTime: "2:03", notes }, 7);

  ok(a.title === "Sleeping Beauty: show report, Fri 4 Dec" && a.title.length <= 60, "the title names the show and the day, short enough for WhatsApp");
  const lines = a.body.split("\n");
  ok(lines[0] === "Harrow Arts Centre", "the venue comes first, under the show and date");
  ok(lines[1] === "Show 3, Evening, House 412/500 (82%), running 2:24, playing 2:03.", "then the show number, house and times");
  ok(lines[2].startsWith("Health & Safety / Incidents: Audience member fainted") && lines[3].startsWith("General: Good show"), "health & safety comes first, then general notes");
  ok(!a.body.includes("House open") && a.body.includes("Technical – Sound: Mic 4"), "timings are left out (they're in the first line); other departments follow");
  ok(a.link === "/productions/7?section=reports&report=42", "it links to that report on the show's Reports tab");
  ok(noteSections("").length === 0 && reportAlert("X", { id: 1, reportDate: "2026-12-04" }, 1).body === "No notes in the report.", "an empty report still says so");

  const kind = NOTIFY_KINDS.find(k => k.key === "show_report");
  ok(kind && kind.audience === "staff" && kind.needs?.module === "productions" && !kind.hub && !kind.email && !kind.whatsapp && !kind.teams, "it's a choice each person turns on (off everywhere to start)");

  const [waTitle, waText] = templateParams(a.title, a.body, a.link, "https://hub.example.test");
  ok(waTitle === a.title && waText.includes("House 412/500") && waText.includes("fainted") && waText.endsWith("/productions/7?section=reports&report=42"), "the WhatsApp message keeps the numbers and the safety note, with the link");
  const card = hubCard(a, "https://hub.example.test");
  const text = card.body.find(b => b.text?.startsWith("Harrow Arts Centre")).text;
  ok(text.includes("(63m)") === false && text.includes("\n\nHealth & Safety"), "the Teams card keeps each section on its own line");
});
