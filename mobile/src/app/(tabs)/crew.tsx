import { TabHeader, Body } from "@/components/ui";
import { Coming } from "@/components/Coming";

export default function Screen() {
  return (
    <>
      <TabHeader title="Crew" />
      <Body>
        <Coming title="Crew bookings" stage="stage 5" items={["Bookings and places to fill", "Who's clocked in"]} />
      </Body>
    </>
  );
}
