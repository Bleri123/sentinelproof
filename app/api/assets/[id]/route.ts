import { NextResponse } from "next/server";
import { getAsset, getVerifications } from "@/lib/assets";
import { fail } from "@/lib/http";

// GET /api/assets/:id -> Asset + verifications (newest first)
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const asset = await getAsset(id);
  if (!asset) return fail(404, "Asset not found");
  return NextResponse.json({ ...asset, verifications: await getVerifications(id) });
}
