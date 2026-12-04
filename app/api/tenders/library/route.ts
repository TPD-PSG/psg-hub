// Tenders library (stage 2): everything the library page shows. Directors and BD only.
import { NextResponse } from "next/server";
import { library, libraryViewer } from "@/lib/tenderLibrary";

export async function GET() {
  const v = await libraryViewer();
  if ("error" in v) return v.error;
  return NextResponse.json(await library());
}
