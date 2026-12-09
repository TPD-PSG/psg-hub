// Hub Settings → Phone app review login (phone apps stage 9): GET whether it's on and made, POST to
// make (or remake, with fresh dates) the sample logins and sample data, DELETE to take them away.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { makeReviewData, removeReviewData, reviewStatus } from "@/lib/appReview";

export const dynamic = "force-dynamic";

async function admin() {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (u.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });
  return null;
}

export async function GET() {
  return (await admin()) ?? NextResponse.json(await reviewStatus());
}

export async function POST() {
  const no = await admin();
  if (no) return no;
  try {
    return NextResponse.json(await makeReviewData());
  } catch (e) {
    console.error("[app-review] make", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "The sample data couldn't be made. Try again, or take it away first." }, { status: 500 });
  }
}

export async function DELETE() {
  const no = await admin();
  if (no) return no;
  await removeReviewData();
  return NextResponse.json(await reviewStatus());
}
