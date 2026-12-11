// Privacy notice for the PSG Hub and TWS Hub phone apps (phone apps stage 9, 9 Dec 2026), readable without
// a login: the App Store and Google Play listings link here. The few facts only PSG can give are in FILL
// below and show highlighted until they're filled in.
import Image from "next/image";

export const metadata = { title: "Privacy · PSG Hub and TWS Hub apps" };

// To fill in before the apps go in the stores (docs/APP_PLAN.md, stage 9)
const FILL = {
  company: "Production Solutions Group Limited, a company registered in England and Wales (company number 15942797)",
  address: "Unit 2, Cockshute Industrial Estate, Stoke on Trent, ST4 7AW",
  contact: "hello@production-solutions.group", // as in the Hub's terms (section 13)
  keep: "we keep job records (such as sign-offs, comments and timesheets) for at least 3 years, and longer where we need to for legal, accounting or contract reasons", // as in the Hub's terms (section 9)
  hosting: "Railway, on servers in the EU (Amsterdam, Netherlands)", // the Hub's Railway region (EU West, europe-west4), moved 11 Dec 2026
  updated: "10 December 2026",
};

const blank = (v: string, what: string) => v || <mark style={{ background: "#fde68a", color: "#000", padding: "0 4px" }}>[{what}]</mark>;

export default function PrivacyPage() {
  const h2 = "text-lg font-semibold mt-6 mb-2";
  return (
    <div className="min-h-screen flex flex-col items-center px-4 py-10" style={{ backgroundColor: "#0a193d", color: "#fff" }}>
      <div className="w-full max-w-2xl flex flex-col gap-5">
        <div className="flex justify-center"><div className="bg-white rounded px-3 py-2"><Image src="/psg-logo.png" alt="Production Solutions Group" width={80} height={52} className="object-contain" /></div></div>
        <h1 className="text-2xl font-bold m-0 text-center">Privacy: the PSG Hub and TWS Hub apps</h1>
        <p className="text-xs m-0 text-center" style={{ color: "rgba(255,255,255,0.6)" }}>Last updated {FILL.updated}</p>
        <section className="rounded p-5 text-sm leading-relaxed" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.15)" }}>
          <p>The PSG Hub and TWS Hub apps are for the staff, crew and freelancers of Production Solutions Group and The Workshop. They are the phone side of the PSG Hub, our own system for running shows, crew bookings and builds. This notice says what the apps collect, why, and what you can do about it.</p>
          <p className="mt-3">The apps are run by {blank(FILL.company, "company name and number")}, {blank(FILL.address, "registered office address")}. For anything about your data, email {blank(FILL.contact, "privacy contact email")}.</p>

          <h2 className={h2}>What the apps collect</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li><b>Who you are:</b> your name, email address and phone number, as held in the Hub. You sign in with a code sent to your email.</li>
            <li><b>Your work:</b> the shifts, shows and builds you&apos;re booked on, your answers to offers, your availability, the times you clock in and out, the days you work, and the tasks, checks and pieces you mark done.</li>
            <li><b>Where you are, when you clock in or out:</b> only at that moment, only while the app is open, and only if you allow it. You can still clock in if you say no. The apps never follow your location in the background.</li>
            <li><b>Photos and files you add:</b> receipts, supplier invoices, certificates, tickets, build photos and incident photos. The camera is also used to scan kit barcodes and scenery labels; those scans aren&apos;t kept as photos.</li>
            <li><b>Money matters:</b> your bank details and insurance, if you enter them (crew and freelancers, so you can be paid), your expenses, and your invoices.</li>
            <li><b>Signatures:</b> when you sign a toolbox talk, a document or a machine induction.</li>
            <li><b>Your phone:</b> its name and type (iPhone or Android), when it was last used, and a push notification token so the Hub can send you notifications.</li>
          </ul>

          <h2 className={h2}>Why</h2>
          <p>To book and pay crew and freelancers, run shows and builds safely, keep the records the law asks of us (such as health and safety, working time and tax), and tell you about your work. We use it because it&apos;s needed for your contract with us or for our legal duties, and, for things like notifications and location at clock-in, because you chose to allow them.</p>

          <h2 className={h2}>What we don&apos;t do</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>No advertising, and no tracking across other apps or websites.</li>
            <li>We don&apos;t sell your data.</li>
            <li>Face ID or fingerprint unlock happens on your phone; the apps never see your face or fingerprint.</li>
          </ul>

          <h2 className={h2}>Who else sees it</h2>
          <p>Only the people at PSG and The Workshop whose job needs it, with the same access rules as the Hub website: for example the production manager of a show you&apos;re crewing, or Finance for your bank details. We use service providers to run the Hub: hosting ({blank(FILL.hosting, "where the data is kept")}), email, and Apple&apos;s and Google&apos;s push notification services (through Expo). They only handle the data to provide that service.</p>

          <h2 className={h2}>On your phone</h2>
          <p>So the apps work with no signal, they keep a copy of what you last saw, and anything you do offline waits on the phone until it can be sent. Signing out removes it all from the phone, and you can sign a lost phone out from another one (Me › This phone) or ask the office to.</p>

          <h2 className={h2}>How long we keep it</h2>
          <p>Your details are kept while you work with us. After that, {blank(FILL.keep, "how long records are kept after that")}. Location at clock-in is kept with that day&apos;s times.</p>

          <h2 className={h2}>Your rights</h2>
          <p>Under UK data protection law you can ask for a copy of your data, ask us to correct it, or in some cases to delete it or stop using it. Email {blank(FILL.contact, "privacy contact email")}. If you&apos;re unhappy with how we handle it, you can complain to the Information Commissioner&apos;s Office (ico.org.uk).</p>
        </section>
      </div>
    </div>
  );
}
