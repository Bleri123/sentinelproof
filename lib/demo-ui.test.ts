import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isDemoAsset, isDemoResult, MODIFIED_CONTRACT, ORIGINAL_CONTRACT } from "./demo-ui";

describe("demo contract samples", () => {
  it("uses the repository's original and modified demo agreements verbatim", () => {
    expect(ORIGINAL_CONTRACT).toBe(readFileSync(new URL("../samples/service-agreement-SA-2026-118.txt", import.meta.url), "utf8"));
    expect(MODIFIED_CONTRACT).toBe(readFileSync(new URL("../samples/service-agreement-SA-2026-118-TAMPERED.txt", import.meta.url), "utf8"));
  });

  it("changes only the payment amount between the original and modified text", () => {
    const originalLines = ORIGINAL_CONTRACT.split("\n");
    const modifiedLines = MODIFIED_CONTRACT.split("\n");
    const changedLines = originalLines.flatMap((line, index) => line === modifiedLines[index] ? [] : [index]);

    expect(changedLines).toHaveLength(1);
    expect(originalLines[changedLines[0]]).toContain("EUR 5,000.00");
    expect(modifiedLines[changedLines[0]]).toContain("EUR 15,000.00");
  });
});

describe("demo API response guards", () => {
  it("accepts registration states needed by the guided flow", () => {
    expect(isDemoAsset({ id: "asset-1", name: "Agreement", status: "pending" })).toBe(true);
    expect(isDemoAsset({ id: "asset-1", name: "Agreement", status: "registered" })).toBe(true);
    expect(isDemoAsset({ id: "asset-1", name: "Agreement", status: "unknown" })).toBe(false);
  });

  it("accepts only explicit simulation responses from demo endpoints", () => {
    const response = {
      assetId: "asset-1",
      tarId: "urn:tar:test",
      version: 1,
      registryChecksum: `0x${"a".repeat(64)}`,
      originalChecksum: `0x${"b".repeat(64)}`,
      simulation: true,
      message: "Registry copy changed.",
    };

    expect(isDemoResult(response)).toBe(true);
    expect(isDemoResult({ ...response, simulation: false })).toBe(false);
    expect(isDemoResult({ ...response, version: 0 })).toBe(false);
  });
});
