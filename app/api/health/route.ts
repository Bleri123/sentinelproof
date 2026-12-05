import { connection, NextResponse } from "next/server";
import { getHealth } from "@/lib/health";

// GET /api/health -> registry reachable, chain id + block, queue depth
export async function GET() {
  await connection(); // always run at request time, never prerendered
  const body = await getHealth();
  return NextResponse.json(body, { status: body.registry.ok && body.chain.ok ? 200 : 503 });
}
