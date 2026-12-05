import { NextResponse } from "next/server";
import { z } from "zod";
import { DemoError, demoEnabled, restoreRecord } from "@/lib/demo";
import { fail, parseBody } from "@/lib/http";

const Body = z.object({ assetId: z.string().min(1) });

// POST /api/demo/restore-record  (DEMO_MODE only): undo the simulated insider edit.
export async function POST(req: Request) {
  if (!demoEnabled()) return fail(404, "Not found");
  const body = await parseBody(req, Body);
  if ("response" in body) return body.response;
  try {
    return NextResponse.json(await restoreRecord(body.data.assetId));
  } catch (e) {
    if (e instanceof DemoError) return fail(e.status, e.message);
    throw e;
  }
}
