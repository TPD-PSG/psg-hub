import { TabHeader, Body } from "@/components/ui";
import { Coming } from "@/components/Coming";

export default function Screen() {
  return (
    <>
      <TabHeader title="Expenses" />
      <Body>
        <Coming title="Your expenses" stage="stage 3" items={["Add an expense with a photo of the receipt", "See which are paid"]} />
      </Body>
    </>
  );
}
