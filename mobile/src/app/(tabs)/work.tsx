import { TabHeader, Body } from "@/components/ui";
import { Coming } from "@/components/Coming";

export default function Screen() {
  return (
    <>
      <TabHeader title="My work" />
      <Body>
        <Coming title="Your work" stage="stage 8" items={["The pieces you're on, and what's next", "Tick off stages as you go"]} />
      </Body>
    </>
  );
}
