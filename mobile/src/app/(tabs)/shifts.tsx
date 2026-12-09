import { TabHeader, Body } from "@/components/ui";
import { Coming } from "@/components/Coming";

export default function Screen() {
  return (
    <>
      <TabHeader title="Shifts" />
      <Body>
        <Coming title="Your shifts" stage="stage 3" items={["Every shift you're booked on, with call times and the venue", "Clock in and out, even with no signal", "Where you're staying"]} />
      </Body>
    </>
  );
}
