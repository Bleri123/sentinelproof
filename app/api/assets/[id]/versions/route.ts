import { after, NextResponse } from "next/server";
import { z } from "zod";
import { ConflictError, markUpdating, runVersionUpdate } from "@/lib/assets";
import { fail, parseBody, sha256Hex } from "@/lib/http";

const VersionBody = z.object({
  fileName: z.string().trim().max(255).optional(),
  fileSize: z.number().int().nonnegative(),
  fileHash: sha256Hex,
});

// POST /api/assets/:id/versions -> 202 Asset (updating). Registry PUT runs in the background.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await parseBody(req, VersionBody);
  if ("response" in body) return body.response;
  try {
    const asset = await markUpdating(id);
    after(() => runVersionUpdate(id, body.data));
    return NextResponse.json(asset, { status: 202 });
  } catch (e) {
    if (e instanceof ConflictError) return fail(e.message === "Asset not found" ? 404 : 409, e.message);
    throw e;
  }
}
