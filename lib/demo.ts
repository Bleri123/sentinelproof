// DEMO ONLY (DEMO_MODE=true): simulates an insider who edits the registry's off-chain storage.
//
// Verification reads the record from the registry, so editing our own database would change nothing.
// The realistic insider edits the registry's stored copy instead, and rewrites its stored checksum so the
// registry still looks consistent. Only the on-chain checksum, which this code never touches, exposes it:
// verification then ends in `proof_failed`.
//
// The registry (DCAP.Web) keeps one JSON file per version and an index, TARReceipts.csv:
//   <tarId>;<file id>;<checksum 0x + UPPERCASE hex>;<version>
import "server-only";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import canonicalize from "canonicalize";
import { db } from "./db";
import { logEvent } from "./assets";
import { runExclusive } from "./registry";
import type { IntegrityRecord } from "./types";

export const demoEnabled = () => process.env.DEMO_MODE === "true";

export class DemoError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface Receipt {
  tarId: string;
  fileId: string;
  checksum: string;
  version: number;
}

const RECEIPTS = "TARReceipts.csv";
const FILE_ID = /^[0-9a-f-]{36}$/i;

export function parseReceipts(csv: string): Receipt[] {
  return csv
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [tarId, fileId, checksum, version] = line.split(";");
      return { tarId, fileId, checksum, version: Number(version) };
    });
}

/** Replace the checksum of one receipt line, leaving every other byte of the index unchanged. */
export function replaceReceiptChecksum(csv: string, fileId: string, checksum: string): string {
  const lines = csv.split("\n");
  let found = 0;
  const out = lines.map((line) => {
    const parts = line.replace(/\r$/, "").split(";");
    if (parts[1] !== fileId) return line;
    found++;
    parts[2] = checksum;
    return parts.join(";") + (line.endsWith("\r") ? "\r" : "");
  });
  if (found !== 1) throw new DemoError(500, `Expected one receipt for ${fileId}, found ${found}`);
  return out.join("\n");
}

const registryChecksum = (text: string) => "0x" + createHash("sha256").update(text).digest("hex").toUpperCase();

function dataDir(): string {
  const dir = process.env.REGISTRY_DATA_DIR;
  if (!dir) throw new DemoError(503, "REGISTRY_DATA_DIR is not set, so the demo cannot reach the registry's storage");
  // Runtime-only path: nothing here should be traced into the build.
  return path.resolve(/* turbopackIgnore: true */ dir);
}

async function locate(assetId: string) {
  const asset = await db.asset.findUnique({
    where: { id: assetId },
    include: { versions: { orderBy: { version: "desc" }, take: 1 } },
  });
  if (!asset) throw new DemoError(404, "Asset not found");
  const current = asset.versions[0];
  if (asset.status !== "registered" || !asset.tarId || !current) {
    throw new DemoError(409, "Asset is not registered yet");
  }
  const dir = dataDir();
  const csv = await readFile(/* turbopackIgnore: true */ path.join(dir, RECEIPTS), "utf8").catch(() => {
    throw new DemoError(503, `Registry storage not found at ${dir}`);
  });
  const receipt = parseReceipts(csv).find((r) => r.tarId === asset.tarId && r.version === current.version);
  if (!receipt || !FILE_ID.test(receipt.fileId)) {
    throw new DemoError(404, `No stored record for ${asset.tarId} version ${current.version}`);
  }
  return { asset, current, dir, csv, receipt, recordPath: path.join(dir, `${receipt.fileId}.json`) };
}

export interface DemoResult {
  assetId: string;
  tarId: string;
  version: number;
  /** Checksum the registry now serves */
  registryChecksum: string;
  /** Checksum registered on-chain; never changed by the demo */
  originalChecksum: string;
  simulation: true;
  message: string;
}

/** Insider edit: the registry's copy now claims `fileHash`, with a checksum to match. The chain is untouched. */
export async function tamperRecord(assetId: string, fileHash: string): Promise<DemoResult> {
  // Same queue as registry writes, so we never rewrite the index while the registry appends to it.
  return runExclusive(async () => {
    const { asset, current, csv, receipt, recordPath, dir } = await locate(assetId);
    const stored = JSON.parse(await readFile(/* turbopackIgnore: true */ recordPath, "utf8")) as IntegrityRecord;
    const forged = canonicalize({ ...stored, fileHash })!;
    const checksum = registryChecksum(forged);
    await writeFile(/* turbopackIgnore: true */ recordPath, forged);
    await writeFile(/* turbopackIgnore: true */ path.join(dir, RECEIPTS), replaceReceiptChecksum(csv, receipt.fileId, checksum));
    await logEvent(
      "failure",
      `Demo: simulated insider edit of ${asset.name}`,
      `Registry copy of version ${current.version} now claims fingerprint ${fileHash.slice(0, 12)}…; on-chain checksum unchanged`,
      asset.id,
    );
    return {
      assetId: asset.id,
      tarId: asset.tarId!,
      version: current.version,
      registryChecksum: checksum.toLowerCase(),
      originalChecksum: current.checksum,
      simulation: true,
      message: "Simulated insider edit of the registry's stored record. The blockchain was not touched.",
    };
  });
}

/** Undo the insider edit: write back the record we registered, from our database. */
export async function restoreRecord(assetId: string): Promise<DemoResult> {
  return runExclusive(async () => {
    const { asset, current, csv, receipt, recordPath, dir } = await locate(assetId);
    const original = canonicalize(current.record)!;
    const checksum = registryChecksum(original);
    if (checksum.toLowerCase() !== current.checksum) {
      throw new DemoError(500, "Stored original does not match its registered checksum; not restoring");
    }
    await writeFile(/* turbopackIgnore: true */ recordPath, original);
    await writeFile(/* turbopackIgnore: true */ path.join(dir, RECEIPTS), replaceReceiptChecksum(csv, receipt.fileId, checksum));
    await logEvent("registration", `Demo: restored ${asset.name}`, `Registry copy of version ${current.version} restored`, asset.id);
    return {
      assetId: asset.id,
      tarId: asset.tarId!,
      version: current.version,
      registryChecksum: checksum.toLowerCase(),
      originalChecksum: current.checksum,
      simulation: true,
      message: "Registry copy restored to the registered record.",
    };
  });
}
