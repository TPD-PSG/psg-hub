import { useState, type ReactNode } from "react";
import { BackHeader, Body, Button, Card, Divider, Empty, ErrorText, H2, Label, Row, SavedLine, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useMe, useSaved } from "@/lib/session";
import { q, sinceLabel, spaceOf, type ClockView } from "@/lib/tws";
import { dayLabel, timeLabel } from "@/lib/format";

// Clock in (stage 8): staff and freelancers on a build clock themselves in and out, picking the build.
// Switching builds closes the last one. Staff time goes on the build as days (like the workshop tablet);
// a freelancer's pay is still the days their lead confirms. Needs a signal.
export default function Clock() {
  const me = useMe();
  const slug = spaceOf(me);
  const s = useSaved<ClockView>("tws-clock", `/api/staff-app/tws/clock${q(slug)}`);
  const [busy, setBusy] = useState<number | "off" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const c = s.data;

  const go = async (action: "on" | "off", jobId?: number) => {
    setBusy(action === "off" ? "off" : jobId ?? null); setError(null);
    try { s.set(await api<ClockView>("/api/staff-app/tws/clock", { json: { action, jobId, space: slug } })); }
    catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  const days = new Map<string, { build: string; ms: number }[]>();
  for (const w of c?.week ?? []) {
    const k = w.startAt.slice(0, 10);
    const ms = (w.endAt ? new Date(w.endAt).getTime() : now) - new Date(w.startAt).getTime();
    days.set(k, [...(days.get(k) ?? []), { build: w.build, ms }]);
  }
  const others = (c?.jobs ?? []).filter((j) => j.id !== c?.on?.jobId);
  const hrs = (ms: number) => `${Math.round((ms / 3_600_000) * 10) / 10} h`;

  return (
    <>
      <BackHeader title="Clock in" />
      <Body refreshing={s.loading && !!c} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!c ? <Card><Empty>{s.error ?? "Loading…"}</Empty></Card> : (
          <>
            <Card>
              {c.on ? (
                <>
                  <H2>In since {timeLabel(c.on.since)}</H2>
                  <T muted>{c.on.build} · {sinceLabel(c.on.since, now)}</T>
                  <Button kind="danger" icon="log-out" label="Clock out" busy={busy === "off"} onPress={() => go("off")} />
                </>
              ) : (
                <>
                  <H2>Not clocked in</H2>
                  <T muted>Pick the build you&apos;re working on.</T>
                </>
              )}
            </Card>
            {error && <ErrorText>{error}</ErrorText>}
            {(!c.on || others.length > 0) && (
              <>
                <Label>{c.on ? "Switch to another build" : "Clock in on"}</Label>
                <Card>
                  {others.length === 0 ? <Empty>You&apos;re not on any live builds yet.</Empty> : others.map((j, i) => (
                    <Wrap key={j.id} first={i === 0}>
                      <Row icon="layers" title={j.title} sub={j.number} right={<Button kind="secondary" label={c.on ? "Switch" : "Clock in"} busy={busy === j.id} onPress={() => go("on", j.id)} />} />
                    </Wrap>
                  ))}
                </Card>
              </>
            )}
            <Label>{`Who's in now (${c.whosIn.length})`}</Label>
            <Card>
              {c.whosIn.length === 0 ? <Empty>Nobody&apos;s clocked in.</Empty> : c.whosIn.map((w, i) => (
                <Wrap key={`${w.name}-${i}`} first={i === 0}>
                  <Row icon="user" title={w.name} sub={`${w.build} · since ${timeLabel(w.since)}${w.freelancer ? " · freelancer" : ""}`} />
                </Wrap>
              ))}
            </Card>
            <Label>This week</Label>
            <Card>
              {days.size === 0 ? <Empty>No time clocked this week.</Empty> : [...days.entries()].map(([d, list], i) => (
                <Wrap key={d} first={i === 0}>
                  <Row icon="clock" title={dayLabel(d)} sub={list.map((x) => `${x.build} ${hrs(x.ms)}`).join(" · ")} right={<T bold>{hrs(list.reduce((t, x) => t + x.ms, 0))}</T>} />
                </Wrap>
              ))}
            </Card>
          </>
        )}
      </Body>
    </>
  );
}

function Wrap({ first, children }: { first: boolean; children: ReactNode }) {
  return <>{!first && <Divider />}{children}</>;
}
