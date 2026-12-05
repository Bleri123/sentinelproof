import { NextResponse } from "next/server";
import { getAsset } from "@/lib/assets";
import { fail } from "@/lib/http";
import { verifyRecord } from "@/lib/proof";

// GET /api/proof/:assetId?version=N -> record-only proof (no file)
export async function GET(req: Request, { params }: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await params;
  const asset = await getAsset(assetId);
  if (!asset) return fail(404, "Asset not found");
  if (asset.status !== "registered" || !asset.tarId) return fail(409, "Asset is not registered");
  const v = new URL(req.url).searchParams.get("version");
  const version = v ? Number(v) : undefined;
  if (version !== undefined && (!Number.isInteger(version) || version < 1 || version > asset.currentVersion)) {
    return fail(400, `version must be between 1 and ${asset.currentVersion}`);
  }
  return NextResponse.json(await verifyRecord(asset, version));
}
