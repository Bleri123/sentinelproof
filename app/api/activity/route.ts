import { NextResponse } from "next/server";
import { listActivity } from "@/lib/assets";

// GET /api/activity?type=registration|verification|mismatch|failure|version|connection&limit=200
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const limit = Number(p.get("limit") ?? 200);
  return NextResponse.json(await listActivity(p.get("type") ?? undefined, Number.isFinite(limit) ? limit : 200));
}
