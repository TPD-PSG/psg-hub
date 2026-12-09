import { useState, type ReactNode } from "react";
import { BackHeader, Body, Card, Chip, Divider, Empty, Row, SavedLine, Segments } from "@/components/ui";
import { useMe, useSaved } from "@/lib/session";
import { dept, spaceOf, type CrewCell, type CrewGrid } from "@/lib/tws";
import { day, todayIso } from "@/lib/crew";

// Who's in (stage 8): the workshop's people week by week, booked, pencilled, busy with PSG, off or free,
// for this week and the next three. Workshop staff only (as on the website). Saved for no signal.
const TONE: Record<CrewCell["kind"], "ok" | "warn" | "danger" | "plain"> = { booked: "ok", pencil: "warn", psg: "plain", off: "danger", free: "plain" };
const WORD: Record<CrewCell["kind"], string> = { booked: "Booked", pencil: "Pencil", psg: "PSG", off: "Off", free: "Free" };

function Wrap({ first, children }: { first: boolean; children: ReactNode }) {
  return <>{!first && <Divider />}{children}</>;
}

export default function Planner() {
  const me = useMe();
  const slug = spaceOf(me);
  const s = useSaved<CrewGrid>("tws-planner", slug ? `/api/spaces/${slug}/workshop-crew?from=${todayIso()}&weeks=4` : null);
  const [w, setW] = useState("0");
  const i = Number(w);
  const rows = (s.data?.rows ?? []).map((r) => ({ ...r, cell: r.cells[i] ?? [] }));
  const free = rows.filter((r) => r.cell.length === 0 || r.cell.every((c) => c.kind === "free"));
  const busy = rows.filter((r) => !free.includes(r));
  return (
    <>
      <BackHeader title="Who's in" />
      <Body refreshing={s.loading && !!s.data} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {s.data && <Segments value={w} onChange={setW} options={s.data.weeks.map((x, k) => ({ value: String(k), label: k === 0 ? "This week" : day(x.monday) }))} />}
        <Card>
          {!s.data ? <Empty>{s.error ?? "Loading…"}</Empty> : busy.length === 0 ? <Empty>Nobody booked this week.</Empty> : busy.map((r, k) => (
            <Wrap key={r.id} first={k === 0}>
              <Row icon="user" title={r.name} sub={r.cell.map((c) => `${c.label}${c.days ? ` (${c.days} d)` : ""}`).join(" · ")} right={<Chip tone={TONE[r.cell[0].kind]}>{WORD[r.cell[0].kind]}</Chip>} />
            </Wrap>
          ))}
        </Card>
        {s.data && free.length > 0 && (
          <Card>
            {free.map((r, k) => (
              <Wrap key={r.id} first={k === 0}>
                <Row icon="user" title={r.name} sub={[r.department ? dept(r.department) : null, r.cell.length ? "Said they're free" : "Nothing booked"].filter(Boolean).join(" · ")} right={<Chip>Free</Chip>} />
              </Wrap>
            ))}
          </Card>
        )}
      </Body>
    </>
  );
}
