// Replacing TeamTrack, stage 1d: staff working hours against the 48-hour average, and opt-outs.
import { serverApi } from "@/lib/serverApi";
import StaffHoursView, { type HoursData } from "./StaffHoursView";

export const metadata = { title: "Working hours · PSG Hub" };

export default async function StaffHoursPage() {
  return <StaffHoursView initial={await serverApi<HoursData>("/api/staff-hours")} />;
}
