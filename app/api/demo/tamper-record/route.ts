import { NextResponse } from "next/server";
import { z } from "zod";
import { DemoError, demoEnabled, tamperRecord } from "@/lib/demo";
import { fail, parseBody, sha256Hex } from "@/lib/http";

const Body = z.object({ assetId: z.string().min(1), fileHash: sha256Hex });

// POST /api/demo/tamper-record  (DEMO_MODE only)
// Simulates an insider who rewrites the registry's stored record and checksum. Never touches the chain.
export async function POST(req: Request) {
  if (!demoEnabled()) return fail(404, "Not found");
  const body = await parseBody(req, Body);
  if ("response" in body) return body.response;
  try {
    return NextResponse.json(await tamperRecord(body.data.assetId, body.data.fileHash));
  } catch (e) {
    if (e instanceof DemoError) return fail(e.status, e.message);
    throw e;
  }
}
