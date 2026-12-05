// Shared types: the API contract between the backend (Bleon) and the screens (Elton, Erjon).
// Build screens against these shapes with mock data until the real routes land.
// Full description: docs/api-contract.md

export type Category =
  | "Legal document"
  | "Financial record"
  | "Policy document"
  | "Software release"
  | "Audit log"
  | "Other digital asset";

export type RegistrationStatus = "pending" | "registered" | "failed";

export type Outcome =
  | "verified" // record proof holds AND file hash equals registered fileHash
  | "mismatch" // record proof holds, file hash differs
  | "proof_failed" // record checksum differs from the on-chain checksum
  | "pending" // registration not confirmed yet
  | "registry_unavailable" // registry or chain unreachable: never a success
  | "not_registered" // no record for this asset or fingerprint
  | "error"; // anything else, with a message

/** The JSON record we register. Sent to the registry as canonical JSON (JCS). */
export interface IntegrityRecord {
  type: "DocumentIntegrity" | "SoftwareReleaseIntegrity" | "AuditLogSnapshot" | "DigitalAssetIntegrity";
  assetId: string;
  category: Category;
  algorithm: "SHA-256";
  fileHash: string; // lowercase hex, 64 chars
  fileSize: number;
  fileName?: string; // optional: file names can be sensitive
  registeredAt: string; // ISO 8601 UTC
  status: "active";
}

export interface AssetVersion {
  version: number; // registry version, starts at 1
  fileHash: string;
  checksum: string; // registry checksum, 0x + lowercase hex
  registeredAt: string;
  fileName?: string;
  fileSize: number;
}

export interface Asset {
  id: string;
  name: string;
  category: Category;
  description?: string;
  status: RegistrationStatus;
  error?: string; // when status = failed
  updating: boolean;
  versionError?: string;
  tarId?: string; // urn:tar:eip155.31337:0x...
  contractAddress?: string;
  network: { chainId: number; name: string }; // { 31337, "Local Anvil" }
  currentVersion: number;
  versions: AssetVersion[];
  lastVerification?: { at: string; outcome: Outcome };
  createdAt: string;
}

export interface DemoResult {
  assetId: string;
  tarId: string;
  version: number;
  /** Checksum the Registry now serves. */
  registryChecksum: string;
  /** Checksum registered on-chain; never changed by the demo. */
  originalChecksum: string;
  simulation: true;
  message: string;
}

export type StepKey = "hash" | "fetch" | "recompute" | "chain" | "proof" | "compare";

export interface VerificationStep {
  key: StepKey;
  label: string;
  status: "ok" | "fail" | "skipped";
  detail?: string;
}

export interface VerificationResult {
  outcome: Outcome;
  message: string;
  assetId?: string;
  fileHash?: string; // the hash of the file being checked
  record?: { tarId: string; version: number; checksum: string; fileHash: string };
  recomputedChecksum?: string; // sha256(canonicalize(record.data)), computed by us
  onChainChecksum?: string; // getChecksum(version - 1)
  matchedOlderVersion?: number; // file matches a superseded version
  simulation?: boolean;
  steps: VerificationStep[];
  at: string;
}

export interface ActivityEvent {
  id: string;
  at: string;
  type: "registration" | "verification" | "mismatch" | "failure" | "version" | "connection";
  title: string;
  detail?: string;
  assetId?: string;
}

export interface Health {
  registry: { ok: boolean; url: string; message?: string };
  chain: {
    ok: boolean;
    name?: string;
    chainId?: number;
    expectedChainId?: number;
    blockNumber?: number;
    message?: string;
  };
  queueDepth: number;
}
