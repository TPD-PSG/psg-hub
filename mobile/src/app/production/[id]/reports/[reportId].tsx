import { useState } from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Empty, ErrorText, H2, Label, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { api, errorText } from "@/lib/api";
import { openHubFile } from "@/lib/staff";
import { day } from "@/lib/crew";
import { flagsOf, houseLine, reportsKey, sectionsOf, type ShowReport } from "@/lib/showReports";

// One show report (stage 7m): the numbers, then each section the Hub's reader pulled out of it, flagged
// ones marked; tap the flag to flag or clear a section (as on the website). Open the original opens the
// PDF or Word file as it came in. Read from the saved list, so it works with no signal.
export default function ShowReportView() {
  const { id, reportId } = useLocalSearchParams<{ id: string; reportId: string }>();
  const s = useSaved<ShowReport[]>(reportsKey(id), `/api/productions/${id}/show-reports`);
  const r = s.data?.find((x) => String(x.id) === reportId) ?? null;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const flag = async (heading: string) => {
    if (!r) return;
    const now = flagsOf(r);
    const next = now.includes(heading) ? now.filter((f) => f !== heading) : [...now, heading];
    setBusy(heading); setError(null);
    try {
      const out = await api<{ flags: string[] }>(`/api/show-reports/${r.id}/flags`, { method: "PATCH", json: { flags: next } });
      s.set((s.data ?? []).map((x) => (x.id === r.id ? { ...x, flags: JSON.stringify(out.flags) } : x)));
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };
  const open = async () => {
    if (!r) return;
    setError(null);
    try { await openHubFile(`/api/show-reports/${r.id}/pdf`, `report-${r.id}`, r.emailSubject || `show-report-${r.performanceNumber ?? r.id}.pdf`); }
    catch (e) { setError(errorText(e)); }
  };

  const flags = r ? flagsOf(r) : [];
  const sections = r ? sectionsOf(r.notes) : [];
  const house = r ? houseLine(r) : null;
  return (
    <>
      <BackHeader title={r?.performanceNumber != null ? `Show #${r.performanceNumber}` : "Show report"} />
      <Body refreshing={s.loading && !!r} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!r ? <Card><Empty>{s.loading ? "Loading…" : "That report isn't there any more."}</Empty></Card> : (
          <>
            <Card>
              <H2>{[day(r.reportDate), r.performance].filter(Boolean).join(" · ")}</H2>
              {r.venue && <T muted>{r.venue}</T>}
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                {house && <Chip>{`House ${house}`}</Chip>}
                {r.runningTime && <Chip>{`Ran ${r.runningTime}`}</Chip>}
                {r.playingTime && <Chip>{`Played ${r.playingTime}`}</Chip>}
                {flags.length > 0 && <Chip tone="warn">{`${flags.length} flagged`}</Chip>}
              </View>
              {!r.productionMatched && <T small danger>{"The Hub wasn't sure which show this report is for. If it's the wrong one, move it on the Hub."}</T>}
              {r.rawPdf && <Button kind="secondary" icon="paperclip" label="Open the original" onPress={open} />}
            </Card>
            {error && <ErrorText>{error}</ErrorText>}

            <Label>The report</Label>
            {sections.length === 0 ? <Card><Empty>No notes on this report.</Empty></Card> : sections.map((x, i) => {
              const flagged = !!x.heading && flags.includes(x.heading);
              const timings = x.heading === "Timings";
              return (
                <Card key={`${x.heading ?? ""}${i}`}>
                  {x.heading && (
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <View style={{ flex: 1 }}><T bold>{x.heading}</T></View>
                      {flagged && <Chip tone="warn">Flagged</Chip>}
                      {!timings && (
                        <Pressable onPress={() => flag(x.heading!)} disabled={busy !== null} hitSlop={10}
                          accessibilityRole="button" accessibilityLabel={flagged ? `Clear the flag on ${x.heading}` : `Flag ${x.heading}`}>
                          <Feather name="flag" size={20} color={flagged ? "#b45309" : "#8a93b0"} style={{ opacity: busy === x.heading ? 0.4 : 1 }} />
                        </Pressable>
                      )}
                    </View>
                  )}
                  <T>{x.body}</T>
                </Card>
              );
            })}
            {(r.emailSubject || r.createdByUser) && (
              <T small muted>{[r.emailSubject ? `Came in by email: ${r.emailSubject}` : null, r.createdByUser ? `Added by ${r.createdByUser.name}` : null].filter(Boolean).join(" · ")}</T>
            )}
            <T small muted>Editing, moving or deleting a report is on the Hub.</T>
          </>
        )}
      </Body>
    </>
  );
}
