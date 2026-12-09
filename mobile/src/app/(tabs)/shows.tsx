import { TabHeader, Body } from "@/components/ui";
import { Coming } from "@/components/Coming";

export default function Screen() {
  return (
    <>
      <TabHeader title="Shows" />
      <Body>
        <Coming title="Your shows" stage="stage 6" items={["Each show's home, schedule and call sheets", "Budgets, crew and H&S"]} />
      </Body>
    </>
  );
}
