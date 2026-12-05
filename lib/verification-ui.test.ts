import { describe, expect, it } from "vitest";
import type { VerificationResult, VerificationStep } from "./types";
import {
  completeVerificationSteps,
  failClosedRecordProof,
  failClosedVerification,
  outcomeTone,
} from "./verification-ui";

const successfulSteps: VerificationStep[] = [
  { key: "hash", label: "Hash", status: "ok" },
  { key: "fetch", label: "Fetch", status: "ok" },
  { key: "recompute", label: "Recompute", status: "ok" },
  { key: "chain", label: "Chain", status: "ok" },
  { key: "proof", label: "Proof", status: "ok" },
  { key: "compare", label: "Compare", status: "ok" },
];

const verifiedResult: VerificationResult = {
  outcome: "verified",
  message: "File verified",
  fileHash: "a".repeat(64),
  record: {
    tarId: "urn:tar:test",
    version: 1,
    checksum: `0x${"b".repeat(64)}`,
    fileHash: "a".repeat(64),
  },
  recomputedChecksum: "b".repeat(64),
  onChainChecksum: `0x${"B".repeat(64)}`,
  steps: successfulSteps,
  at: "2026-12-05T00:00:00.000Z",
};

describe("completeVerificationSteps", () => {
  it("shows all six steps and marks checks not reached as skipped", () => {
    const steps = completeVerificationSteps([
      { key: "hash", label: "Fingerprint received", status: "ok" },
      { key: "fetch", label: "Retrieve record", status: "fail" },
    ]);

    expect(steps.map(({ key, status }) => [key, status])).toEqual([
      ["hash", "ok"],
      ["fetch", "fail"],
      ["recompute", "skipped"],
      ["chain", "skipped"],
      ["proof", "skipped"],
      ["compare", "skipped"],
    ]);
  });
});

describe("failClosedVerification", () => {
  it("preserves verified only when all checks and returned hashes agree", () => {
    expect(failClosedVerification(verifiedResult).outcome).toBe("verified");
  });

  it("downgrades an inconsistent verified response to an error", () => {
    const result = failClosedVerification({
      ...verifiedResult,
      steps: successfulSteps.filter((step) => step.key !== "proof"),
    });

    expect(result.outcome).toBe("error");
    expect(result.message).toMatch(/No verified result/);
  });

  it("preserves a mismatch only after proof passes and fingerprints differ", () => {
    const result = failClosedVerification({
      ...verifiedResult,
      outcome: "mismatch",
      fileHash: "c".repeat(64),
      steps: successfulSteps.map((step) => (
        step.key === "compare" ? { ...step, status: "fail" } : step
      )),
    });

    expect(result.outcome).toBe("mismatch");
  });

  it("does not claim a file mismatch when the record proof failed", () => {
    const result = failClosedVerification({
      ...verifiedResult,
      outcome: "mismatch",
      fileHash: "c".repeat(64),
      steps: successfulSteps.map((step) => (
        step.key === "proof"
          ? { ...step, status: "fail" }
          : step.key === "compare"
            ? { ...step, status: "skipped" }
            : step
      )),
    });

    expect(result.outcome).toBe("error");
  });

  it("never promotes a service error to verified", () => {
    const result = failClosedVerification({
      ...verifiedResult,
      outcome: "registry_unavailable",
      message: "Registry is down",
    });

    expect(result.outcome).toBe("registry_unavailable");
  });
});

describe("outcomeTone", () => {
  it("keeps unavailable and error results out of the success presentation", () => {
    expect(outcomeTone("registry_unavailable")).toBe("warning");
    expect(outcomeTone("error")).toBe("danger");
    expect(outcomeTone("verified")).toBe("success");
  });
});

describe("failClosedRecordProof", () => {
  it("accepts a complete matching record proof without requiring a file comparison", () => {
    const result = failClosedRecordProof({
      ...verifiedResult,
      steps: successfulSteps.filter((step) => step.key !== "hash" && step.key !== "compare"),
    }, 1);

    expect(result.outcome).toBe("verified");
  });

  it("rejects a proof-only success without matching checksum evidence", () => {
    const result = failClosedRecordProof({
      ...verifiedResult,
      onChainChecksum: "f".repeat(64),
      steps: successfulSteps.filter((step) => step.key !== "hash" && step.key !== "compare"),
    }, 1);

    expect(result.outcome).toBe("error");
  });

  it("rejects a valid proof response for a different version", () => {
    const result = failClosedRecordProof({
      ...verifiedResult,
      record: { ...verifiedResult.record!, version: 2 },
      steps: successfulSteps.filter((step) => step.key !== "hash" && step.key !== "compare"),
    }, 1);

    expect(result.outcome).toBe("error");
    expect(result.message).toMatch(/No proof result was trusted/);
  });
});
