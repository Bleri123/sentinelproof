// Asset service: registration, versions, verification bookkeeping and DTO mapping.
import "server-only";
import { createHash } from "node:crypto";
import canonicalize from "canonicalize";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { CHAIN_ID, NETWORK_NAME } from "./chain";
import { contractAddressOf, normaliseChecksum, registry } from "./registry";
import type { ActivityEvent, Asset, Category, IntegrityRecord, Outcome, VerificationResult } from "./types";

export const CATEGORIES: Category[] = [
  "Legal document",
  "Financial record",
  "Policy document",
  "Software release",
  "Audit log",
  "Other digital asset",
];

const RECORD_TYPE: Record<Category, IntegrityRecord["type"]> = {
  "Legal document": "DocumentIntegrity",
  "Financial record": "DocumentIntegrity",
  "Policy document": "DocumentIntegrity",
  "Software release": "SoftwareReleaseIntegrity",
  "Audit log": "AuditLogSnapshot",
  "Other digital asset": "DigitalAssetIntegrity",
};

export interface FileInfo {
  fileHash: string;
  fileSize: number;
  fileName?: string;
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function buildRecord(
  asset: { id: string; category: string; includeFileName: boolean },
  file: FileInfo,
  registeredAt: string,
): IntegrityRecord {
  const category = asset.category as Category;
  return {
    type: RECORD_TYPE[category] ?? "DigitalAssetIntegrity",
    assetId: asset.id,
    category,
    algorithm: "SHA-256",
    fileHash: file.fileHash,
    fileSize: file.fileSize,
    ...(asset.includeFileName && file.fileName ? { fileName: file.fileName } : {}),
    registeredAt,
    status: "active",
  };
}

export async function logEvent(type: ActivityEvent["type"], title: string, detail?: string, assetId?: string) {
  await db.activityEvent.create({ data: { type, title, detail, assetId } });
}

// ---------- DTO mapping (database row -> lib/types.ts) ----------

const assetInclude = {
  versions: { orderBy: { version: "asc" } },
  verifications: { orderBy: { createdAt: "desc" }, take: 1 },
} satisfies Prisma.AssetInclude;
type AssetRow = Prisma.AssetGetPayload<{ include: typeof assetInclude }>;

export function toAsset(a: AssetRow): Asset {
  const last = a.verifications[0];
  return {
    id: a.id,
    name: a.name,
    category: a.category as Category,
    description: a.description ?? undefined,
    status: a.status as Asset["status"],
    error: a.error ?? undefined,
    updating: a.updating,
    versionError: a.versionError ?? undefined,
    tarId: a.tarId ?? undefined,
    contractAddress: a.contractAddress ?? undefined,
    network: { chainId: a.chainId, name: NETWORK_NAME },
    currentVersion: a.currentVersion,
    versions: a.versions.map((v) => ({
      version: v.version,
      fileHash: v.fileHash,
      checksum: v.checksum,
      registeredAt: v.registeredAt.toISOString(),
      fileName: v.fileName ?? undefined,
      fileSize: v.fileSize,
    })),
    lastVerification: last ? { at: last.createdAt.toISOString(), outcome: last.outcome as Outcome } : undefined,
    createdAt: a.createdAt.toISOString(),
  };
}

// ---------- Queries ----------

export interface ListQuery {
  q?: string;
  category?: string;
  status?: string;
  sort?: "createdAt" | "name";
  order?: "asc" | "desc";
}

export async function listAssets(query: ListQuery): Promise<Asset[]> {
  const rows = await db.asset.findMany({
    where: {
      ...(query.q ? { name: { contains: query.q, mode: "insensitive" } } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.status ? { status: query.status } : {}),
    },
    orderBy: { [query.sort ?? "createdAt"]: query.order ?? "desc" },
    include: assetInclude,
    take: 500,
  });
  return rows.map(toAsset);
}

export async function getAsset(id: string): Promise<Asset | null> {
  const row = await db.asset.findUnique({ where: { id }, include: assetInclude });
  return row ? toAsset(row) : null;
}

export async function getVerifications(assetId: string): Promise<VerificationResult[]> {
  const rows = await db.verification.findMany({ where: { assetId }, orderBy: { createdAt: "desc" }, take: 100 });
  return rows.map((r) => r.result as unknown as VerificationResult);
}

/** Latest registered asset whose current or older version has this fingerprint. */
export async function findAssetByFileHash(fileHash: string): Promise<Asset | null> {
  const v = await db.assetVersion.findFirst({ where: { fileHash }, orderBy: { registeredAt: "desc" } });
  return v ? getAsset(v.assetId) : null;
}

// ---------- Registration (registry POST) ----------

export interface RegisterInput extends FileInfo {
  name: string;
  category: Category;
  description?: string;
  includeFileName: boolean;
}

/** Creates the asset as pending. Call runRegistration() afterwards (in the background). */
export async function createPendingAsset(input: RegisterInput): Promise<Asset> {
  const row = await db.asset.create({
    data: {
      name: input.name,
      category: input.category,
      description: input.description,
      includeFileName: input.includeFileName,
      chainId: CHAIN_ID,
    },
    include: assetInclude,
  });
  await logEvent("registration", "Registration queued", `${row.name} is waiting in the registration queue`, row.id);
  return toAsset(row);
}

export async function runRegistration(assetId: string, file: FileInfo): Promise<void> {
  const asset = await db.asset.findUniqueOrThrow({ where: { id: assetId } });
  const registeredAt = new Date().toISOString();
  const record = buildRecord(asset, file, registeredAt);
  try {
    const res = await registry.register(record);
    assertChecksumMatches(record, res.checksum);
    await db.$transaction([
      db.asset.update({
        where: { id: assetId },
        data: {
          status: "registered",
          error: null,
          tarId: res.id,
          contractAddress: contractAddressOf(res.id),
          currentVersion: res.version,
        },
      }),
      db.assetVersion.create({
        data: {
          assetId,
          version: res.version,
          fileHash: file.fileHash,
          checksum: res.checksum,
          fileSize: file.fileSize,
          fileName: file.fileName,
          registeredAt: new Date(registeredAt),
          record: record as unknown as Prisma.InputJsonValue,
        },
      }),
    ]);
    await logEvent("registration", "Asset registered", `${asset.name} anchored as version ${res.version}`, assetId);
  } catch (e) {
    const message = (e as Error).message;
    await db.asset.update({ where: { id: assetId }, data: { status: "failed", error: message } });
    await logEvent("failure", "Registration failed", `${asset.name}: ${message}`, assetId);
  }
}

// ---------- New version (registry PUT) ----------

export class ConflictError extends Error {}

export async function markUpdating(assetId: string): Promise<Asset> {
  // Atomic claim: only one request can flip updating false -> true.
  const claimed = await db.asset.updateMany({
    where: { id: assetId, status: "registered", tarId: { not: null }, updating: false },
    data: { updating: true, versionError: null },
  });
  if (claimed.count === 0) {
    const asset = await db.asset.findUnique({ where: { id: assetId } });
    if (!asset) throw new ConflictError("Asset not found");
    if (asset.updating) throw new ConflictError("A new version is already being registered");
    throw new ConflictError("Asset is not registered yet");
  }
  const row = await db.asset.findUniqueOrThrow({ where: { id: assetId }, include: assetInclude });
  await logEvent("version", "New version queued", `${row.name}: waiting in the registration queue`, assetId);
  return toAsset(row);
}

export async function runVersionUpdate(assetId: string, file: FileInfo): Promise<void> {
  const asset = await db.asset.findUniqueOrThrow({ where: { id: assetId } });
  const registeredAt = new Date().toISOString();
  const record = buildRecord(asset, file, registeredAt);
  try {
    const res = await registry.update(asset.tarId!, record);
    assertChecksumMatches(record, res.checksum);
    await db.$transaction([
      db.asset.update({
        where: { id: assetId },
        data: { updating: false, versionError: null, currentVersion: res.version },
      }),
      db.assetVersion.create({
        data: {
          assetId,
          version: res.version,
          fileHash: file.fileHash,
          checksum: res.checksum,
          fileSize: file.fileSize,
          fileName: file.fileName,
          registeredAt: new Date(registeredAt),
          record: record as unknown as Prisma.InputJsonValue,
        },
      }),
    ]);
    await logEvent("version", "New version registered", `${asset.name} is now version ${res.version}`, assetId);
  } catch (e) {
    const message = (e as Error).message;
    await db.asset.update({ where: { id: assetId }, data: { updating: false, versionError: message } });
    await logEvent("failure", "Version update failed", `${asset.name}: ${message}`, assetId);
  }
}

/** The registry must have hashed exactly the canonical record we sent. */
function assertChecksumMatches(record: IntegrityRecord, registryChecksum: string) {
  const ours = "0x" + sha256(canonicalize(record)!);
  if (normaliseChecksum(registryChecksum) !== ours) {
    throw new Error(`Registry checksum ${registryChecksum} does not match the record we sent (${ours})`);
  }
}

// ---------- Verification bookkeeping ----------

const EVENT_FOR: Record<Outcome, ActivityEvent["type"]> = {
  verified: "verification",
  mismatch: "mismatch",
  proof_failed: "mismatch",
  pending: "verification",
  not_registered: "verification",
  registry_unavailable: "failure",
  error: "failure",
};

const TITLE_FOR: Record<Outcome, string> = {
  verified: "File verified",
  mismatch: "Integrity mismatch",
  proof_failed: "Registry proof failed",
  pending: "Verification attempted on pending asset",
  not_registered: "Fingerprint not registered",
  registry_unavailable: "Verification failed: registry unavailable",
  error: "Verification error",
};

export async function saveVerification(result: VerificationResult, assetName?: string): Promise<void> {
  await db.verification.create({
    data: {
      assetId: result.assetId,
      fileHash: result.fileHash,
      outcome: result.outcome,
      message: result.message,
      result: result as unknown as Prisma.InputJsonValue,
    },
  });
  await logEvent(
    EVENT_FOR[result.outcome],
    TITLE_FOR[result.outcome],
    assetName ? `${assetName}: ${result.message}` : result.message,
    result.assetId,
  );
}

export async function listActivity(type?: string, limit = 200): Promise<ActivityEvent[]> {
  const rows = await db.activityEvent.findMany({
    where: type ? { type } : {},
    orderBy: { createdAt: "desc" },
    take: Math.min(limit, 500),
  });
  return rows.map((r) => ({
    id: r.id,
    at: r.createdAt.toISOString(),
    type: r.type as ActivityEvent["type"],
    title: r.title,
    detail: r.detail ?? undefined,
    assetId: r.assetId ?? undefined,
  }));
}
