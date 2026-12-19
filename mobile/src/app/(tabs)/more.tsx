import { router } from "expo-router";
import { TabHeader, Body, Card, Divider, Label, Row } from "@/components/ui";
import { APP } from "@/lib/variant";
import { useMe } from "@/lib/session";
import { isStaff } from "@/lib/tws";

export default function More() {
  const staff = isStaff(useMe());
  return (
    <>
      <TabHeader title="More" />
      <Body>
        <Card>
          <Row icon="user" title="Me" sub="Your details, notifications and this phone" onPress={() => router.push("/me")} />
          <Divider />
          <Row icon="bell" title="Notifications" sub="Everything the Hub has sent you" onPress={() => router.push("/inbox")} />
          {staff && (<><Divider /><Row icon="shield" title="My H&S" sub="Report something, site checks and toolbox talks, read and sign, my tickets" onPress={() => router.push("/hs")} /></>)}
          {staff && (<><Divider /><Row icon="hard-drive" title="Assets" sub="Kit you have and signing for it; scan or find company kit, log checks, report a fault or a loss" onPress={() => router.push("/assets")} /></>)}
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
            <Label>The workshop</Label>
            <Card>
              <Row icon="clock" title="Clock in" sub="In and out on a build, and who's in now" onPress={() => router.push("/tws/clock")} />
              <Divider />
              <Row icon="shield" title="Safety" sub="Your inductions and pre-use machine checks" onPress={() => router.push("/tws/safety")} />
              <Divider />
              <Row icon="alert-octagon" title="Report an incident" sub="Accident, near miss or damage" onPress={() => router.push("/tws/incident")} />
              {staff && (<><Divider /><Row icon="calendar" title="Who's in" sub="The workshop's people, week by week" onPress={() => router.push("/tws/planner")} /></>)}
              {staff && (<><Divider /><Row icon="lock" title="Tool cage" sub="Scan a tool out to yourself and back; what's out of the cage" onPress={() => router.push("/assets/cage")} /></>)}
            </Card>
            <Label>Days and pay</Label>
            <Card>
              <Row icon="check-square" title="Confirm days" sub="Days worked, for build leads and managers" onPress={() => router.push("/tws/confirm")} />
              {staff && (<><Divider /><Row icon="file-text" title="Freelancer invoices" sub="Approve or send back" onPress={() => router.push("/tws/invoices")} /></>)}
              {!staff && (<>
                <Divider />
                <Row icon="briefcase" title="Workshop offers" sub="Builds offered to you, week by week" onPress={() => router.push("/tws/offers")} />
                <Divider />
                <Row icon="credit-card" title="Pay and invoices" sub="Confirmed days, make an invoice" onPress={() => router.push("/tws/pay")} />
              </>)}
              {staff && (<><Divider /><Row icon="sun" title="Holiday" sub="Days left, book time off, your requests" onPress={() => router.push("/holiday")} /></>)}
              {staff && (<><Divider /><Row icon="user-plus" title="Recruitment" sub="Applicants for open jobs: CVs, move them on, score, comment" onPress={() => router.push("/recruit")} /></>)}
            </Card>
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
              <Divider />
              <Row icon="calendar" title="Meeting polls" sub="Vote on times, or find a time that works for everyone" onPress={() => router.push("/polls")} />
            </Card>
            <Card>
              <Row icon="file-text" title="Snap a supplier invoice" sub="Photograph it and put it on a show's budget" onPress={() => router.push("/invoice-snap")} />
              <Divider />
              <Row icon="maximize" title="Scan a hire out or in" sub="Rentals kit, with the camera; mark damage at check-in" onPress={() => router.push("/scan")} />
              <Divider />
              <Row icon="tool" title="Kit repairs and checks" sub="Repairs, PAT tests and inspections; look up a unit" onPress={() => router.push("/kit")} />
              <Divider />
              <Row icon="file-text" title="Kit quotes" sub="Make, change, copy and send rental quotes" onPress={() => router.push("/quotes")} />
              <Divider />
              <Row icon="users" title="Crew quotes" sub="Crew day by day from the rate card, travel, and send" onPress={() => router.push("/quotes?kind=crew")} />
              <Divider />
              <Row icon="package" title="Kit availability" sub="What's free in rentals for your dates, day by day" onPress={() => router.push("/availability/kit")} />
              <Divider />
              <Row icon="archive" title="Storage" sub="Find, scan or add stored items, with photos and condition; see what's free" onPress={() => router.push("/storage")} />
              <Divider />
              <Row icon="user-plus" title="Recruitment" sub="Applicants for open jobs: CVs, move them on, score, comment" onPress={() => router.push("/recruit")} />
              <Divider />
              <Row icon="thumbs-up" title="Marketing sign-off" sub="Posts, press releases and newsletters waiting for you" onPress={() => router.push("/marketing")} />
            </Card>
          </>
        )}
      </Body>
    </>
  );
}
