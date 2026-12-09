import { useEffect, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, H2, Label, SavedLine, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { fromIso, timeLabel } from "@/lib/format";
import { showKey, type CallSheet, type ShowSchedule } from "@/lib/pmShows";

// One call sheet (stage 6): the day's schedule, notes and everyone's call. Send it: the PDF is made on the
// phone (the same layout as the website's: schedule, notes, then calls by time) and the Hub emails each
// person with their own call time, marked UPDATED if it went out before. Needs signal.
const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const longDay = (iso: string) => fromIso(iso.slice(0, 10)).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

function html(show: string, c: CallSheet, updated: boolean) {
  const sched = c.schedule.map((e) => `<tr><td>${esc(e.title)}</td><td>${timeLabel(e.startAt)}</td><td>${timeLabel(e.endAt)}</td><td>${esc(e.location ?? "")}</td></tr>`).join("");
  const calls = c.entries.map((e) => `<tr><td class="b">${esc(e.callTime ?? "TBC")}</td><td>${esc(e.name ?? `All ${e.discipline}`)}</td><td>${esc(e.discipline)}</td><td>${esc(e.role ?? "")}</td><td>${esc(e.notes ?? "")}</td></tr>`).join("");
  return `<html><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:12mm}body{font-family:-apple-system,Helvetica,Arial;color:#0b1a3a;font-size:11px}
.bar{background:#0a1941;color:#fff;padding:10px 14px;font-size:15px;font-weight:700}.upd{display:inline-block;background:#dc2626;color:#fff;font-weight:700;padding:3px 8px;border-radius:3px;margin-top:10px}
h1{font-size:18px;margin:12px 0 2px}.sub{color:#465;margin-bottom:10px}table{width:100%;border-collapse:collapse;margin:8px 0 14px}th{background:#0a1941;color:#fff;text-align:left;padding:5px}td{border-bottom:1px solid #d8dbe3;padding:5px}.b{font-weight:700;width:60px}</style></head><body>
<div class="bar">Call sheet · ${esc(show)}</div>${updated ? '<div class="upd">UPDATED</div>' : ""}
<h1>${esc(longDay(c.date))}</h1><div class="sub">${esc([c.title, c.venue].filter(Boolean).join("  ·  "))}</div>
${sched ? `<table><tr><th>Schedule</th><th>From</th><th>To</th><th>Where</th></tr>${sched}</table>` : ""}
${c.generalNotes?.trim() ? `<b>Notes</b><p>${esc(c.generalNotes.trim()).replace(/\n/g, "<br>")}</p>` : ""}
<table><tr><th>Call</th><th>Name</th><th>Department</th><th>Role</th><th>Notes</th></tr>${calls}</table>
<div style="color:#777;margin-top:10px">Production Solutions Group</div></body></html>`;
}

type Recipients = { to: { name: string; email: string }[]; noEmail: string[]; mailReady: boolean };

export default function CallSheetScreen() {
  const { id, sheetId } = useLocalSearchParams<{ id: string; sheetId: string }>();
  const all = useSaved<CallSheet[]>(showKey(id, "callsheets"), `/api/productions/${id}/call-sheets`);
  const sched = useSaved<ShowSchedule>(showKey(id, "schedule"), `/api/staff-app/shows/${id}/schedule`);
  const c = all.data?.find((x) => String(x.id) === sheetId) ?? null;
  const show = sched.data?.name ?? "Show";
  const [who, setWho] = useState<Recipients | null>(null);
  const [busy, setBusy] = useState<"send" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const updated = !!c?.sentAt;

  useEffect(() => {
    let live = true;
    api<Recipients>(`/api/call-sheets/${sheetId}/send`).then((r) => { if (live) setWho(r); }).catch(() => null);
    return () => { live = false; };
  }, [sheetId]);

  const pdf = async (base64: boolean) => Print.printToFileAsync({ html: html(show, c!, updated), base64, width: 842, height: 595 });

  const send = async () => {
    if (!c) return;
    setBusy("send"); setError(null); setDone(null);
    try {
      const file = await pdf(true);
      if (!file.base64) throw new Error("Couldn't make the PDF on this phone.");
      const r = await api<{ sent: number; failed: { name: string }[]; isUpdate: boolean }>(`/api/call-sheets/${sheetId}/send`, { json: { pdf: file.base64 } });
      setDone(`${r.isUpdate ? "Updated sheet sent" : "Sent"} to ${r.sent} ${r.sent === 1 ? "person" : "people"}.${r.failed.length ? ` Didn't reach: ${r.failed.map((f) => f.name).join(", ")}.` : ""}`);
      all.refresh();
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };
  const share = async () => {
    if (!c) return;
    setBusy("pdf"); setError(null);
    try {
      const { uri } = await pdf(false);
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Call sheet" });
      else setError("This phone can't share files.");
    } catch { setError("Couldn't make the PDF. Try again."); }
    setBusy(null);
  };

  return (
    <>
      <BackHeader title="Call sheet" />
      <Body refreshing={all.loading && !!c} onRefresh={all.refresh}>
        <SavedLine online={all.online} savedAt={all.savedAt} error={all.error} />
        {!c ? <Card><Empty>{all.loading ? "Loading…" : "That call sheet isn't there any more."}</Empty></Card> : (
          <>
            <Card>
              <H2>{longDay(c.date)}</H2>
              {(c.title || c.venue) && <T>{[c.title, c.venue].filter(Boolean).join(" · ")}</T>}
              <Chip tone={c.changedSinceSent ? "warn" : c.sentAt ? "ok" : "plain"}>{c.changedSinceSent ? "Changed since it was sent" : c.sentAt ? "Sent" : "Not sent yet"}</Chip>
            </Card>
            <Label>Send</Label>
            <Card>
              {!who ? <T muted>Checking who it goes to…</T> : (
                <>
                  <T>{who.to.length ? `Goes to ${who.to.length} ${who.to.length === 1 ? "person" : "people"} by email, each with their own call.` : "Nobody on this sheet has an email address."}</T>
                  {who.noEmail.length > 0 && <T small muted>No email, so they won&apos;t get it: {who.noEmail.join(", ")}</T>}
                  {!who.mailReady && <T small danger>Email isn&apos;t set up on this Hub, so it can&apos;t be sent.</T>}
                </>
              )}
              <ErrorText>{error}</ErrorText>
              {done && <T bold>{done}</T>}
              <Button icon="send" label={updated ? "Send the UPDATED sheet" : "Send the call sheet"} onPress={send} busy={busy === "send"} disabled={!who?.to.length || !who.mailReady || !!busy} />
              <Button kind="secondary" icon="share" label="Save or share the PDF" onPress={share} busy={busy === "pdf"} disabled={!!busy} />
            </Card>
            {c.schedule.length > 0 && (
              <>
                <Label>Schedule</Label>
                <Card>{c.schedule.map((e, i) => <T key={i}>{timeLabel(e.startAt)}–{timeLabel(e.endAt)}  {e.title}{e.location ? ` · ${e.location}` : ""}</T>)}</Card>
              </>
            )}
            {!!c.generalNotes?.trim() && <Card><T bold>Notes</T><T>{c.generalNotes.trim()}</T></Card>}
            <Label>{`Calls (${c.entries.length})`}</Label>
            <Card>
              {c.entries.length === 0 ? <T muted>Nobody on this sheet yet.</T> : c.entries.map((e, i) => (
                <View key={e.id} style={{ gap: 1 }}>
                  {i > 0 && <Divider />}
                  <T bold>{e.callTime ?? "TBC"}  {e.name ?? `All ${e.discipline}`}</T>
                  <T small muted>{[e.discipline, e.role, e.notes, e.hasEmail ? null : "no email"].filter(Boolean).join(" · ")}</T>
                </View>
              ))}
            </Card>
          </>
        )}
      </Body>
    </>
  );
}
