// Replacing TeamTrack, stage 1c: the confirm link in the sign-up email. Confirms on opening (no login).
import { confirmSignup } from "@/lib/crewSignup";
import { page, card, logo, link, okBox, errorBox, brandFonts } from "../../publicStyle";

export const metadata = { title: "Confirm · Production Solutions Group" };
export const dynamic = "force-dynamic";

const WORDS = {
  confirmed: { ok: true, text: "Thanks, that's confirmed. Someone from the team will look at your details and be in touch." },
  already: { ok: true, text: "You've already confirmed. Someone from the team will be in touch." },
  expired: { ok: false, text: "This link has run out. Please fill in the form again." },
  missing: { ok: false, text: "This link isn't working. Please fill in the form again." },
} as const;

export default async function ConfirmPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await confirmSignup(token) : "missing";
  const w = WORDS[r];
  return (
    <main style={page} className={brandFonts}>
      <div style={card}>
        <img src="/psg-logo.png" alt="Production Solutions Group" style={logo} />
        <div role="status" style={w.ok ? okBox : errorBox}>{w.text}</div>
        {!w.ok && <a href="/join-crew" style={link}>Go to the form</a>}
      </div>
    </main>
  );
}
