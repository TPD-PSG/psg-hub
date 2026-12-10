// Group H&S stage 2 (10 Dec 2026): a version of the Health and Safety Policy as text: the three
// sections, who is responsible and the site arrangements (as they were when it was issued), and who
// signed it. Used in the Hub and on the public page crew read it from (light).
import { SECTIONS, type PolicySnapshot } from "@/lib/hsPolicyCore";

export type PolicyForText = {
  number: number; statement: string | null; generalPolicy: string | null; arrangementsText: string | null;
  issuedAt: string | Date | null; reviewDue: string | Date | null; signedName: string | null; signedRole: string | null;
  snapshot: PolicySnapshot | null; fileName?: string | null; current?: boolean;
};
const day = (d: string | Date | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "");

export default function PolicyText({ policy: p, light = false, live }: { policy: PolicyForText; light?: boolean; live?: Omit<PolicySnapshot, never> | null }) {
  const muted = light ? "#5f626a" : "var(--psg-muted)";
  const ink = light ? "#1a1d21" : "#fff";
  const line = light ? "#dfe2e7" : "var(--psg-card-border)";
  const t = p.snapshot ?? live ?? null;
  const th: React.CSSProperties = { textAlign: "left", fontSize: 12, color: muted, fontWeight: 700, padding: "6px 8px 6px 0" };
  const td: React.CSSProperties = { padding: "7px 8px 7px 0", borderTop: `1px solid ${line}`, verticalAlign: "top" };
  return (
    <article style={{ color: ink }}>
      <h1 style={{ fontSize: 24, margin: "6px 0 4px" }}>Health and Safety Policy</h1>
      <p style={{ margin: 0, color: muted, fontSize: 14 }}>
        Version {p.number}{p.issuedAt ? ` · issued ${day(p.issuedAt)}` : " · draft"}{p.signedName ? ` · signed ${p.signedName}${p.signedRole ? `, ${p.signedRole}` : ""}` : ""}{p.reviewDue ? ` · review by ${day(p.reviewDue)}` : ""}
      </p>
      {p.current === false && <p role="note" style={{ margin: "8px 0 0", fontWeight: 700, color: light ? "#9a3412" : "#F2C46B" }}>This version has been replaced by a newer one.</p>}
      {!p.statement && !p.generalPolicy && !p.arrangementsText && p.fileName && <p style={{ color: muted }}>This version is a document written outside the Hub: ask PSG for a copy.</p>}
      {SECTIONS.map((s, i) => {
        const body = p[s.key];
        if (!body) return null;
        return (
          <section key={s.key} style={{ marginTop: 20 }}>
            <h2 style={{ fontSize: 17, margin: "0 0 6px" }}>{i + 1} · {s.title}</h2>
            {body.split(/\n{2,}/).map((para, j) => <p key={j} style={{ margin: "0 0 10px", whiteSpace: "pre-wrap", lineHeight: 1.55 }}>{para}</p>)}
            {s.key === "arrangementsText" && t && <Tables t={t} th={th} td={td} muted={muted} />}
          </section>
        );
      })}
      {!p.arrangementsText && t && (p.statement || p.generalPolicy) && <section style={{ marginTop: 20 }}><Tables t={t} th={th} td={td} muted={muted} /></section>}
    </article>
  );
}

function Tables({ t, th, td, muted }: { t: PolicySnapshot; th: React.CSSProperties; td: React.CSSProperties; muted: string }) {
  return (
    <>
      <h3 style={{ fontSize: 15, margin: "14px 0 4px" }}>Organisation: who is responsible</h3>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead><tr><th style={th}>Role</th><th style={th}>Who</th><th style={th}>Covers</th></tr></thead>
          <tbody>{t.roles.map((r, i) => <tr key={i}><td style={td}>{r.title}</td><td style={{ ...td, color: r.who ? undefined : muted }}>{r.who || "Not named yet"}</td><td style={td}>{r.covers ?? ""}</td></tr>)}</tbody>
        </table>
      </div>
      {t.arrangements.length > 0 && t.sites.length > 0 && (
        <>
          <h3 style={{ fontSize: 15, margin: "14px 0 4px" }}>Arrangements by site</h3>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead><tr><th style={th}>Arrangement</th>{t.sites.map(s => <th key={s.id} style={th}>{s.name}</th>)}</tr></thead>
              <tbody>{t.arrangements.map((a, i) => <tr key={i}><td style={td}>{a.label}</td>{t.sites.map(s => <td key={s.id} style={{ ...td, color: a.values[String(s.id)] ? undefined : muted }}>{a.values[String(s.id)] || "—"}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
