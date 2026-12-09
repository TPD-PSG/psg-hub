import { TabHeader, Body } from "@/components/ui";
import { Coming } from "@/components/Coming";

export default function Screen() {
  return (
    <>
      <TabHeader title="Scan" />
      <Body>
        <Coming title="Scan a piece" stage="stage 8" items={["Scan a piece's label to see it and move it on"]} />
      </Body>
    </>
  );
}
