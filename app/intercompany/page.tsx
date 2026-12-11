// Inter-company charges for the named approvers (stage 4, 11 Dec 2026): the month and its approval, for
// directors who don't have the Finance section. Finance sees the same under Finance › Inter-company.
import { Suspense } from "react";
import IntercompanyPage from "./IntercompanyPage";

export const metadata = { title: "Inter-company charges · PSG Hub" };

export default function Page() {
  return <Suspense fallback={null}><IntercompanyPage /></Suspense>;
}
