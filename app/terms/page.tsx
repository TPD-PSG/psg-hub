// The current terms and conditions, readable without a login (the invite page links here).
import Image from "next/image";
import { currentTerms } from "@/lib/terms";
import TermsText from "@/lib/termsText";

export const dynamic = "force-dynamic";
export const metadata = { title: "Terms and conditions · PSG Hub" };

export default async function TermsPage() {
  const t = await currentTerms();
  return (
    <div className="min-h-screen flex flex-col items-center px-4 py-10" style={{ backgroundColor: "#0a193d", color: "#fff" }}>
      <div className="w-full max-w-2xl flex flex-col gap-5">
        <div className="flex justify-center"><div className="bg-white rounded px-3 py-2"><Image src="/psg-logo.png" alt="Production Solutions Group" width={80} height={52} className="object-contain" /></div></div>
        <h1 className="text-2xl font-bold m-0 text-center">{t?.title ?? "Terms and conditions"}</h1>
        {t ? <>
          <p className="text-xs m-0 text-center" style={{ color: "rgba(255,255,255,0.6)" }}>Version {t.version} · {t.publishedAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</p>
          <section className="rounded p-5" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.15)" }}><TermsText body={t.body} /></section>
        </> : <p className="text-sm text-center m-0" style={{ color: "rgba(255,255,255,0.65)" }}>There are no terms and conditions yet.</p>}
      </div>
    </div>
  );
}
