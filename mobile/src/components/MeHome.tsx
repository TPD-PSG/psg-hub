import { router } from "expo-router";
import { Alert } from "react-native";
import { Body, Button, Card, Chip, Divider, H2, Label, Row, T } from "./ui";
import { useMe, useSaved, useSession } from "@/lib/session";
import { isCrewLogin } from "@/lib/tabs";
import { fromIso, dayLabel } from "@/lib/format";
import type { Bank, DaysOff, Insurance, Tickets } from "@/lib/meTypes";

/** Me (mockup "Crew: Me"): your details, bank, insurance, tickets, days off, and this phone. */
export function MeHome() {
  const me = useMe();
  const { signOut, faceId } = useSession();
  const crew = isCrewLogin(me) && !!me.crew;
  const bank = useSaved<{ bank: Bank }>("me-bank", crew ? "/api/crew-app/me/bank" : null);
  const ins = useSaved<{ insurance: Insurance }>("me-insurance", crew ? "/api/crew-app/me/insurance" : null);
  const tickets = useSaved<Tickets>("me-tickets", crew ? "/api/crew-app/me/tickets" : null);
  const days = useSaved<DaysOff>("me-days-off", crew ? "/api/crew-app/me/days-off" : null);
  const refresh = () => { bank.refresh(); ins.refresh(); tickets.refresh(); days.refresh(); };

  const roleLine = me.role === "crew" ? "Crew" : me.role === "freelancer" ? "Freelancer" : me.role === "admin" ? "Admin" : me.homeRole ?? "Staff";
  const insurance = ins.data?.insurance;
  const soonTickets = tickets.data?.tickets.filter((x) => x.state === "soon" || x.state === "expired").length ?? 0;
  const confirmSignOut = () => Alert.alert("Sign out of this phone?", "You'll need a new code from your email to sign in again. Anything not sent yet is lost.", [
    { text: "Cancel", style: "cancel" },
    { text: "Sign out", style: "destructive", onPress: () => { signOut(); } },
  ]);

  return (
    <Body refreshing={bank.loading && !!bank.data} onRefresh={crew ? refresh : undefined}>
      <Card>
        <H2>{me.name}</H2>
        <T muted>{[roleLine, me.homeCompany?.name].filter(Boolean).join(" · ")}</T>
        <T small muted>{me.email}</T>
      </Card>

      {crew && insurance === null && ins.data && (
        <Card style={{ borderColor: "#E8C77A" }}>
          <Row icon="shield" title="Add your insurance" sub="Public liability, with a photo of the certificate" onPress={() => router.push("/me/insurance")} />
        </Card>
      )}

      {crew && (
        <>
          <Label>Your details</Label>
          <Card>
            <Row icon="user" title="Contact details" sub="Phone, email and what you do" onPress={() => router.push("/me/details")} />
            <Divider />
            <Row icon="credit-card" title="Bank details" onPress={() => router.push("/me/bank")}
              sub={bank.data?.bank ? `Ending ${bank.data.bank.masked.slice(-4)}` : bank.data ? "None yet: add them so you can be paid" : null}
              right={bank.data && !bank.data.bank ? <Chip tone="warn">Needed</Chip> : null} />
            <Divider />
            <Row icon="shield" title="Insurance" onPress={() => router.push("/me/insurance")}
              sub={insurance ? `${insurance.provider ?? "Insurance"}${insurance.expiresAt ? ` · runs out ${dayLabel(fromIso(insurance.expiresAt))} ${insurance.expiresAt.slice(0, 4)}` : ""}` : ins.data ? "None on file" : null}
              right={ins.data ? <Chip tone={!insurance || insurance.state === "expired" ? "danger" : insurance.state === "soon" ? "warn" : "ok"}>{!insurance ? "Needed" : insurance.state === "expired" ? "Ran out" : insurance.state === "soon" ? "Soon" : "OK"}</Chip> : null} />
            <Divider />
            <Row icon="award" title="Tickets and skills" onPress={() => router.push("/me/tickets")}
              sub={tickets.data ? (tickets.data.tickets.length ? tickets.data.tickets.slice(0, 3).map((x) => x.title).join(", ") : "None added yet") : null}
              right={soonTickets ? <Chip tone="warn">{`${soonTickets} soon`}</Chip> : null} />
            <Divider />
            <Row icon="slash" title="Days you can't work" onPress={() => router.push("/me/days-off")}
              sub={days.data ? (days.data.daysOff.length ? `${days.data.daysOff.length} added · the office sees them when picking` : "None added") : null} />
          </Card>
        </>
      )}

      <Label>This phone</Label>
      <Card>
        <Row icon="bell" title="Notifications" sub="Choose what pops up on your phone" onPress={() => router.push("/me/notifications")} />
        <Divider />
        <Row icon="smartphone" title={`${faceId.label} and your phones`} sub={faceId.available ? `${faceId.label} ${faceId.on ? "on" : "off"}` : "Phones signed in as you"} onPress={() => router.push("/me/phone")} />
      </Card>

      <Button kind="danger" label="Sign out of this phone" onPress={confirmSignOut} />
    </Body>
  );
}
