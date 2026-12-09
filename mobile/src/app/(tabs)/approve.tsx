import { TabHeader, Body } from "@/components/ui";
import { Coming } from "@/components/Coming";

export default function Screen() {
  return (
    <>
      <TabHeader title="Approve" />
      <Body>
        <Coming title="Things to approve" stage="stage 5" items={["Purchase orders, expenses and invoices", "Worked times to confirm"]} />
      </Body>
    </>
  );
}
