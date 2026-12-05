import type { Asset, Outcome, VerificationResult } from "./types";

export type ReceiptAsset = Pick<Asset, "id" | "name" | "contractAddress" | "network">;

export interface ProofReceiptAsset {
  id: string;
  name: string;
  contractAddress: string | null;
  chainId: number;
  networkName: string;
}

export interface ProofReceipt extends VerificationResult {
  asset: ProofReceiptAsset | null;
}

const OUTCOME_TITLES: Record<Outcome, string> = {
  verified: "File verified",
  mismatch: "Integrity mismatch",
  proof_failed: "Proof failed",
  pending: "Verification pending",
  registry_unavailable: "Registry unavailable",
  not_registered: "No registration found",
  error: "Verification error",
};

export function buildProofReceipt(result: VerificationResult, asset?: ReceiptAsset | null): ProofReceipt {
  return {
    outcome: result.outcome,
    message: result.message,
    ...(result.assetId === undefined ? {} : { assetId: result.assetId }),
    ...(result.fileHash === undefined ? {} : { fileHash: result.fileHash }),
    ...(result.record === undefined
      ? {}
      : {
          record: {
            tarId: result.record.tarId,
            version: result.record.version,
            checksum: result.record.checksum,
            fileHash: result.record.fileHash,
          },
        }),
    ...(result.recomputedChecksum === undefined ? {} : { recomputedChecksum: result.recomputedChecksum }),
    ...(result.onChainChecksum === undefined ? {} : { onChainChecksum: result.onChainChecksum }),
    ...(result.matchedOlderVersion === undefined ? {} : { matchedOlderVersion: result.matchedOlderVersion }),
    ...(result.simulation === undefined ? {} : { simulation: result.simulation }),
    steps: result.steps.map(({ key, label, status, detail }) => ({
      key,
      label,
      status,
      ...(detail === undefined ? {} : { detail }),
    })),
    at: result.at,
    asset: asset
      ? {
          id: asset.id,
          name: asset.name,
          contractAddress: asset.contractAddress ?? null,
          chainId: asset.network.chainId,
          networkName: asset.network.name,
        }
      : null,
  };
}

export function proofReceiptTitle(outcome: Outcome): string {
  return OUTCOME_TITLES[outcome];
}

export function proofReceiptFilename(receipt: ProofReceipt): string {
  const assetSlug = (receipt.asset?.name ?? "unmatched-asset")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "") || "unmatched-asset";
  const version = receipt.record?.version ?? "unknown";
  const date = new Date(receipt.at);
  const datePart = Number.isNaN(date.getTime()) ? "unknown-date" : date.toISOString().slice(0, 10);
  return `sentinelproof-proof-${assetSlug}-v${version}-${datePart}.json`;
}
