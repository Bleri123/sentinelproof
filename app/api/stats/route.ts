import { connection, NextResponse } from "next/server";
import { getOverview } from "@/lib/overview";

// GET /api/stats -> counts, verifications per day (14 days), recent assets / verifications / activity
export async function GET() {
  await connection();
  return NextResponse.json(await getOverview());
}
