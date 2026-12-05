import { createHash } from "node:crypto";
import canonicalize from "canonicalize";
import { describe, expect, it } from "vitest";
import { createProof } from "./proof";
import { RegistryNotFoundError, RegistryUnavailableError, type TarResponse } from "./registry";
import type { Asset, IntegrityRecord } from "./types";

const TAR = "urn:tar:eip155.31337:0x5fbdb2315678afecb367f032d93f642f64180aa3";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const checksumOf = (r: IntegrityRecord) => "0x" + sha(canonicalize(r)!);

const record = (n: number, fileHash: string): IntegrityRecord => ({
  type: "DocumentIntegrity",
  assetId: "ast_1",
  category: "Policy document",
  algorithm: "SHA-256",
  fileHash,
  fileSize: 10 * n,
  registeredAt: `2026-12-0${n}T12:00:00.000Z`,
  status: "active",
});

const H1 = "a".repeat(64);
const H2 = "b".repeat(64);
const OTHER = "c".repeat(64);

/** A fake registry + chain. Version n lives at index n - 1 on-chain, like the real contract. */
function world(hashes: string[] = [H1, H2]) {
  const records = hashes.map((h, i) => record(i + 1, h));
  const registryTars: TarResponse[] = records.map((data, i) => ({
    id: TAR,
    data,
    // the real registry returns uppercase; the client normalises, but we also normalise again
    checksum: checksumOf(data),
    version: i + 1,
  }));
  const chain: string[] = records.map(checksumOf); // index = version - 1
  const calls = { chainIndexes: [] as number[] };
  const w = {
    registryTars,
    chain,
    calls,
    deps: {
      getLatest: async () => registryTars[registryTars.length - 1],
      getVersion: async (_: string, v: number) => {
        const t = registryTars[v - 1];
        if (!t) throw new RegistryNotFoundError("no such version");
        return t;
      },
      readChecksum: async (_: string, index: number) => {
        calls.chainIndexes.push(index);
        if (index >= chain.length) throw Object.assign(new Error("execution reverted"), { code: "CALL_EXCEPTION" });
        return chain[index].toLowerCase();
      },
      readTotalVersions: async () => chain.length,
      chainId: 31337,
      timeoutMs: 200,
    },
  };
  return w;
}

const asset = (n = 2, over: Partial<Asset> = {}): Asset => ({
  id: "ast_1",
  name: "Policy",
  category: "Policy document",
  status: "registered",
  updating: false,
  tarId: TAR,
  network: { chainId: 31337, name: "Local Anvil" },
  currentVersion: n,
  versions: [],
  createdAt: "2026-12-01T00:00:00.000Z",
  ...over,
});

const keys = (r: { steps: { key: string; status: string }[] }) => r.steps.map((s) => `${s.key}:${s.status}`);

describe("verifyFile", () => {
  it("verifies when the record proof holds and the file matches", async () => {
    const w = world();
    const r = await createProof(w.deps).verifyFile(asset(), H2.toUpperCase());
    expect(r.outcome).toBe("verified");
    expect(r.fileHash).toBe(H2);
    expect(keys(r)).toEqual(["hash:ok", "fetch:ok", "recompute:ok", "chain:ok", "proof:ok", "compare:ok"]);
    expect(r.record).toMatchObject({ tarId: TAR, version: 2, fileHash: H2 });
    expect(r.recomputedChecksum).toBe(w.chain[1]);
    expect(r.onChainChecksum).toBe(w.chain[1]);
  });

  it("reads the chain 0-based: registry version N is getChecksum(N - 1)", async () => {
    const w = world();
    await createProof(w.deps).verifyFile(asset(), H2);
    expect(w.calls.chainIndexes).toEqual([1]);
  });

  it("compares case-insensitively (registry says uppercase, chain says lowercase)", async () => {
    const w = world();
    w.registryTars[1] = { ...w.registryTars[1], checksum: w.registryTars[1].checksum.toUpperCase().replace("0X", "0x") };
    w.chain[1] = w.chain[1].toUpperCase().replace("0X", "0x");
    const r = await createProof(w.deps).verifyFile(asset(), H2);
    expect(r.outcome).toBe("verified");
  });

  it("returns mismatch when the file differs, and stops short of verified", async () => {
    const r = await createProof(world().deps).verifyFile(asset(), OTHER);
    expect(r.outcome).toBe("mismatch");
    expect(r.matchedOlderVersion).toBeUndefined();
    expect(keys(r).at(-1)).toBe("compare:fail");
    expect(keys(r).slice(0, 5)).toEqual(["hash:ok", "fetch:ok", "recompute:ok", "chain:ok", "proof:ok"]);
  });

  it("reports a match with a superseded version, but only when that version's own proof holds", async () => {
    const w = world();
    const r = await createProof(w.deps).verifyFile(asset(), H1);
    expect(r.outcome).toBe("mismatch");
    expect(r.matchedOlderVersion).toBe(1);

    // Same file, but version 1's registry record was altered: no claim about it.
    const t = world();
    t.registryTars[0] = { ...t.registryTars[0], data: { ...t.registryTars[0].data, fileHash: H1 } };
    t.chain[0] = "0x" + "0".repeat(64);
    const r2 = await createProof(t.deps).verifyFile(asset(), H1);
    expect(r2.outcome).toBe("mismatch");
    expect(r2.matchedOlderVersion).toBeUndefined();
  });

  it("proof_failed when the registry record was rewritten together with its checksum (the insider case)", async () => {
    const w = world();
    const forged = { ...w.registryTars[1].data, fileHash: OTHER };
    w.registryTars[1] = { ...w.registryTars[1], data: forged, checksum: checksumOf(forged) };
    // The registry is now self-consistent, and the file "matches" it, but the chain was never touched.
    const r = await createProof(w.deps).verifyFile(asset(), OTHER);
    expect(r.outcome).toBe("proof_failed");
    expect(keys(r)).toEqual(["hash:ok", "fetch:ok", "recompute:ok", "chain:ok", "proof:fail", "compare:skipped"]);
    expect(r.recomputedChecksum).toBe(checksumOf(forged));
    expect(r.onChainChecksum).toBe(w.chain[1]);
  });

  it("proof_failed when the data was edited but the registry checksum was not", async () => {
    const w = world();
    w.registryTars[1] = { ...w.registryTars[1], data: { ...w.registryTars[1].data, fileHash: OTHER } };
    const r = await createProof(w.deps).verifyFile(asset(), OTHER);
    expect(r.outcome).toBe("proof_failed");
    expect(keys(r)).toEqual(["hash:ok", "fetch:ok", "recompute:fail", "chain:skipped", "proof:skipped", "compare:skipped"]);
    expect(w.calls.chainIndexes).toEqual([]);
  });

  it("proof_failed when the chain has no checksum for the version (revert)", async () => {
    const w = world();
    w.chain.length = 1; // chain only knows version 1
    const r = await createProof(w.deps).verifyFile(asset(), H2);
    expect(r.outcome).toBe("proof_failed");
    expect(keys(r)).toContain("chain:fail");
  });

  it("registry_unavailable when the registry cannot be reached", async () => {
    const w = world();
    const deps = { ...w.deps, getLatest: async () => Promise.reject(new RegistryUnavailableError("down")) };
    const r = await createProof(deps).verifyFile(asset(), H2);
    expect(r.outcome).toBe("registry_unavailable");
    expect(keys(r)).toEqual(["hash:ok", "fetch:fail", "recompute:skipped", "chain:skipped", "proof:skipped", "compare:skipped"]);
  });

  it("registry_unavailable when the chain cannot be reached, or too slow", async () => {
    const w = world();
    const refused = { ...w.deps, readChecksum: async () => Promise.reject(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" })) };
    expect((await createProof(refused).verifyFile(asset(), H2)).outcome).toBe("registry_unavailable");

    const slow = { ...w.deps, timeoutMs: 20, readChecksum: () => new Promise<string>(() => {}) };
    const r = await createProof(slow).verifyFile(asset(), H2);
    expect(r.outcome).toBe("registry_unavailable");
    expect(r.steps.find((s) => s.key === "chain")?.status).toBe("fail");
  });

  it("not_registered when the registry has no record", async () => {
    const deps = { ...world().deps, getLatest: async () => Promise.reject(new RegistryNotFoundError("404")) };
    expect((await createProof(deps).verifyFile(asset(), H2)).outcome).toBe("not_registered");
  });

  it("error (never verified) for anything unexpected", async () => {
    const deps = { ...world().deps, readChecksum: async () => "not a checksum" };
    const r = await createProof(deps).verifyFile(asset(), H2);
    expect(r.outcome).toBe("error");

    const boom = { ...world().deps, getLatest: async (): Promise<TarResponse> => { throw new Error("boom"); } };
    expect((await createProof(boom).verifyFile(asset(), H2)).outcome).toBe("error");
  });

  it.each([
    ["null data", (t: TarResponse) => ({ ...t, data: null as unknown as IntegrityRecord })],
    ["missing checksum", (t: TarResponse) => ({ ...t, checksum: undefined as unknown as string })],
    ["short checksum", (t: TarResponse) => ({ ...t, checksum: "0x1234" })],
    ["version 0", (t: TarResponse) => ({ ...t, version: 0 })],
    ["non-integer version", (t: TarResponse) => ({ ...t, version: 1.5 })],
  ])("error on a malformed registry response: %s", async (_name, mangle) => {
    const w = world();
    const deps = { ...w.deps, getLatest: async () => mangle(w.registryTars[1]) };
    const r = await createProof(deps).verifyFile(asset(), H2);
    expect(r.outcome).toBe("error");
    expect(r.steps.find((s) => s.key === "compare")?.status).toBe("skipped");
  });

  it("proof_failed when a version was added to the registry outside our system", async () => {
    const r = await createProof(world([H1, H2]).deps).verifyFile(asset(1), H1);
    expect(r.outcome).toBe("proof_failed");
    expect(r.message).toMatch(/latest version is 2/);
    expect(r.message).toMatch(/outside SentinelProof/);
    expect(keys(r)).toEqual(["hash:ok", "fetch:fail", "recompute:skipped", "chain:skipped", "proof:skipped", "compare:skipped"]);
  });

  it("proof_failed when registered versions are missing from the registry", async () => {
    const r = await createProof(world([H1]).deps).verifyFile(asset(2), H1);
    expect(r.outcome).toBe("proof_failed");
    expect(r.message).toMatch(/missing/);
  });

  it("pending (not an alert) while our own version update is in flight", async () => {
    const r = await createProof(world([H1, H2]).deps).verifyFile(asset(1, { updating: true }), H1);
    expect(r.outcome).toBe("pending");
    // two versions ahead is not explained by one update in flight
    const r2 = await createProof(world([H1, H2, OTHER]).deps).verifyFile(asset(1, { updating: true }), H1);
    expect(r2.outcome).toBe("proof_failed");
  });

  it("still verifies normally while an update is queued but nothing changed yet", async () => {
    const r = await createProof(world().deps).verifyFile(asset(2, { updating: true }), H2);
    expect(r.outcome).toBe("verified");
  });

  it("proof_failed when the chain holds a version the registry hides", async () => {
    const w = world();
    w.chain.push("0x" + "1".repeat(64)); // version 3 anchored, registry still shows 2
    const r = await createProof(w.deps).verifyFile(asset(2), H2);
    expect(r.outcome).toBe("proof_failed");
    expect(r.message).toMatch(/chain holds 3 versions/);
    expect(keys(r)).toContain("chain:fail");
    expect((await createProof(w.deps).verifyFile(asset(2, { updating: true }), H2)).outcome).toBe("pending");
  });

  it("proof_failed when the chain holds fewer versions than we registered", async () => {
    const w = world();
    w.deps.readTotalVersions = async () => 1;
    expect((await createProof(w.deps).verifyFile(asset(2), H2)).outcome).toBe("proof_failed");
  });

  it("error on an invalid totalVersions, registry_unavailable when it cannot be read", async () => {
    const w = world();
    expect((await createProof({ ...w.deps, readTotalVersions: async () => Number.NaN }).verifyFile(asset(), H2)).outcome).toBe("error");
    const down = { ...w.deps, readTotalVersions: async () => Promise.reject(Object.assign(new Error("x"), { code: "ECONNREFUSED" })) };
    expect((await createProof(down).verifyFile(asset(), H2)).outcome).toBe("registry_unavailable");
  });

  it("explains an unreachable chain even when the error has an empty message", async () => {
    const deps = { ...world().deps, readChecksum: async () => Promise.reject(Object.assign(new Error(""), { code: "NETWORK_ERROR" })) };
    const r = await createProof(deps).verifyFile(asset(), H2);
    expect(r.outcome).toBe("registry_unavailable");
    expect(r.message).toMatch(/NETWORK_ERROR$/);
    const bare = { ...world().deps, readChecksum: async () => Promise.reject(Object.assign(new Error(""), { code: "TIMEOUT" })) };
    expect((await createProof(bare).verifyFile(asset(), H2)).message).toMatch(/TIMEOUT$/);
    const none = { ...world().deps, getLatest: async (): Promise<TarResponse> => { throw new RegistryUnavailableError(""); } };
    expect((await createProof(none).verifyFile(asset(), H2)).message).toMatch(/no response$/);
  });

  it("error on a malformed TAR id or one from another chain", async () => {
    const p = createProof(world().deps);
    expect((await p.verifyFile(asset(2, { tarId: "garbage" }), H2)).outcome).toBe("error");
    expect((await p.verifyFile(asset(2, { tarId: TAR.replace("31337", "1") }), H2)).outcome).toBe("error");
  });

  it("error on an invalid file hash, pending and not_registered assets", async () => {
    const p = createProof(world().deps);
    expect((await p.verifyFile(asset(), "xyz")).outcome).toBe("error");
    expect((await p.verifyFile(asset(1, { status: "pending", tarId: undefined }), H1)).outcome).toBe("pending");
    expect((await p.verifyFile(asset(1, { status: "failed", tarId: undefined }), H1)).outcome).toBe("not_registered");
  });

  it("never throws, whatever the dependencies do", async () => {
    const deps = { ...world().deps, getLatest: () => { throw new Error("sync boom"); } };
    const r = await createProof(deps).verifyFile(asset(), H2);
    expect(r.outcome).toBe("error");
    expect(r.steps).toHaveLength(6);
  });
});

describe("verifyRecord", () => {
  it("proves the current version without a file", async () => {
    const r = await createProof(world().deps).verifyRecord(asset());
    expect(r.outcome).toBe("verified");
    expect(keys(r)).toEqual(["fetch:ok", "recompute:ok", "chain:ok", "proof:ok"]);
    expect(r.record?.version).toBe(2);
  });

  it("proves an older version by number (index = version - 1)", async () => {
    const w = world();
    const r = await createProof(w.deps).verifyRecord(asset(), 1);
    expect(r.outcome).toBe("verified");
    expect(r.record?.version).toBe(1);
    expect(w.calls.chainIndexes).toEqual([0]);
  });

  it("proof_failed for a tampered version, others still verify", async () => {
    const w = world();
    const forged = { ...w.registryTars[0].data, fileHash: OTHER };
    w.registryTars[0] = { ...w.registryTars[0], data: forged, checksum: checksumOf(forged) };
    const p = createProof(w.deps);
    expect((await p.verifyRecord(asset(), 1)).outcome).toBe("proof_failed");
    expect((await p.verifyRecord(asset(), 2)).outcome).toBe("verified");
  });

  it("rejects a registry that answers with another version than asked", async () => {
    const w = world();
    const deps = { ...w.deps, getVersion: async () => w.registryTars[1] };
    expect((await createProof(deps).verifyRecord(asset(), 1)).outcome).toBe("error");
  });

  it("rejects an invalid version", async () => {
    const r = await createProof(world().deps).verifyRecord(asset(), 0);
    expect(r.outcome).toBe("error");
  });
});
