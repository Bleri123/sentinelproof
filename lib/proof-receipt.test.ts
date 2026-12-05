import { describe, expect, it } from "vitest";
import type { Asset, Outcome, VerificationResult } from "./types";
import { buildProofReceipt, proofReceiptFilename, proofReceiptTitle } from "./proof-receipt";

const result: VerificationResult = {
  outcome: "error",
  message: "Independent proof module not implemented yet. No verification result.",
  assetId: "asset-1",
  fileHash: "a".repeat(64),
  record: {
    tarId: "urn:tar:eip155.31337:0x1234",
    version: 2,
    checksum: `0x${"b".repeat(64)}`,
    fileHash: "c".repeat(64),
  },
  recomputedChecksum: "d".repeat(64),
  onChainChecksum: `0x${"e".repeat(64)}`,
  steps: [
    { key: "hash", label: "Fingerprint received", status: "ok" },
    { key: "fetch", label: "Retrieve Registry record", status: "fail", detail: "Not available" },
  ],
  at: "2026-12-05T16:00:00.000Z",
};

const asset: Pick<Asset, "id" | "name" | "contractAddress" | "network"> = {
  id: "asset-1",
  name: "Service Agreement SA-2026-118",
  contractAddress: "0x1234567890abcdef",
  network: { chainId: 31337, name: "Local Anvil" },
};

describe("buildProofReceipt", () => {
  it("preserves the verification result and adds the available asset metadata", () => {
    const receipt = buildProofReceipt(result, asset);

    expect(receipt).toMatchObject({
      ...result,
      asset: {
        id: "asset-1",
        name: "Service Agreement SA-2026-118",
        contractAddress: "0x1234567890abcdef",
        chainId: 31337,
        networkName: "Local Anvil",
      },
    });
    expect(receipt).not.toHaveProperty("fileName");
  });

  it("keeps unavailable asset details explicit instead of inventing metadata", () => {
    expect(buildProofReceipt({ ...result, outcome: "not_registered" }).asset).toBeNull();
    expect(buildProofReceipt(result, { ...asset, contractAddress: undefined }).asset?.contractAddress).toBeNull();
  });

  it("does not export unmodeled properties such as the local file name", () => {
    const resultWithPrivateFileName = { ...result, fileName: "private-agreement.pdf" };
    expect(buildProofReceipt(resultWithPrivateFileName, asset)).not.toHaveProperty("fileName");
  });

  it("preserves an explicit simulation flag without adding one to ordinary results", () => {
    expect(buildProofReceipt({ ...result, simulation: true }, asset).simulation).toBe(true);
    expect(buildProofReceipt(result, asset)).not.toHaveProperty("simulation");
  });
});

describe("proofReceiptTitle", () => {
  it.each([
    ["error", "Verification error"],
    ["registry_unavailable", "Registry unavailable"],
    ["pending", "Verification pending"],
    ["proof_failed", "Proof failed"],
    ["mismatch", "Integrity mismatch"],
    ["not_registered", "No registration found"],
    ["verified", "File verified"],
  ] satisfies Array<[Outcome, string]>)("labels %s explicitly", (outcome, title) => {
    expect(proofReceiptTitle(outcome)).toBe(title);
  });
});

describe("proofReceiptFilename", () => {
  it("uses a safe asset slug, the result version, and the result date", () => {
    expect(proofReceiptFilename(buildProofReceipt(result, asset))).toBe(
      "sentinelproof-proof-service-agreement-sa-2026-118-v2-2026-12-05.json",
    );
  });

  it("uses explicit fallbacks when the result has no asset, version, or valid date", () => {
    const receipt = buildProofReceipt({ ...result, at: "not-a-date", record: undefined });
    expect(proofReceiptFilename(receipt)).toBe(
      "sentinelproof-proof-unmatched-asset-vunknown-unknown-date.json",
    );
  });
});
