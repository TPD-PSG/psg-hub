import { useCallback, useRef } from "react";
import { View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Empty, Row, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { day } from "@/lib/crew";
import { flagsOf, houseLine, reportsKey, shortFlag, type ShowReport } from "@/lib/showReports";

// A show's reports (stage 7m): newest show first, with the house, running time and flagged sections at a
// glance; tap one to read it. Write a report adds a short one by hand (most come in by email). Saved for no signal.
export default function ShowReports() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<ShowReport[]>(reportsKey(id), `/api/productions/${id}/show-reports`);
  const { refresh } = s;
  const seen = useRef(false);
  useFocusEffect(useCallback(() => { if (seen.current) refresh(); seen.current = true; }, [refresh]));
  // Newest first by date (a report written by hand has no show number, so the Hub's order puts it last)
  const list = s.data ? [...s.data].sort((a, b) => b.reportDate.localeCompare(a.reportDate) || (b.performanceNumber ?? 0) - (a.performanceNumber ?? 0) || b.id - a.id) : null;
  return (
    <>
      <BackHeader title="Show reports" />
      <Body refreshing={s.loading && !!list} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Button kind="secondary" icon="edit-3" label="Write a report" onPress={() => router.push(`/production/${id}/reports/new`)} />
        {!list ? <Card><Empty>{s.error ? "Can't load the reports." : "Loading…"}</Empty></Card> : list.length === 0 ? (
          <Card><Empty>No show reports yet. Reports the stage manager emails in appear here.</Empty></Card>
        ) : (
          <Card>
            {list.map((r) => {
              const flags = flagsOf(r);
              const house = houseLine(r);
              return (
                <View key={r.id}>
                  <Row icon="file-text"
                    title={[r.performanceNumber != null ? `#${r.performanceNumber}` : null, day(r.reportDate), r.performance].filter(Boolean).join(" · ")}
                    sub={[r.venue, house ? `${house} in` : null, r.runningTime ? `ran ${r.runningTime}` : null].filter(Boolean).join(" · ") || null}
                    right={flags.length ? <Chip tone="warn">{flags.length === 1 ? shortFlag(flags[0]) : `${flags.length} flags`}</Chip> : null}
                    onPress={() => router.push(`/production/${id}/reports/${r.id}`)} />
                  {!r.productionMatched && <T small danger>{"Not matched to a show for sure: check it's this one"}</T>}
                </View>
              );
            })}
          </Card>
        )}
      </Body>
    </>
  );
}
