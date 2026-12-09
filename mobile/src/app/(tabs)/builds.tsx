import { TabHeader, Body } from "@/components/ui";
import { Coming } from "@/components/Coming";

export default function Screen() {
  return (
    <>
      <TabHeader title="Builds" />
      <Body>
        <Coming title="Builds" stage="stage 8" items={["Each build's stages and who's on it", "The planner and loading"]} />
      </Body>
    </>
  );
}
