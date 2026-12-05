// Independent proof module. OWNER: Erjon, issue #11.
//
// This is the part that proves we do not simply trust the registry. For a record we
//  1. fetch it from the registry,
//  2. recompute  "0x" + sha256(canonicalize(record.data))  ourselves and compare it with the registry's checksum,
//  3. read     getChecksum(version - 1)  straight from the TAR contract (0-based on-chain),
//  4. compare the recomputed value with the on-chain value (both lowercased).
// Only when that holds do we compare the file fingerprint with record.data.fileHash.
//
// Facts: docs/spike-results.md. Contract of the routes: docs/api-contract.md.
//
// FAIL CLOSED: "verified" is returned from exactly one place, after every step passed.
// Registry or chain unreachable (incl. timeouts) -> "registry_unavailable"; anything unexpected -> "error".
// Nothing in here throws to the caller.
import "server-only";
import { createHash } from "node:crypto";
import canonicalize from "canonicalize";
import { CHAIN_ID, tarContract } from "./chain";
import { normaliseChecksum, registry, RegistryNotFoundError, RegistryUnavailableError, type TarResponse } from "./registry";
import { VERIFICATION_STEP_ORDER } from "./verification-ui";
import type { Asset, Outcome, StepKey, VerificationResult, VerificationStep } from "./types";

// ---------- Dependencies (injectable, so the logic is testable without Docker) ----------

export interface ProofDeps {
  /** GET /api/v1/TAR/{tarId}: the latest version. */
  getLatest(tarId: string): Promise<TarResponse>;
  /** GET /api/v1/TAR/version/{tarId}:{version} */
  getVersion(tarId: string, version: number): Promise<TarResponse>;
  /** The contract's getChecksum(index) as returned by the chain. `index` is 0-based (registry version - 1). */
  readChecksum(tarId: string, index: number): Promise<string>;
  /** The contract's totalVersions(): how many checksums are anchored for this TAR. */
  readTotalVersions(tarId: string): Promise<number>;
  chainId: number;
  /** Per-call deadline for registry and chain reads. */
  timeoutMs: number;
}

const defaultDeps: ProofDeps = {
  getLatest: (tarId) => registry.get(tarId),
  getVersion: (tarId, version) => registry.getVersion(tarId, version),
  readChecksum: async (tarId, index) => String(await tarContract(tarId).getChecksum(BigInt(index))),
  readTotalVersions: async (tarId) => Number(await tarContract(tarId).totalVersions()),
  chainId: CHAIN_ID,
  timeoutMs: 15_000,
};

// ---------- Small helpers ----------

const LABEL = Object.fromEntries(VERIFICATION_STEP_ORDER.map((s) => [s.key, s.label])) as Record<StepKey, string>;
const RECORD_STEPS = ["fetch", "recompute", "chain", "proof"] as const;
type RecordStep = (typeof RECORD_STEPS)[number];

const FILE_HASH = /^[0-9a-f]{64}$/;
const CHECKSUM = /^0x[0-9a-f]{64}$/;
const TAR_ID = /^urn:tar:eip155\.(\d+):(0x[0-9a-fA-F]{40})$/;

const sha256Hex = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

class DeadlineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeadlineError";
  }
}

function withDeadline<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DeadlineError(`${what} timed out after ${ms} ms`)), ms);
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

const NETWORK_CODES = new Set([
  "NETWORK_ERROR", "SERVER_ERROR", "TIMEOUT", // ethers
  "ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "ETIMEDOUT", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH", "EPIPE", // node
  "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", // undici
]);

const codeOf = (e: unknown) => (typeof e === "object" && e !== null ? (e as { code?: unknown }).code : undefined);

/** Could not talk to the registry or the chain (as opposed to getting an answer we do not like). */
function isNetworkError(e: unknown): boolean {
  let cur: unknown = e;
  for (let depth = 0; cur && depth < 5; depth++) {
    if (cur instanceof RegistryUnavailableError || cur instanceof DeadlineError) return true;
    const code = codeOf(cur);
    if (typeof code === "string" && NETWORK_CODES.has(code)) return true;
    if (cur instanceof TypeError && /fetch failed/i.test(cur.message)) return true;
    if (cur instanceof AggregateError && cur.errors.some(isNetworkError)) return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}

/** The chain answered, but it has no checksum for this index (revert, or no contract at that address). */
const isNoSuchChecksum = (e: unknown) => codeOf(e) === "CALL_EXCEPTION" || codeOf(e) === "BAD_DATA";

/** Never empty: ethers sometimes gives an error with an empty message. */
function errorText(e: unknown, fallback = "no details"): string {
  const message = (e instanceof Error ? e.message : String(e ?? "")).trim();
  const code = codeOf(e);
  return message || (typeof code === "string" ? code : "") || fallback;
}

// ---------- Record proof (steps 2-5) ----------

interface RecordCheck {
  outcome: Outcome; // "verified" only when all four steps passed
  message: string;
  steps: VerificationStep[]; // always fetch, recompute, chain, proof, in that order
  record?: NonNullable<VerificationResult["record"]>;
  recomputedChecksum?: string;
  onChainChecksum?: string;
}

interface Classified {
  outcome: Exclude<Outcome, "verified">;
  message: string;
}

function classify(e: unknown, stage: RecordStep, requested: number | undefined): Classified {
  if (e instanceof RegistryNotFoundError) {
    return {
      outcome: "not_registered",
      message:
        requested === undefined
          ? "The registry has no record for this asset, although we registered it. Nothing can be proven."
          : `The registry has no record for version ${requested} of this asset.`,
    };
  }
  if (stage === "chain" && isNoSuchChecksum(e)) {
    return {
      outcome: "proof_failed",
      message: "The chain has no checksum for this record version, so the registry record is not anchored on-chain.",
    };
  }
  if (isNetworkError(e)) {
    return {
      outcome: "registry_unavailable",
      message:
        stage === "chain"
          ? `Chain not reachable, so nothing can be proven: ${errorText(e, "no response")}`
          : `Registry not reachable, so nothing can be proven: ${errorText(e, "no response")}`,
    };
  }
  return { outcome: "error", message: `Unexpected error while checking the record: ${errorText(e)}` };
}

/** Fetch -> recompute -> chain -> compare for one record version. Never throws. */
async function checkRecord(
  deps: ProofDeps,
  tarId: string,
  requested: number | undefined, // undefined = latest
  expected?: { version: number; updating: boolean }, // latest mode: what our database says the current version is
): Promise<RecordCheck> {
  const done: Partial<Record<RecordStep, { status: "ok" | "fail"; detail?: string }>> = {};
  let stage: RecordStep = "fetch";
  let record: RecordCheck["record"];
  let recomputed: string | undefined;
  let onChain: string | undefined;

  const steps = (): VerificationStep[] =>
    RECORD_STEPS.map((key) => ({ key, label: LABEL[key], status: done[key]?.status ?? "skipped", detail: done[key]?.detail }));
  const finish = (outcome: Outcome, message: string): RecordCheck => ({
    outcome,
    message,
    steps: steps(),
    record,
    recomputedChecksum: recomputed,
    onChainChecksum: onChain,
  });
  const stop = (key: RecordStep, outcome: Exclude<Outcome, "verified">, message: string) => {
    done[key] = { status: "fail", detail: message };
    return finish(outcome, message);
  };

  try {
    // 2. fetch
    const tarIdParts = TAR_ID.exec(tarId);
    if (!tarIdParts) return stop("fetch", "error", `Malformed TAR id: ${tarId}`);
    if (Number(tarIdParts[1]) !== deps.chainId) {
      return stop("fetch", "error", `TAR is on chain ${tarIdParts[1]}, but this server reads chain ${deps.chainId}.`);
    }

    const tar = await withDeadline(
      requested === undefined ? deps.getLatest(tarId) : deps.getVersion(tarId, requested),
      deps.timeoutMs,
      "Registry request",
    );

    const data: unknown = tar?.data;
    if (typeof data !== "object" || data === null || Array.isArray(data)) {
      return stop("fetch", "error", "The registry returned a record without a JSON object as data.");
    }
    if (!Number.isInteger(tar.version) || tar.version < 1) {
      return stop("fetch", "error", `The registry returned an invalid version: ${String(tar.version)}.`);
    }
    if (requested !== undefined && tar.version !== requested) {
      return stop("fetch", "error", `Asked the registry for version ${requested}, it returned version ${tar.version}.`);
    }
    if (requested === undefined && expected && tar.version !== expected.version) {
      // Our own update in flight: the registry may be one version ahead of our database for a moment.
      if (expected.updating && tar.version === expected.version + 1) {
        return stop("fetch", "pending", "A new version is being registered right now. Try again in a few seconds.");
      }
      return stop(
        "fetch",
        "proof_failed",
        tar.version > expected.version
          ? `The registry's latest version is ${tar.version}, but we registered version ${expected.version}. A version was added outside SentinelProof.`
          : `The registry's latest version is ${tar.version}, but we registered version ${expected.version}. Registered versions are missing from the registry.`,
      );
    }
    const registryChecksum = typeof tar.checksum === "string" ? normaliseChecksum(tar.checksum) : "";
    if (!CHECKSUM.test(registryChecksum)) return stop("fetch", "error", "The registry returned a malformed checksum.");

    const rawFileHash = (data as { fileHash?: unknown }).fileHash;
    record = {
      tarId,
      version: tar.version,
      checksum: registryChecksum,
      fileHash: typeof rawFileHash === "string" ? rawFileHash.toLowerCase() : "",
    };
    done.fetch = { status: "ok", detail: `Version ${tar.version} retrieved` };

    // 3. recompute: our own JCS + SHA-256, not the registry's word for it
    stage = "recompute";
    const canonical = canonicalize(data);
    if (typeof canonical !== "string") return stop("recompute", "error", "The record could not be canonicalised.");
    recomputed = "0x" + sha256Hex(canonical);
    if (recomputed !== registryChecksum) {
      return stop(
        "recompute",
        "proof_failed",
        "The registry's record does not hash to the checksum the registry stores for it. The record was changed.",
      );
    }
    done.recompute = { status: "ok", detail: recomputed };

    // 4. chain: getChecksum is 0-based, registry version N = index N - 1
    stage = "chain";
    const rawOnChain = await withDeadline(deps.readChecksum(tarId, tar.version - 1), deps.timeoutMs, "Chain read");
    const onChainChecksum = normaliseChecksum(String(rawOnChain));
    if (!CHECKSUM.test(onChainChecksum)) return stop("chain", "error", "The chain returned a malformed checksum.");
    onChain = onChainChecksum;

    // The contract must not hold more (or fewer) versions than we registered: a version hidden
    // from the registry's storage would still show up here.
    if (expected && requested === undefined) {
      const total = await withDeadline(deps.readTotalVersions(tarId), deps.timeoutMs, "Chain read");
      if (!Number.isInteger(total) || total < 1) return stop("chain", "error", "The chain returned an invalid version count.");
      if (total !== expected.version) {
        if (expected.updating && total === expected.version + 1) {
          return stop("chain", "pending", "A new version is being registered right now. Try again in a few seconds.");
        }
        return stop(
          "chain",
          "proof_failed",
          total > expected.version
            ? `The chain holds ${total} versions, but we registered ${expected.version}. A version was anchored outside SentinelProof.`
            : `The chain holds ${total} versions, but we registered ${expected.version}. Registered versions are missing on-chain.`,
        );
      }
    }
    done.chain = { status: "ok", detail: onChain };

    // 5. proof
    stage = "proof";
    if (recomputed !== onChain) {
      return stop(
        "proof",
        "proof_failed",
        "The recomputed checksum differs from the checksum anchored on-chain. The registry record does not match what was registered.",
      );
    }
    done.proof = { status: "ok", detail: "Recomputed checksum equals the on-chain checksum" };
    return finish("verified", `Record proof holds for version ${tar.version}: its checksum matches the one anchored on-chain.`);
  } catch (e) {
    const c = classify(e, stage, requested);
    return stop(stage, c.outcome, c.message);
  }
}

// ---------- Public API ----------

export function createProof(overrides: Partial<ProofDeps> = {}) {
  const deps: ProofDeps = { ...defaultDeps, ...overrides };

  const result = (r: Omit<VerificationResult, "at">): VerificationResult => ({ ...r, at: new Date().toISOString() });

  /** Pre-checks shared by both entry points. Returns a result when nothing can be proven. */
  function unprovable(asset: Asset, steps: VerificationStep[], fileHash?: string): VerificationResult | undefined {
    if (asset.status === "pending") {
      return result({
        outcome: "pending",
        message: "Registration is not confirmed by the registry yet. Nothing can be verified until it is anchored.",
        assetId: asset.id,
        fileHash,
        steps,
      });
    }
    if (asset.status !== "registered" || !asset.tarId) {
      return result({
        outcome: "not_registered",
        message: "This asset has no registry record to verify against.",
        assetId: asset.id,
        fileHash,
        steps,
      });
    }
    return undefined;
  }

  /** Record-only proof for one version (default: current). */
  async function verifyRecord(asset: Asset, version?: number): Promise<VerificationResult> {
    const skipped = RECORD_STEPS.map((key): VerificationStep => ({ key, label: LABEL[key], status: "skipped" }));
    try {
      const early = unprovable(asset, skipped);
      if (early) return early;
      if (version !== undefined && (!Number.isInteger(version) || version < 1)) {
        return result({ outcome: "error", message: `Invalid version: ${String(version)}.`, assetId: asset.id, steps: skipped });
      }
      const check = await checkRecord(deps, asset.tarId!, version, version === undefined ? { version: asset.currentVersion, updating: asset.updating } : undefined);
      return result({
        outcome: check.outcome,
        message: check.message,
        assetId: asset.id,
        record: check.record,
        recomputedChecksum: check.recomputedChecksum,
        onChainChecksum: check.onChainChecksum,
        steps: check.steps,
      });
    } catch (e) {
      return result({ outcome: "error", message: errorText(e), assetId: asset.id, steps: skipped });
    }
  }

  /** Does the file match a superseded version whose own record proof holds? */
  async function findOlderVersion(tarId: string, current: number, fileHash: string) {
    let incomplete = false;
    for (let v = current - 1; v >= 1; v--) {
      const older = await checkRecord(deps, tarId, v);
      if (older.outcome === "verified") {
        if (older.record?.fileHash === fileHash) return { version: v, incomplete };
      } else if (older.outcome === "registry_unavailable" || older.outcome === "error") {
        incomplete = true;
      }
    }
    return { version: undefined, incomplete };
  }

  /** Record proof first, then compare the file fingerprint. */
  async function verifyFile(asset: Asset, fileHash: string): Promise<VerificationResult> {
    const normalised = String(fileHash).trim().toLowerCase();
    const hashOk = FILE_HASH.test(normalised);
    const hashStep: VerificationStep = {
      key: "hash",
      label: LABEL.hash,
      status: hashOk ? "ok" : "fail",
      detail: hashOk ? normalised : "Not a SHA-256 hex digest (64 hex characters)",
    };
    const skipped = (keys: StepKey[]) => keys.map((key): VerificationStep => ({ key, label: LABEL[key], status: "skipped" }));
    const allSkipped = [hashStep, ...skipped([...RECORD_STEPS, "compare"])];
    try {
      if (!hashOk) {
        return result({
          outcome: "error",
          message: "The file fingerprint is not a valid SHA-256 digest.",
          assetId: asset.id,
          steps: allSkipped,
        });
      }
      const early = unprovable(asset, allSkipped, normalised);
      if (early) return early;

      const check = await checkRecord(deps, asset.tarId!, undefined, { version: asset.currentVersion, updating: asset.updating });
      const base = {
        assetId: asset.id,
        fileHash: normalised,
        record: check.record,
        recomputedChecksum: check.recomputedChecksum,
        onChainChecksum: check.onChainChecksum,
      };

      // The record proof must hold before the file is looked at at all.
      if (check.outcome !== "verified" || !check.record) {
        return result({
          ...base,
          outcome: check.outcome === "verified" ? "error" : check.outcome,
          message: check.message,
          steps: [hashStep, ...check.steps, ...skipped(["compare"])],
        });
      }

      // 6. compare
      const registered = check.record.fileHash;
      if (!FILE_HASH.test(registered)) {
        return result({
          ...base,
          outcome: "error",
          message: "The proven record has no valid file fingerprint to compare with.",
          steps: [hashStep, ...check.steps, { key: "compare", label: LABEL.compare, status: "fail", detail: "Record has no valid fileHash" }],
        });
      }
      if (registered === normalised) {
        return result({
          ...base,
          outcome: "verified",
          message: `Verified: the file matches the fingerprint in version ${check.record.version}, and that record is anchored on-chain.`,
          steps: [hashStep, ...check.steps, { key: "compare", label: LABEL.compare, status: "ok", detail: "File fingerprint equals the registered fingerprint" }],
        });
      }

      const older = await findOlderVersion(asset.tarId!, check.record.version, normalised);
      const suffix = older.version
        ? ` The file matches superseded version ${older.version}, whose record is also anchored on-chain.`
        : older.incomplete
          ? " Older versions could not be checked."
          : "";
      return result({
        ...base,
        outcome: "mismatch",
        message: `The record is intact, but the file differs from the registered version ${check.record.version}.${suffix}`,
        matchedOlderVersion: older.version,
        steps: [
          hashStep,
          ...check.steps,
          { key: "compare", label: LABEL.compare, status: "fail", detail: `File fingerprint differs from version ${check.record.version}` },
        ],
      });
    } catch (e) {
      return result({ outcome: "error", message: errorText(e), assetId: asset.id, fileHash: hashOk ? normalised : undefined, steps: allSkipped });
    }
  }

  return { verifyFile, verifyRecord };
}

const proof = createProof();

/** Record proof first, then compare the file fingerprint. */
export const verifyFile = (asset: Asset, fileHash: string) => proof.verifyFile(asset, fileHash);

/** Record-only proof for one version (default: current). */
export const verifyRecord = (asset: Asset, version?: number) => proof.verifyRecord(asset, version);
