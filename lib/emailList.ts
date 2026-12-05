// "Copy emails" on a production's Contacts (5 Dec 2026): everyone's addresses, ready to paste into
// the To line in Outlook or Gmail. Each person once, with their name, separated by semicolons.
// Alias-free so tests can import it.
export function emailList(people: { name?: string | null; email?: string | null }[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of people) {
    const email = (p.email ?? "").trim();
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || seen.has(email.toLowerCase())) continue;
    seen.add(email.toLowerCase());
    const name = (p.name ?? "").replace(/["<>;,]/g, "").replace(/\s+/g, " ").trim();
    out.push(name ? `"${name}" <${email}>` : email);
  }
  return { text: out.join("; "), count: out.length };
}

/** Copy text, falling back to a hidden text box where the clipboard isn't allowed. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  try {
    const t = document.createElement("textarea");
    t.value = text; t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.appendChild(t); t.select();
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  } catch { return false; }
}
