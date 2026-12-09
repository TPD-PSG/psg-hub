import { TabHeader, Body, Card, H2, Label, Row, T } from "@/components/ui";
import { Coming } from "@/components/Coming";
import { router } from "expo-router";
import { useMe } from "@/lib/session";
import { isCrewLogin } from "@/lib/tabs";
import { dayLabel } from "@/lib/format";
import { APP } from "@/lib/variant";

export default function Today() {
  const me = useMe();
  const hour = new Date().getHours();
  const hello = `${hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening"}, ${me.name.split(" ")[0]}`;
  const where = me.homeCompany?.name ?? (APP === "tws" ? "TWS" : "PSG");
  return (
    <>
      <TabHeader title="Today" sub={`${dayLabel(new Date())} · ${where}`} />
      <Body>
        <Card>
          <H2>{hello}</H2>
          <T muted>You&apos;re signed in to {APP === "tws" ? "TWS Hub" : "PSG Hub"} on this phone. Notifications from the Hub come here too.</T>
        </Card>
        <Label>Coming next</Label>
        {APP === "tws" ? (
          <Coming title="Your day in the workshop" stage="stage 8" items={["Clock in and out", "Your work today and the pieces you're on", "Refreshers and checks due"]} />
        ) : isCrewLogin(me) ? (
          <Coming title="Your shifts and offers" stage="stage 3" items={["Are you free? Tick the days you can do", "Your next shift and clocking in", "Where you're staying"]} />
        ) : (
          <Coming title="What needs you today" stage="stage 5" items={["Things to approve, places to fill, times to confirm", "Today's crew and hires"]} />
        )}
        <Card>
          <Row icon="bell" title="Notifications" sub="Everything the Hub has sent you" onPress={() => router.push("/inbox")} />
        </Card>
      </Body>
    </>
  );
}
