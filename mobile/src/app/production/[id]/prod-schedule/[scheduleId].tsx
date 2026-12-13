import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, H2, Label, SavedLine, T, Toggle } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { fromIso, isoDay, whenLabel } from "@/lib/format";
import { theme as t } from "@/lib/theme";
import { showKey, type ProdSchedule, type ProdScheduleDay, type ScheduleColumn } from "@/lib/pmShows";

// One production schedule on the phone (13 Dec 2026, replacing call sheets). Read it day by day: times,
// what's happening, crew coming on (+2) or going (-1) by role, notes, and people on and hours for the
// day. Change it on the website. Send it: the PDF is made on the phone (a page per day, laid out like
// the website's) and the Hub emails it to the people ticked, as the next version if it changed.
const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const longDay = (iso: string) => fromIso(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const chipDay = (iso: string) => fromIso(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const change = (n: number) => (n > 0 ? `+${n}` : String(n));
const sameAsVenue = (s: ProdSchedule) => !!s.venue && s.name.trim().toLowerCase() === s.venue.trim().toLowerCase();

/** The roles every PDF page shows: any with a number on any day (as the website's PDF). */
function usedColumns(s: ProdSchedule): ScheduleColumn[] {
  const used = new Set(s.days.flatMap((d) => (d.noCalls ? [] : d.rows.flatMap((r) => Object.keys(r.counts)))));
  return s.columns.filter((c) => used.has(c.id));
}

function html(s: ProdSchedule, version: number) {
  const cols = usedColumns(s);
  const groups: { group: string; n: number }[] = [];
  for (const c of cols) { const g = groups[groups.length - 1]; if (g?.group === c.group) g.n++; else groups.push({ group: c.group, n: 1 }); }
  const notes = (s.headerNotes ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  const head = `<div class="bar">Production schedule · ${esc(s.show)}</div>
<div class="sub">${esc([sameAsVenue(s) ? null : s.name, s.venue, `Version ${version}`, s.managerName ? `PM: ${s.managerName}` : null].filter(Boolean).join("  ·  "))}</div>
${notes.length ? `<ul class="notes">${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}`;
  const pages = s.days.map((d) => {
    const title = `<h1>${esc(longDay(d.date))}${d.label ? ` · ${esc(d.label)}` : ""}</h1>`;
    if (d.noCalls) return `<section>${head}${title}<p class="none">No calls</p>${d.extra ? `<p>${esc(d.extra)}</p>` : ""}</section>`;
    const thead = `<tr><th rowspan="2">Time</th><th rowspan="2">Action</th>${groups.map((g) => `<th colspan="${g.n}" class="c">${esc(g.group)}</th>`).join("")}<th rowspan="2">Notes</th></tr>
<tr>${cols.map((c) => `<th class="c">${esc(c.label)}</th>`).join("")}</tr>`;
    const rows = d.rows.map((r) => `<tr><td class="b">${esc(r.time ?? "")}</td><td>${esc(r.action)}</td>${cols.map((c) => `<td class="c">${r.counts[c.id] ? change(r.counts[c.id]) : ""}</td>`).join("")}<td>${esc(r.note)}</td></tr>`).join("");
    return `<section>${head}${title}<table>${thead}${rows}</table>${d.extra ? `<p>${esc(d.extra)}</p>` : ""}</section>`;
  }).join("");
  return `<html><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:10mm}body{font-family:-apple-system,Helvetica,Arial;color:#0b1a3a;font-size:10px}
section{page-break-after:always}section:last-child{page-break-after:auto}.bar{background:#0a1941;color:#fff;padding:9px 12px;font-size:14px;font-weight:700}
.sub{color:#465;margin:6px 0}.notes{margin:4px 0 8px 14px;padding:0;color:#465;font-size:9px}h1{font-size:15px;margin:8px 0 4px}.none{font-weight:700;font-size:13px}
table{width:100%;border-collapse:collapse}th{background:#0a1941;color:#fff;text-align:left;padding:4px;font-size:9px}td{border-bottom:1px solid #d8dbe3;padding:4px;vertical-align:top}
.c{text-align:center}.b{font-weight:700;width:44px}</style></head><body>${pages || `<section>${head}<p>No days on this schedule.</p></section>`}</body></html>`;
}

type People = { version: number; mailReady: boolean; people: { key: string; name: string; group: string; hasEmail: boolean; ticked: boolean }[]; extra: string[] };

export default function ProductionScheduleScreen() {
  const { id, scheduleId } = useLocalSearchParams<{ id: string; scheduleId: string }>();
  const q = useSaved<ProdSchedule>(showKey(id, `prod-schedule-${scheduleId}`), `/api/staff-app/shows/${id}/production-schedules/${scheduleId}`);
  const s = q.data;
  const today = isoDay(new Date());
  const [pick, setPick] = useState<string | null>(null);
  const day: ProdScheduleDay | null = useMemo(() => {
    if (!s?.days.length) return null;
    return s.days.find((d) => d.date === pick) ?? s.days.find((d) => d.date >= today) ?? s.days[s.days.length - 1];
  }, [s, pick, today]);
  const label = (cid: string) => s?.columns.find((c) => c.id === cid)?.label ?? "?";

  // Who it goes to (PSG staff only): as on the website, ticked if they had the last one
  const [who, setWho] = useState<People | null>(null);
  const [whoError, setWhoError] = useState<string | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<"send" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const loadWho = () => api<People>(`/api/production-schedules/${scheduleId}/send`)
    .then((r) => { setWho(r); setTicked(new Set(r.people.filter((p) => p.ticked).map((p) => p.key))); setWhoError(null); })
    .catch((e) => setWhoError(errorText(e)));
  useEffect(() => { loadWho(); }, [scheduleId]); // eslint-disable-line react-hooks/exhaustive-deps

  const pdf = async (base64: boolean, version: number) => Print.printToFileAsync({ html: html(s!, version), base64, width: 842, height: 595 });
  const send = async () => {
    if (!s || !who) return;
    setBusy("send"); setError(null); setDone(null);
    try {
      const file = await pdf(true, who.version);
      if (!file.base64) throw new Error("Couldn't make the PDF on this phone.");
      const r = await api<{ sent: number; failed: { name: string }[]; version: number }>(`/api/production-schedules/${scheduleId}/send`, {
        json: { pdf: file.base64, version: who.version, to: [...ticked], extra: [], message },
      });
      setDone(`Version ${r.version} sent to ${r.sent} ${r.sent === 1 ? "person" : "people"}.${r.failed.length ? ` Didn't reach: ${r.failed.map((f) => f.name).join(", ")}.` : ""}`);
      setMessage("");
      q.refresh(); loadWho();
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };
  const share = async () => {
    if (!s) return;
    setBusy("pdf"); setError(null);
    try {
      const { uri } = await pdf(false, s.version);
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Production schedule" });
      else setError("This phone can't share files.");
    } catch { setError("Couldn't make the PDF. Try again."); }
    setBusy(null);
  };
  const toggle = (key: string, on: boolean) => setTicked((old) => { const n = new Set(old); if (on) n.add(key); else n.delete(key); return n; });
  const groups = who ? [...new Set(who.people.map((p) => p.group))] : [];

  return (
    <>
      <BackHeader title="Production schedule" />
      <Body refreshing={q.loading && !!s} onRefresh={q.refresh}>
        <SavedLine online={q.online} savedAt={q.savedAt} error={q.error} />
        {!s ? <Card><Empty>{q.loading ? "Loading…" : "That schedule isn't there any more."}</Empty></Card> : (
          <>
            <Card>
              <H2>{s.name}</H2>
              <T>{[sameAsVenue(s) ? null : s.venue, `Version ${s.version}`, s.managerName ? `PM ${s.managerName}` : null].filter(Boolean).join(" · ")}</T>
              <Chip tone={s.changedSinceSent ? "warn" : s.sentAt ? "ok" : "plain"}>{s.changedSinceSent ? "Changed since it was sent" : s.sentAt ? "Sent" : "Not sent yet"}</Chip>
              {s.lastSend && <T small muted>{`Version ${s.lastSend.version} sent ${whenLabel(s.lastSend.sentAt)}${s.lastSend.by ? ` by ${s.lastSend.by}` : ""} to ${s.lastSend.count}`}</T>}
            </Card>

            {s.days.length === 0 ? <Card><Empty>No days on this schedule yet. Add them on the website.</Empty></Card> : (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {s.days.map((d) => {
                    const on = d.date === day?.date;
                    return (
                      <Pressable key={d.id} onPress={() => setPick(d.date)} accessibilityRole="button" accessibilityState={{ selected: on }}
                        style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: "center", borderWidth: 1, borderColor: on ? t.primary : t.border, backgroundColor: on ? t.primary : t.panel }}>
                        <Text style={{ color: on ? t.onPrimary : t.text, fontWeight: on ? "700" : "500" }}>{chipDay(d.date)}{d.date === today ? " · today" : ""}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                {day && (
                  <Card>
                    <H2>{longDay(day.date)}</H2>
                    {!!day.label && <T bold>{day.label}</T>}
                    {day.noCalls ? <T>No calls</T> : day.rows.length === 0 ? <T muted>Nothing on this day yet.</T> : day.rows.map((r, i) => (
                      <View key={r.id} style={{ gap: 2 }}>
                        {i > 0 && <Divider />}
                        <T bold>{r.time ? `${r.time}  ` : ""}{r.action || " "}</T>
                        {Object.keys(r.counts).length > 0 && <T small>{Object.entries(r.counts).map(([k, n]) => `${change(n)} ${label(k)}`).join(" · ")}</T>}
                        {!!r.note && <T small muted>{r.note}</T>}
                      </View>
                    ))}
                    {!!day.extra && <><Divider /><T>{day.extra}</T></>}
                    {day.totals && day.totals.peak > 0 && (
                      <>
                        <Divider />
                        <T bold>{`${day.totals.peak} people at most · ${day.totals.hours} hours${day.totals.start ? ` · ${day.totals.start}${day.totals.end ? `–${day.totals.end}` : ""}` : ""}`}</T>
                        <T small muted>{day.totals.roles.map((r) => `${label(r.id)} ${r.peak} (${r.hours}h)`).join(" · ")}</T>
                      </>
                    )}
                  </Card>
                )}
              </>
            )}

            {!!s.headerNotes?.trim() && (
              <>
                <Label>Notes on every page</Label>
                <Card>{s.headerNotes.split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => <T key={i} small>{`• ${l}`}</T>)}</Card>
              </>
            )}

            <Label>Send</Label>
            <Card>
              {whoError ? <T muted>{whoError}</T> : !who ? <T muted>Checking who it can go to…</T> : (
                <>
                  <T>{`Goes out as version ${who.version}${who.version > s.version ? " (changed since the last send)" : ""}, with the whole schedule as a PDF.`}</T>
                  {groups.map((g) => (
                    <View key={g} style={{ gap: 2 }}>
                      <T bold small>{g}</T>
                      {who.people.filter((p) => p.group === g).map((p) => (
                        <Toggle key={p.key} label={p.name} sub={p.hasEmail ? undefined : "No email address"} value={ticked.has(p.key)} disabled={!p.hasEmail} onChange={(v) => toggle(p.key, v)} />
                      ))}
                    </View>
                  ))}
                  {who.people.length === 0 && <T muted>Nobody on the show yet. Add the team, crew or contacts on the website.</T>}
                  <Field label="Message (optional)" value={message} onChangeText={setMessage} multiline maxLength={2000} />
                  {!who.mailReady && <T small danger>Email isn&apos;t set up on this Hub, so it can&apos;t be sent.</T>}
                </>
              )}
              <ErrorText>{error}</ErrorText>
              {done && <T bold>{done}</T>}
              <Button icon="send" label={`Send version ${who?.version ?? s.version}${ticked.size ? ` to ${ticked.size}` : ""}`} onPress={send} busy={busy === "send"} disabled={!who?.mailReady || !ticked.size || !!busy || !s.days.length} />
              <Button kind="secondary" icon="share" label="Save or share the PDF" onPress={share} busy={busy === "pdf"} disabled={!!busy} />
            </Card>
          </>
        )}
      </Body>
    </>
  );
}
