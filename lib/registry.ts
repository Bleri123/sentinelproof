// Compellio Registry client. Server-side only: never import this from a client component.
// Facts behind this code: docs/spike-results.md
import "server-only";
import canonicalize from "canonicalize";
import PQueue from "p-queue";
import type { IntegrityRecord } from "./types";

const REGISTRY_URL = process.env.REGISTRY_URL ?? "http://localhost:8080";

export interface TarResponse {
  id: string;
  receipt?: string;
  data: IntegrityRecord;
  checksum: string; // normalised to 0x + lowercase
  version: number;
}

export class RegistryUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RegistryUnavailableError";
  }
}

export class RegistryNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RegistryNotFoundError";
  }
}

// Parallel registrations fail (shared wallet nonce), so POST and PUT go through one queue.
const writeQueue = new PQueue({ concurrency: 1 });
export const queueDepth = () => writeQueue.size + writeQueue.pending;
/** Run work that must not overlap a registry write (the demo edits the registry's storage). */
export const runExclusive = <T>(fn: () => Promise<T>) => writeQueue.add(fn) as Promise<T>;

export const normaliseChecksum = (c: string) => "0x" + String(c).toLowerCase().replace(/^0x/, "");
export const contractAddressOf = (tarId: string) => tarId.split(":").pop()!.toLowerCase();

async function request(method: "GET" | "POST" | "PUT", path: string, body?: string): Promise<TarResponse> {
  let res: Response;
  try {
    res = await fetch(REGISTRY_URL + path, {
      method,
      headers: body ? { "Content-Type": "application/json", accept: "application/json" } : { accept: "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e) {
    throw new RegistryUnavailableError(`Registry not reachable at ${REGISTRY_URL}: ${(e as Error).message}`);
  }
  if (res.status === 404) throw new RegistryNotFoundError(`No TAR at ${path}`);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Registry returned ${res.status}: ${text.split("\n")[0].slice(0, 300)}`);
  }
  const json = (await res.json()) as TarResponse;
  return { ...json, checksum: normaliseChecksum(json.checksum) };
}

/** The registry hashes the exact text it receives, so we always send canonical JSON (JCS). */
const body = (record: IntegrityRecord) => canonicalize(record)!;

export const registry = {
  register: (record: IntegrityRecord) => writeQueue.add(() => request("POST", "/api/v1/TAR", body(record))) as Promise<TarResponse>,
  update: (tarId: string, record: IntegrityRecord) =>
    writeQueue.add(() => request("PUT", `/api/v1/TAR/${tarId}`, body(record))) as Promise<TarResponse>,
  get: (tarId: string) => request("GET", `/api/v1/TAR/${tarId}`),
  getVersion: (tarId: string, version: number) => request("GET", `/api/v1/TAR/version/${tarId}:${version}`),
};
