import type { ReactNode } from "react";
import { router } from "expo-router";
import { BackHeader, Body, Card, Chip, Divider, Empty, Label, Row, SavedLine } from "@/components/ui";
import { useMe, useSaved } from "@/lib/session";
import { INDUCTION_LABEL, inductionTone, q, spaceOf, type SafetyView } from "@/lib/tws";
import { day } from "@/lib/crew";

// Safety (stage 8): your machine inductions with refresher dates, and the machines with a pre-use check
// (daily or weekly). A failed check takes the machine out of use until someone records a pass.
function Wrap({ first, children }: { first: boolean; children: ReactNode }) {
  return <>{!first && <Divider />}{children}</>;
}
const CHECK: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "plain" }> = { ok: { label: "Checked", tone: "ok" }, due: { label: "Check due", tone: "warn" }, failed: { label: "Failed: out of use", tone: "danger" }, none: { label: "", tone: "plain" } };

export default function Safety() {
  const me = useMe();
  const s = useSaved<SafetyView>("tws-safety", `/api/staff-app/tws/safety${q(spaceOf(me))}`);
  const d = s.data;
  return (
    <>
      <BackHeader title="Safety" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card><Row icon="alert-octagon" title="Report an incident" sub="Accident, near miss or damage. Works with no signal." onPress={() => router.push("/tws/incident")} /></Card>
        <Label>Check before use</Label>
        <Card>
          {!d ? <Empty>Loading…</Empty> : d.checks.length === 0 ? <Empty>No machines have a pre-use check yet.{d.me.staff ? " Set one up below." : ""}</Empty> : d.checks.map((r, i) => (
            <Wrap key={r.id} first={i === 0}>
              <Row icon="settings" title={r.name} sub={[r.check!.every === "day" ? "Every day it's used" : "Every week", r.check!.last ? `last ${day(r.check!.last.at)} by ${r.check!.last.by}` : "never done", r.canCheck ? null : "you need inducting first"].filter(Boolean).join(" · ")}
                right={<Chip tone={CHECK[r.check!.state].tone}>{CHECK[r.check!.state].label}</Chip>} onPress={() => router.push(`/tws/check/${r.id}`)} />
            </Wrap>
          ))}
        </Card>
        <Label>Your inductions</Label>
        <Card>
          {!d ? <Empty>Loading…</Empty> : d.inductions.length === 0 ? <Empty>No machines need an induction.</Empty> : d.inductions.map((r, i) => (
            <Wrap key={r.id} first={i === 0}>
              <Row icon="shield" title={r.name}
                sub={[r.refresherDue && r.induction !== "none" ? `refresher ${day(r.refresherDue)}` : null, r.induction !== "valid" && r.trainers.length ? `trainers: ${r.trainers.join(", ")}` : null, r.outOfUse ? `out of use: ${r.outOfUse}` : null].filter(Boolean).join(" · ") || null}
                right={<Chip tone={inductionTone(r.induction)}>{INDUCTION_LABEL[r.induction ?? "none"]}</Chip>} />
            </Wrap>
          ))}
        </Card>
        {d?.me.staff && d.setup.length > 0 && (
          <>
            <Label>Set up pre-use checks</Label>
            <Card>
              {d.setup.map((m, i) => (
                <Wrap key={m.id} first={i === 0}>
                  <Row icon="edit-3" title={m.name} sub={m.every ? `${m.every === "day" ? "Daily" : "Weekly"} · ${m.lines.length} check${m.lines.length === 1 ? "" : "s"}` : "No pre-use check"} onPress={() => router.push(`/tws/check/${m.id}?setup=1`)} />
                </Wrap>
              ))}
            </Card>
          </>
        )}
      </Body>
    </>
  );
}
