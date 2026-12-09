import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Empty, H2, Label, Row, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { callNumber, day, span } from "@/lib/crew";
import { showKey, type ShowView } from "@/lib/show";

// A show the PM has given them in the app (stage 4): what needs doing (toolbox talk, documents to sign,
// tasks), the venue (or tour venues), emergency info, and report an incident. Saved for no signal.
export default function ShowHome() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<ShowView>(showKey(id), `/api/crew-app/shows/${id}`);
  const x = s.data;
  if (!x) return (<><BackHeader title="Show" /><Body><SavedLine online={s.online} savedAt={s.savedAt} error={s.error} /><Card><Empty>{s.error ?? "Loading…"}</Empty></Card></Body></>);

  const toSign = x.documents.filter((d) => !d.signedAt);
  const open = x.lists.flatMap((l) => l.tasks).filter((t) => !t.done);
  const here = x.venues.find((v) => v.now) ?? x.venues[0] ?? null;
  return (
    <>
      <BackHeader title={x.name} />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          <H2>{x.name}</H2>
          <T muted>{span(x.first, x.last)}{x.isTour ? ` · tour, ${x.venues.length} venue${x.venues.length === 1 ? "" : "s"}` : ""}</T>
          {x.endsOn && <T small muted>You can see this show in the app until {day(x.endsOn)}.</T>}
        </Card>

        <Label>Before you start</Label>
        <Card>
          <Row icon="shield" title="CDM toolbox talk"
            sub={x.toolbox.signedAt ? `Signed${x.toolbox.venueName ? ` for ${x.toolbox.venueName}` : ""}` : `Sign after the safety briefing${x.toolbox.venueName ? ` at ${x.toolbox.venueName}` : ""}`}
            right={<Chip tone={x.toolbox.signedAt ? "ok" : "warn"}>{x.toolbox.signedAt ? "Signed" : "To sign"}</Chip>}
            onPress={() => router.push(`/show/${x.id}/toolbox`)} />
          <Row icon="file-text" title="Documents to read and sign"
            sub={x.documents.length ? `${x.documents.length - toSign.length} of ${x.documents.length} signed` : "None for this show yet"}
            right={toSign.length ? <Chip tone="warn">{`${toSign.length} to sign`}</Chip> : undefined}
            onPress={() => router.push(`/show/${x.id}/docs`)} />
          <Row icon="check-square" title="Tasks"
            sub={x.lists.length ? `${open.length} to do` : "No lists shared with crew"}
            onPress={() => router.push(`/show/${x.id}/tasks`)} />
        </Card>

        <Label>{x.isTour ? "Venues" : "The venue"}</Label>
        <Card>
          {x.venues.length === 0 && <Empty>{x.venueText ? `${x.venueText}. No venue details in the Hub yet.` : "No venue set yet."}</Empty>}
          {x.venues.map((v) => (
            <Row key={v.id} icon="map-pin" title={v.name}
              sub={[v.now ? "Now / next" : null, v.stops.length ? v.stops.map((st) => span(st.from, st.to)).join(", ") : v.address].filter(Boolean).join(" · ")}
              onPress={() => router.push(`/show/${x.id}/venue/${v.id}`)} />
          ))}
        </Card>

        {here && here.emergency.length > 0 && (
          <>
            <Label>{`Emergency info${x.venues.length > 1 ? `: ${here.name}` : ""}`}</Label>
            <Card>
              {here.emergency.map((p) => (
                <View key={p.label} style={{ gap: 2 }}><T small muted>{p.label}</T><T>{p.value}</T></View>
              ))}
            </Card>
          </>
        )}

        <Button kind="danger" icon="alert-triangle" label="Report an accident or incident" onPress={() => router.push(`/show/${x.id}/incident`)} />

        <Label>Who to call</Label>
        <Card>
          {x.pm && <T><T bold>Production manager</T> <T muted>· {x.pm}</T></T>}
          {x.phone ? <Button kind="secondary" icon="phone" label={`Call ${x.company} (${x.phone})`} onPress={() => callNumber(x.phone!)} /> : <T muted>{x.company}</T>}
        </Card>
        <T small muted>Saved on this phone, so it opens with no signal.</T>
      </Body>
    </>
  );
}
