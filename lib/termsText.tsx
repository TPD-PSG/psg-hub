// Shows terms wording as typed by an admin: "# " and "## " lines are headings, "- " lines are
// bullets, blank lines split paragraphs. Plain text only (nothing in it is treated as HTML).
import type { CSSProperties } from "react";

export default function TermsText({ body, style }: { body: string; style?: CSSProperties }) {
  const blocks = body.replace(/\r\n/g, "\n").split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
  return (
    <div className="flex flex-col gap-3 text-sm leading-relaxed" style={style}>
      {blocks.map((b, i) => {
        if (b.startsWith("## ")) return <h3 key={i} className="text-base font-bold m-0">{b.slice(3)}</h3>;
        if (b.startsWith("# ")) return <h2 key={i} className="text-lg font-bold m-0">{b.slice(2)}</h2>;
        const lines = b.split("\n");
        if (lines.every(l => /^[-•]\s/.test(l))) return <ul key={i} className="m-0 pl-5 list-disc flex flex-col gap-1">{lines.map((l, k) => <li key={k}>{l.replace(/^[-•]\s/, "")}</li>)}</ul>;
        return <p key={i} className="m-0" style={{ whiteSpace: "pre-wrap" }}>{b}</p>;
      })}
    </div>
  );
}
