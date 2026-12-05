// Independent proof module. OWNER: Erjon, issue #11.
//
// This file is a fail-closed placeholder so the API routes compile and run.
// Replace the bodies; keep the signatures (the /api/verify and /api/proof routes call them).
//
// Facts from docs/spike-results.md:
//  - recomputed = "0x" + sha256(canonicalize(record.data))  must equal record.checksum (lowercased)
//  - on-chain   = tarContract(tarId).getChecksum(version - 1)   (0-based on-chain)
//  - compare everything lowercased; any network error => "registry_unavailable", never "verified"
// Helpers ready to use: registry.get / registry.getVersion (lib/registry.ts), tarContract (lib/chain.ts).
import "server-only";
import type { Asset, VerificationResult, VerificationStep } from "./types";

const notImplemented = (steps: VerificationStep[], assetId: string, fileHash?: string): VerificationResult => ({
  outcome: "error",
  message: "Independent proof module not implemented yet (issue #11). No verification result.",
  assetId,
  fileHash,
  steps,
  at: new Date().toISOString(),
});

/** Record proof first, then compare the file fingerprint. */
export async function verifyFile(asset: Asset, fileHash: string): Promise<VerificationResult> {
  return notImplemented(
    [
      { key: "hash", label: "Fingerprint received", status: "ok", detail: fileHash },
      { key: "fetch", label: "Retrieve registry record", status: "skipped" },
      { key: "recompute", label: "Recompute record checksum", status: "skipped" },
      { key: "chain", label: "Read on-chain checksum", status: "skipped" },
      { key: "proof", label: "Check record against chain", status: "skipped" },
      { key: "compare", label: "Compare file fingerprint", status: "skipped" },
    ],
    asset.id,
    fileHash,
  );
}

/** Record-only proof for one version (default: current). */
export async function verifyRecord(asset: Asset, version?: number): Promise<VerificationResult> {
  void version;
  return notImplemented(
    [
      { key: "fetch", label: "Retrieve registry record", status: "skipped" },
      { key: "recompute", label: "Recompute record checksum", status: "skipped" },
      { key: "chain", label: "Read on-chain checksum", status: "skipped" },
      { key: "proof", label: "Check record against chain", status: "skipped" },
    ],
    asset.id,
  );
}
