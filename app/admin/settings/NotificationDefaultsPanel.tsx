"use client";
// Hub Settings → Notifications (1 Dec 2026): the Hub's default for each kind of notification (in the
// Hub, by email, WhatsApp, Teams) and which are locked on in the Hub. A changed default only applies to
// people added afterwards; everyone already in the Hub keeps what they have.
import { useState } from "react";

type Row = { key: string; label: string; area: string; audience: "staff" | "client"; hub: boolean; email: boolean; whatsapp: boolean; teams: boolean; locked: boolean };
export type DefaultsData = { kinds: Row[] };

export default function NotificationDefaultsPanel({ initial }: { initial: DefaultsData | null }) {
  const [rows, setRows] = useState<Row[]>(initial?.kinds ?? []);
  const [saved, setSaved] = useState<Row[]>(initial?.kinds ?? []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!initial) return null;
  const muted = { color: "var(--psg-muted)" };
  const changed = rows.filter(r => { const s = saved.find(x => x.key === r.key)!; return (["hub", "email", "whatsapp", "teams", "locked"] as const).some(c => r[c] !== s[c]); });

  async function save() {
    setBusy(true); setMsg(null);
    const defaults = Object.fromEntries(changed.map(r => [r.key, { hub: r.hub, email: r.email, whatsapp: r.whatsapp, teams: r.teams, locked: r.locked }]));
    let res: Response;
    try {
      res = await fetch("/api/admin/notification-defaults", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ defaults }) });
    } catch {
      setBusy(false);
      return setMsg({ ok: false, text: "Couldn't reach the Hub. Check your connection and try again." });
    }
    const d = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok || !d) { setMsg({ ok: false, text: d?.error ?? "Couldn't save" }); return; }
    setRows(d.kinds); setSaved(d.kinds);
    setMsg({ ok: true, text: d.kept?.length ? "Saved. Everyone already in the Hub keeps what they had; the new defaults apply to people added from now on." : "Saved" });
  }

  const areas = [...new Set(rows.map(r => r.area))];
  return (
    <div className="rounded-xl border p-6 space-y-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      <div>
        <h2 className="font-semibold text-white">Notifications</h2>
        <p className="text-sm mt-1" style={muted}>
          The defaults for how people are told about each thing. Everyone can change their own in My notifications → Settings.
          Changing a default here only affects people added from now on: everyone already in the Hub keeps what they have.
          <strong className="text-white"> Locked</strong> keeps a notification on in the Hub for everyone, whatever they&apos;ve chosen.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs" style={muted}>
              <th scope="col" className="text-left font-medium py-2 pr-2">Notification</th>
              <th scope="col" className="font-medium px-2 py-2">In the Hub</th>
              <th scope="col" className="font-medium px-2 py-2">Email</th>
              <th scope="col" className="font-medium px-2 py-2">WhatsApp</th>
              <th scope="col" className="font-medium px-2 py-2">Teams</th>
              <th scope="col" className="font-medium px-2 py-2">Locked</th>
            </tr>
          </thead>
          {areas.map(area => (
            <tbody key={area}>
              <tr><th colSpan={6} scope="colgroup" className="text-left text-xs uppercase tracking-wide pt-3 pb-1" style={muted}>{area}{rows.find(r => r.area === area)?.audience === "client" ? " (client and designer logins)" : ""}</th></tr>
              {rows.filter(r => r.area === area).map(r => (
                <tr key={r.key} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <th scope="row" className="text-left font-normal text-white py-2 pr-2">{r.label}</th>
                  {(["hub", "email", "whatsapp", "teams", "locked"] as const).map(c => (
                    <td key={c} className="text-center px-2">
                      <input type="checkbox" aria-label={`${r.label}: ${c === "hub" ? "in the Hub" : c}`} checked={r[c]} disabled={busy}
                        onChange={e => setRows(v => v.map(x => x.key === r.key ? { ...x, [c]: e.target.checked, ...(c === "locked" && e.target.checked ? { hub: true } : {}) } : x))} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        <button disabled={busy || !changed.length} onClick={save} className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90 disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>
          {changed.length ? `Save ${changed.length} change${changed.length === 1 ? "" : "s"}` : "Save defaults"}
        </button>
        {changed.length > 0 && <button disabled={busy} onClick={() => setRows(saved)} className="text-sm" style={muted}>Undo</button>}
      </div>
      {msg && <p role="status" className="text-sm" style={{ color: msg.ok ? "#4ade80" : "#f87171" }}>{msg.text}</p>}
    </div>
  );
}
