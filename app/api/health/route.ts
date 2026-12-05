import { connection, NextResponse } from "next/server";
import { logEvent } from "@/lib/assets";
import { getHealth } from "@/lib/health";

// GET /api/health -> registry reachable, chain id + block, queue depth
export async function GET(req: Request) {
  await connection(); // always run at request time, never prerendered
  const body = await getHealth();
  const status = body.registry.ok && body.chain.ok ? 200 : 503;
  if (new URL(req.url).searchParams.get("record") === "true") {
    const detail = `Registry ${body.registry.ok ? "reachable" : "unavailable"}; chain ${
      body.chain.ok ? "connected" : "unavailable"
    }; queue depth ${body.queueDepth}.`;
    void logEvent(
      "connection",
      status === 200 ? "Connection test passed" : "Connection test found unavailable services",
      detail,
    ).catch((error: unknown) => {
      console.error("Could not record connection test activity", error);
    });
  }
  return NextResponse.json(body, { status });
}
