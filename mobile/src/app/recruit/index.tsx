import { useCallback, useRef, useState } from "react";
import { Pressable } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { BackHeader, Body, Card, Chip, Empty, ErrorText, Label, Row, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { api, errorText } from "@/lib/api";
import { day } from "@/lib/crew";
import { recHomeKey, toneOf, type RecHome } from "@/lib/rec";

// Recruitment (stage 7m): recruitment tasks given to me (tick them off), then the open jobs I can see,
// the ones I'm on the hiring team for first, with how many applicants are in progress and new. Writing
// jobs, adverts, interviews and offers stay on the Hub. Saved for no signal.
export default function Recruitment() {
  const s = useSaved<RecHome>(recHomeKey, "/api/staff-app/recruitment");
  const { refresh } = s;
  const seen = useRef(false);
  useFocusEffect(useCallback(() => { if (seen.current) refresh(); seen.current = true; }, [refresh]));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const d = s.data;

  const tick = async (t: RecHome["tasks"][number]) => {
    setBusy(t.id); setError(null);
    try {
      await api(`/api/recruitment/applicants/${t.applicantId}/actions`, { json: { action: "task_update", taskId: t.id, done: true } });
      s.set({ ...d!, tasks: d!.tasks.filter((x) => x.id !== t.id) });
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  return (
    <>
      <BackHeader title="Recruitment" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!d ? <Card><Empty>{s.error ? "Can't load recruitment." : "Loading…"}</Empty></Card> : (
          <>
            {d.tasks.length > 0 && (
              <>
                <Label>{`My tasks (${d.tasks.length})`}</Label>
                <Card>
                  {d.tasks.map((t) => (
                    <Row key={t.id} icon="check-square" title={t.title} sub={[t.name, t.job, t.dueAt ? `due ${day(t.dueAt)}` : null].filter(Boolean).join(" · ")}
                      right={
                        <Pressable onPress={() => busy === null && tick(t)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Tick off ${t.title}`}>
                          <Chip tone="ok">{busy === t.id ? "Ticking…" : "Done"}</Chip>
                        </Pressable>
                      }
                      onPress={() => router.push(`/recruit/applicant/${t.applicantId}`)} />
                  ))}
                  {error && <ErrorText>{error}</ErrorText>}
                </Card>
              </>
            )}
            <Label>{`Open jobs (${d.jobs.length})`}</Label>
            {d.jobs.length === 0 ? <Card><Empty>No open jobs you can see.</Empty></Card> : (
              <Card>
                {d.jobs.map((j) => (
                  <Row key={j.id} icon={j.mine ? "star" : "briefcase"} title={j.title}
                    sub={[j.company, j.location, `${j.active} in progress`, j.closingDate ? `closes ${day(j.closingDate)}` : null].filter(Boolean).join(" · ")}
                    right={j.fresh ? <Chip tone="warn">{`${j.fresh} new`}</Chip> : <Chip tone={toneOf(j.state.tone)}>{j.state.label}</Chip>}
                    onPress={() => router.push(`/recruit/job/${j.id}`)} />
                ))}
              </Card>
            )}
            <T small muted>{"Starred: you're on the hiring team. New jobs, adverts, interviews and offers are on the Hub."}</T>
          </>
        )}
      </Body>
    </>
  );
}
