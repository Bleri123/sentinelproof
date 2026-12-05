import type { Outcome, VerificationResult, VerificationStep } from "./types";

export const VERIFICATION_STEP_ORDER: Array<Pick<VerificationStep, "key" | "label">> = [
  { key: "hash", label: "Fingerprint received" },
  { key: "fetch", label: "Retrieve Registry record" },
  { key: "recompute", label: "Recompute record checksum" },
  { key: "chain", label: "Read on-chain checksum" },
  { key: "proof", label: "Check record against chain" },
  { key: "compare", label: "Compare file fingerprint" },
];

const OUTCOMES: Outcome[] = [
  "verified",
  "mismatch",
  "proof_failed",
  "pending",
  "registry_unavailable",
  "not_registered",
  "error",
];
const STEP_KEYS = VERIFICATION_STEP_ORDER.map(({ key }) => key);
const STEP_STATUSES: VerificationStep["status"][] = ["ok", "fail", "skipped"];

export type OutcomeTone = "success" | "warning" | "neutral" | "danger";

const OUTCOME_TONES: Record<Outcome, OutcomeTone> = {
  verified: "success",
  mismatch: "danger",
  proof_failed: "danger",
  pending: "warning",
  registry_unavailable: "warning",
  not_registered: "neutral",
  error: "danger",
};

export function outcomeTone(outcome: Outcome): OutcomeTone {
  return OUTCOME_TONES[outcome];
}

function isVerificationStep(value: unknown): value is VerificationStep {
  if (typeof value !== "object" || value === null) return false;
  return (
    "key" in value &&
    typeof value.key === "string" &&
    STEP_KEYS.some((key) => key === value.key) &&
    "label" in value &&
    typeof value.label === "string" &&
    "status" in value &&
    typeof value.status === "string" &&
    STEP_STATUSES.some((status) => status === value.status) &&
    (!("detail" in value) || value.detail === undefined || typeof value.detail === "string")
  );
}

function isChecksumRecord(value: unknown): value is NonNullable<VerificationResult["record"]> {
  if (typeof value !== "object" || value === null) return false;
  return (
    "tarId" in value &&
    typeof value.tarId === "string" &&
    "version" in value &&
    typeof value.version === "number" &&
    "checksum" in value &&
    typeof value.checksum === "string" &&
    "fileHash" in value &&
    typeof value.fileHash === "string"
  );
}

export function isVerificationResult(value: unknown): value is VerificationResult {
  if (typeof value !== "object" || value === null) return false;
  return (
    "outcome" in value &&
    typeof value.outcome === "string" &&
    OUTCOMES.some((outcome) => outcome === value.outcome) &&
    "message" in value &&
    typeof value.message === "string" &&
    "steps" in value &&
    Array.isArray(value.steps) &&
    value.steps.every(isVerificationStep) &&
    "at" in value &&
    typeof value.at === "string" &&
    (!("assetId" in value) || value.assetId === undefined || typeof value.assetId === "string") &&
    (!("fileHash" in value) || value.fileHash === undefined || typeof value.fileHash === "string") &&
    (!("record" in value) || value.record === undefined || isChecksumRecord(value.record)) &&
    (!("recomputedChecksum" in value) || value.recomputedChecksum === undefined || typeof value.recomputedChecksum === "string") &&
    (!("onChainChecksum" in value) || value.onChainChecksum === undefined || typeof value.onChainChecksum === "string") &&
    (!("matchedOlderVersion" in value) || value.matchedOlderVersion === undefined || typeof value.matchedOlderVersion === "number") &&
    (!("simulation" in value) || value.simulation === undefined || typeof value.simulation === "boolean")
  );
}

export function completeVerificationSteps(steps: VerificationStep[]): VerificationStep[] {
  const stepsByKey = new Map(steps.map((step) => [step.key, step]));
  return VERIFICATION_STEP_ORDER.map(({ key, label }) => (
    stepsByKey.get(key) ?? { key, label, status: "skipped" }
  ));
}

function normalizedHex(value: string) {
  return value.toLowerCase().replace(/^0x/, "");
}

function hasExpectedProof(result: VerificationResult) {
  const steps = completeVerificationSteps(result.steps);
  const status = (key: VerificationStep["key"]) => steps.find((step) => step.key === key)?.status;
  const checksumValues = [
    result.record?.checksum,
    result.recomputedChecksum,
    result.onChainChecksum,
  ];

  return (
    steps.every((step) => status(step.key) === "ok") &&
    Boolean(result.fileHash && result.record?.fileHash) &&
    normalizedHex(result.fileHash ?? "") === normalizedHex(result.record?.fileHash ?? "") &&
    checksumValues.every((checksum) => typeof checksum === "string" && checksum.length > 0) &&
    new Set(checksumValues.map((checksum) => normalizedHex(checksum ?? ""))).size === 1
  );
}

function hasExpectedMismatch(result: VerificationResult) {
  const steps = completeVerificationSteps(result.steps);
  const status = (key: VerificationStep["key"]) => steps.find((step) => step.key === key)?.status;
  const checksums = [result.record?.checksum, result.recomputedChecksum, result.onChainChecksum];
  return (
    status("hash") === "ok" &&
    status("fetch") === "ok" &&
    status("recompute") === "ok" &&
    status("chain") === "ok" &&
    status("proof") === "ok" &&
    status("compare") === "fail" &&
    Boolean(result.fileHash && result.record?.fileHash) &&
    normalizedHex(result.fileHash ?? "") !== normalizedHex(result.record?.fileHash ?? "") &&
    checksums.every((checksum) => typeof checksum === "string" && checksum.length > 0) &&
    new Set(checksums.map((checksum) => normalizedHex(checksum ?? ""))).size === 1
  );
}

function hasExpectedProofFailure(result: VerificationResult) {
  const steps = completeVerificationSteps(result.steps);
  const status = (key: VerificationStep["key"]) => steps.find((step) => step.key === key)?.status;
  return (
    status("fetch") === "ok" &&
    status("recompute") === "ok" &&
    status("chain") === "ok" &&
    status("proof") === "fail" &&
    status("compare") === "skipped" &&
    Boolean(result.recomputedChecksum && result.onChainChecksum) &&
    normalizedHex(result.recomputedChecksum ?? "") !== normalizedHex(result.onChainChecksum ?? "")
  );
}

function hasExpectedRecordProof(result: VerificationResult, expectedVersion: number) {
  const steps = completeVerificationSteps(result.steps);
  const status = (key: VerificationStep["key"]) => steps.find((step) => step.key === key)?.status;
  const checksums = [result.record?.checksum, result.recomputedChecksum, result.onChainChecksum];
  return (
    result.record?.version === expectedVersion &&
    status("fetch") === "ok" &&
    status("recompute") === "ok" &&
    status("chain") === "ok" &&
    status("proof") === "ok" &&
    checksums.every((checksum) => typeof checksum === "string" && checksum.length > 0) &&
    new Set(checksums.map((checksum) => normalizedHex(checksum ?? ""))).size === 1
  );
}

function hasExpectedRecordProofFailure(result: VerificationResult, expectedVersion: number) {
  const steps = completeVerificationSteps(result.steps);
  const status = (key: VerificationStep["key"]) => steps.find((step) => step.key === key)?.status;
  return (
    result.record?.version === expectedVersion &&
    status("fetch") === "ok" &&
    status("recompute") === "ok" &&
    status("chain") === "ok" &&
    status("proof") === "fail" &&
    Boolean(result.record?.checksum && result.recomputedChecksum) &&
    normalizedHex(result.record?.checksum ?? "") === normalizedHex(result.recomputedChecksum ?? "") &&
    Boolean(result.recomputedChecksum && result.onChainChecksum) &&
    normalizedHex(result.recomputedChecksum ?? "") !== normalizedHex(result.onChainChecksum ?? "")
  );
}

export function failClosedVerification(result: VerificationResult): VerificationResult {
  const steps = completeVerificationSteps(result.steps);
  const inconsistent =
    (result.outcome === "verified" && !hasExpectedProof(result)) ||
    (result.outcome === "mismatch" && !hasExpectedMismatch(result)) ||
    (result.outcome === "proof_failed" && !hasExpectedProofFailure(result));
  if (inconsistent) {
    return {
      ...result,
      outcome: "error",
      message: "The verification response did not match the required proof sequence. No verified result was produced.",
      steps,
    };
  }
  return { ...result, steps };
}

export function failClosedRecordProof(result: VerificationResult, expectedVersion: number): VerificationResult {
  const valid =
    (result.outcome === "verified" && hasExpectedRecordProof(result, expectedVersion)) ||
    (result.outcome === "proof_failed" && hasExpectedRecordProofFailure(result, expectedVersion));
  if ((result.outcome === "verified" || result.outcome === "proof_failed") && !valid) {
    return {
      ...result,
      outcome: "error",
      message: "The record-proof response did not match the required checks. No proof result was trusted.",
      steps: completeVerificationSteps(result.steps),
    };
  }
  return { ...result, steps: completeVerificationSteps(result.steps) };
}
