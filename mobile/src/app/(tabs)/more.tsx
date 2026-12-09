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
        {APP === "tws" ? (
          <>
            <Label>Coming next</Label>
            <Coming title="The workshop" stage="stage 8" items={["Planner, loading and samples", "Safety checks and incidents", "Clock in, expenses and holiday", "Staffing, days worked and invoices"]} />
          </>
        ) : (
          <>
            <Label>Office</Label>
            <Card>
              <Row icon="message-circle" title="Ask the Hub" sub="Questions about policies, shows, budgets and who's booked" onPress={() => router.push("/ask")} />
              <Divider />
              <Row icon="phone" title="Contacts" sub="Find anyone and call them" onPress={() => router.push("/contacts")} />
              <Divider />
              <Row icon="video" title="Meetings" sub="Coming up, with Join on Teams or Zoom" onPress={() => router.push("/meetings")} />
            </Card>
            <Card>
              <Row icon="file-text" title="Snap a supplier invoice" sub="Photograph it and put it on a show's budget" onPress={() => router.push("/invoice-snap")} />
              <Divider />
              <Row icon="maximize" title="Scan a hire out or in" sub="Rentals kit, with the camera" onPress={() => router.push("/scan")} />
              <Divider />
              <Row icon="thumbs-up" title="Marketing sign-off" sub="Posts, press releases and newsletters waiting for you" onPress={() => router.push("/marketing")} />
            </Card>
          </>
        )}
      </Body>
    </>
  );
}
