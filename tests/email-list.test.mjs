import { run } from "./lib.mjs";

// "Copy emails" on a production's Contacts (5 Dec 2026). Nothing is sent.
export default () => run("email-list", async ({ results }) => {
  const ok = (c, l) => results.push(`${c ? "PASS" : "FAIL"}  ${l}`);
  const { emailList } = await import("../lib/emailList.ts");
  const r = emailList([
    { name: "Dana Lee", email: "dana@example.test" },
    { name: "Sam", email: " SAM@example.test " },
    { name: "Sam again", email: "sam@example.test" },
    { name: "No email", email: null },
    { name: "Broken", email: "not-an-email" },
    { name: null, email: "office@example.test" },
    { name: 'Jo "JJ" <Smith>; Ltd', email: "jo@example.test" },
  ]);
  ok(r.count === 4, "each address once; blanks and broken ones left out");
  ok(r.text.startsWith('"Dana Lee" <dana@example.test>; "Sam" <SAM@example.test>'), "names kept, separated by semicolons for Outlook");
  ok(r.text.includes("; office@example.test;"), "an address with no name goes in on its own");
  ok(r.text.endsWith('"Jo JJ Smith Ltd" <jo@example.test>'), "quotes, brackets and semicolons in names can't break the list");
  ok(emailList([]).count === 0 && emailList([]).text === "", "no one: nothing to copy");
});
