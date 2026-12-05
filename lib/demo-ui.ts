import type { Asset, DemoResult } from "./types";

export const ORIGINAL_CONTRACT = [
  "SAMPLE DOCUMENT - fictional parties, for the SentinelProof demo only",
  "",
  "SERVICE AGREEMENT  No. SA-2026-118",
  "",
  "Client:    Arbana Logistics L.L.C. (fictional)",
  "Provider:  Dardania Freight Sh.p.k. (fictional)",
  "",
  "1. Scope",
  "   Cold-chain transport on the Prishtina - Skopje route, 12 runs per year.",
  "",
  "2. Payment",
  "   EUR 5,000.00 (five thousand euro), due 30 days after each invoice.",
  "",
  "3. Term",
  "   1 January 2027 - 31 December 2027.",
  "",
  "4. Termination",
  "   Either party may terminate with 60 days' written notice.",
  "",
  "Signed: 4 December 2026",
  "",
].join("\n");

export const MODIFIED_CONTRACT = ORIGINAL_CONTRACT.replace(
  "EUR 5,000.00 (five thousand euro)",
  "EUR 15,000.00 (fifteen thousand euro)",
);

export type DemoAsset = Pick<Asset, "id" | "name" | "status"> & Pick<Asset, "error">;

export function isDemoAsset(value: unknown): value is DemoAsset {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "name" in value &&
    typeof value.name === "string" &&
    "status" in value &&
    (value.status === "pending" || value.status === "registered" || value.status === "failed") &&
    (!("error" in value) || value.error === undefined || typeof value.error === "string")
  );
}

export function isDemoResult(value: unknown): value is DemoResult {
  return (
    typeof value === "object" &&
    value !== null &&
    "assetId" in value &&
    typeof value.assetId === "string" &&
    "tarId" in value &&
    typeof value.tarId === "string" &&
    "version" in value &&
    typeof value.version === "number" &&
    Number.isInteger(value.version) &&
    value.version > 0 &&
    "registryChecksum" in value &&
    typeof value.registryChecksum === "string" &&
    "originalChecksum" in value &&
    typeof value.originalChecksum === "string" &&
    "simulation" in value &&
    value.simulation === true &&
    "message" in value &&
    typeof value.message === "string"
  );
}
