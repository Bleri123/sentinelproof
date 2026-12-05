import { NextResponse } from "next/server";
import { z } from "zod";
import { findAssetByFileHash, getAsset, saveVerification } from "@/lib/assets";
import { parseBody, sha256Hex } from "@/lib/http";
import { verifyFile } from "@/lib/proof";
import type { VerificationResult } from "@/lib/types";

const VerifyBody = z.object({
  assetId: z.string().min(1).optional(),
  fileHash: sha256Hex,
});

const result = (r: Omit<VerificationResult, "at" | "steps"> & Partial<VerificationResult>): VerificationResult => ({
  steps: [{ key: "hash", label: "Fingerprint received", status: "ok", detail: r.fileHash }],
  at: new Date().toISOString(),
  ...r,
});

// POST /api/verify { assetId?, fileHash } -> VerificationResult. Fails closed.
export async function POST(req: Request) {
  const body = await parseBody(req, VerifyBody);
  if ("response" in body) return body.response;
  const { assetId, fileHash } = body.data;

  const asset = assetId ? await getAsset(assetId) : await findAssetByFileHash(fileHash);

  let out: VerificationResult;
  if (!asset) {
    out = result({
      outcome: "not_registered",
      message: assetId ? "No asset with this id." : "No registered asset in this workspace has this fingerprint.",
      fileHash,
    });
  } else if (asset.status === "pending") {
    out = result({
      outcome: "pending",
      message: "Registration is not confirmed by the registry yet. Nothing can be verified until it is anchored.",
      assetId: asset.id,
      fileHash,
    });
  } else if (asset.status === "failed" || !asset.tarId) {
    out = result({
      outcome: "not_registered",
      message: "This asset's registration failed, so there is no registry record to verify against.",
      assetId: asset.id,
      fileHash,
    });
  } else {
    try {
      out = await verifyFile(asset, fileHash);
    } catch (e) {
      out = result({ outcome: "error", message: (e as Error).message, assetId: asset.id, fileHash });
    }
  }

  await saveVerification(out, asset?.name);
  return NextResponse.json(out);
}
