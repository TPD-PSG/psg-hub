import { run } from "./lib.mjs";

// Branded applicant emails (13 Dec 2026): every email from recruitment@ wears its company's look,
// PSG navy with the PSG logo or TWS paper and brass with the TWS logo, and links can be clicked.
export default () => run("recruitment-email", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const E = await import("../lib/recruitmentEmailCore.ts");
  const fs = await import("node:fs");

  ok(E.brandFor("TWS") === "TWS" && E.brandFor("The Workshop Stoke") === "TWS", "TWS by code or name");
  ok(E.brandFor("PSG") === "PSG" && E.brandFor("Production Solutions Group") === "PSG", "PSG by code or name");

  const body = "Hello <Sam>,\n\nYour offer: https://hub.example.test/offer/abc.\n\nBest wishes,\nThe Workshop Stoke";
  const tws = E.applicantEmailHtml({ brand: "TWS", company: "The Workshop Stoke", origin: "https://hub.example.test/", title: "Your offer", body });
  const psg = E.applicantEmailHtml({ brand: "PSG", company: "Production Solutions Group", origin: "https://hub.example.test", title: "Your offer", body });
  ok(tws.includes("https://hub.example.test/email/tws-logo.png") && !tws.includes("psg-white.png"), "TWS email has the TWS logo, no double slash");
  ok(psg.includes("https://hub.example.test/email/psg-white.png") && !psg.includes("tws-logo.png"), "PSG email has the PSG logo");
  ok(tws.includes("#C49A6C") && psg.includes("#000C3B"), "each in its own colours");
  ok(tws.includes("THE WORKSHOP STOKE · CAREERS") && tws.includes("The Workshop Stoke Limited · Unit 2"), "TWS label and address");
  ok(tws.includes("&lt;Sam&gt;") && !tws.includes("<Sam>"), "text is escaped");
  ok(tws.includes('<a href="https://hub.example.test/offer/abc"') && tws.includes("abc</a>."), "links clickable, full stop left outside");
  ok(tws.includes("Best wishes,<br>The Workshop Stoke"), "line breaks kept");
  ok(/color-scheme" content="light"/.test(tws) && /light dark/.test(psg), "TWS stays light; PSG pinned for dark mode");

  for (const f of ["psg-white.png", "tws-logo.png"]) ok(fs.existsSync(`public/email/${f}`), `${f} is there to attach`);
  const mail = fs.readFileSync("lib/recruitmentMail.ts", "utf8"), careers = fs.readFileSync("lib/recruitmentCareers.ts", "utf8");
  ok(/applicantEmailHtml\(\{ brand: brandFor\(fromName\)/.test(mail), "every applicant email uses the branded layout");
  ok(/applicantEmailHtml\(\{ brand: brandFor\(company\)/.test(careers), "the thank-you email uses it too");
  ok(/\.test\$\/i\.test\(to\)/.test(mail) && /\.test\$\/i\.test\(to\)/.test(careers), "still never emails .test addresses");
});
