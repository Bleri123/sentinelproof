import type { ActivityEvent, Asset, VerificationResult } from "./types";

export const MOCK_ASSETS: Asset[] = [
  {
    id: "ast_service_agreement",
    name: "Service Agreement SA-2026-118",
    category: "Legal document",
    status: "registered",
    updating: false,
    tarId: "urn:tar:eip155.31337:0x5fbdb2315678afecb367f032d93f642f64180aa3",
    contractAddress: "0x5fbdb2315678afecb367f032d93f642f64180aa3",
    network: { chainId: 31337, name: "Local Anvil" },
    currentVersion: 1,
    versions: [{
      version: 1,
      fileHash: "97eb4a91b6b3ab63311e1148e7b9e9609c6e9ff9f226660cfd6be91106adb929",
      checksum: "0xcd4657e4c77cacf700d105f5aa5c74aa720a22954d1d4c75cae87ebcd9437f29",
      registeredAt: "2026-12-05T12:04:59.500Z",
      fileName: "service-agreement.pdf",
      fileSize: 48213,
    }],
    lastVerification: { at: "2026-12-05T12:21:18.000Z", outcome: "verified" },
    createdAt: "2026-12-05T12:04:59.500Z",
  },
  {
    id: "ast_policy",
    name: "Information Security Policy",
    category: "Policy document",
    status: "registered",
    updating: false,
    tarId: "urn:tar:eip155.31337:0x8bc1e4d6da6cc9cbf5f8b32831a3d4ed8df3e401",
    network: { chainId: 31337, name: "Local Anvil" },
    currentVersion: 2,
    versions: [{
      version: 2,
      fileHash: "54834eac6c65d0a3f1bb5dfd5e8d41d99fe8b3e4f75d16af08e432d7ee80e2",
      checksum: "0x9e92f2fd74bc5c5ee6ecf9d0e27b86b5b5c4d1f7c89fe9a4b7e",
      registeredAt: "2026-12-05T11:48:20.000Z",
      fileSize: 128440,
    }],
    lastVerification: { at: "2026-12-05T12:18:02.000Z", outcome: "mismatch" },
    createdAt: "2026-12-04T09:30:00.000Z",
  },
];

export const MOCK_ACTIVITY: ActivityEvent[] = [
  { id: "evt_1", at: "2026-12-05T12:21:18.000Z", type: "verification", title: "Verification passed", detail: "Service Agreement SA-2026-118", assetId: "ast_service_agreement" },
  { id: "evt_2", at: "2026-12-05T12:18:02.000Z", type: "mismatch", title: "Integrity mismatch", detail: "Policy document fingerprint differs", assetId: "ast_policy" },
  { id: "evt_3", at: "2026-12-05T12:11:44.000Z", type: "registration", title: "Asset registered", detail: "Q3 2026 Financial Summary", assetId: "ast_financial" },
  { id: "evt_4", at: "2026-12-05T11:48:20.000Z", type: "version", title: "New version registered", detail: "Information Security Policy · version 2", assetId: "ast_policy" },
];

export const MOCK_PROOF_FAILED: VerificationResult = {
  outcome: "proof_failed",
  message: "The stored record no longer matches the on-chain checksum.",
  recomputedChecksum: "0xcd4657e4c77cacf700d105f5aa5c74aa720a22954d1d4c75cae87ebcd9437f29",
  onChainChecksum: "0xcd4657e4c77cacf700d105f5aa5c74aa720a22954d1d4c75cae87ebcd9437f29",
  at: "2026-12-05T12:21:18.000Z",
  steps: [
    { key: "hash", label: "File hash received", status: "ok" },
    { key: "fetch", label: "Record fetched", status: "ok" },
    { key: "recompute", label: "Record checksum recomputed", status: "ok" },
    { key: "chain", label: "On-chain checksum read", status: "ok" },
    { key: "proof", label: "Record proof", status: "fail", detail: "Checksums differ" },
    { key: "compare", label: "File comparison", status: "skipped" },
  ],
};
