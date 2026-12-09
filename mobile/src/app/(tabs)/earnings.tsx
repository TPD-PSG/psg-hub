import { TabHeader, Body } from "@/components/ui";
import { Coming } from "@/components/Coming";

export default function Screen() {
  return (
    <>
      <TabHeader title="Earnings" />
      <Body>
        <Coming title="What you've earned" stage="stage 3" items={["Your days and hours, and what they pay", "Purchase orders and self-bills"]} />
      </Body>
    </>
  );
}
