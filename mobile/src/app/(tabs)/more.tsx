import { router } from "expo-router";
import { TabHeader, Body, Card, Divider, Label, Row } from "@/components/ui";
import { Coming } from "@/components/Coming";
import { APP } from "@/lib/variant";

export default function More() {
  return (
    <>
      <TabHeader title="More" />
      <Body>
        <Card>
          <Row icon="user" title="Me" sub="Your details, notifications and this phone" onPress={() => router.push("/me")} />
          <Divider />
          <Row icon="bell" title="Notifications" sub="Everything the Hub has sent you" onPress={() => router.push("/inbox")} />
        </Card>
        {APP !== "tws" && (
          <Card>
            <Row icon="check-square" title="My tasks" sub="Tasks given to you, and ones to sign off" onPress={() => router.push("/tasks")} />
            <Divider />
            <Row icon="calendar" title="My week" sub="Shows, crew bookings, leave and tasks due" onPress={() => router.push("/week")} />
            <Divider />
            <Row icon="sun" title="Holiday" sub="Days left, book time off, your requests" onPress={() => router.push("/holiday")} />
          </Card>
        )}
        <Label>Coming next</Label>
        {APP === "tws" ? (
          <Coming title="The workshop" stage="stage 8" items={["Planner, loading and samples", "Safety checks and incidents", "Clock in, expenses and holiday", "Staffing, days worked and invoices"]} />
        ) : (
          <Coming title="Office tools" stage="stage 7" items={["Ask the Hub", "Contacts", "Scan a hire in", "Snap a supplier invoice", "Meetings and marketing sign-off"]} />
        )}
      </Body>
    </>
  );
}
