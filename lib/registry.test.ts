import { createHash } from "node:crypto";
import canonicalize from "canonicalize";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  contractAddressOf,
  normaliseChecksum,
  registry,
  RegistryNotFoundError,
  RegistryUnavailableError,
} from "./registry";
import type { IntegrityRecord } from "./types";

const record: IntegrityRecord = {
  type: "DocumentIntegrity",
  assetId: "a1",
  category: "Legal document",
  algorithm: "SHA-256",
  fileHash: "a".repeat(64),
  fileSize: 10,
  registeredAt: "2026-12-05T12:00:00.000Z",
  status: "active",
};

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

describe("helpers", () => {
  it("normalises checksums to 0x + lowercase, without doubling the prefix", () => {
    expect(normaliseChecksum("0xABCDEF")).toBe("0xabcdef");
    expect(normaliseChecksum("ABCDEF")).toBe("0xabcdef");
  });

  it("takes the contract address from a TAR id", () => {
    expect(contractAddressOf("urn:tar:eip155.31337:0xAbC123")).toBe("0xabc123");
  });
});

describe("registry client", () => {
  it("sends canonical JSON, so sha256(body) equals the registry's checksum", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const checksum = "0x" + createHash("sha256").update(String(init.body)).digest("hex").toUpperCase();
      return reply({ id: "urn:tar:eip155.31337:0x1", data: JSON.parse(String(init.body)), checksum, version: 1 });
    });
    vi.stubGlobal("fetch", fetchMock);

    // Same record, keys in a different order: the body must still be identical.
    const shuffled = Object.fromEntries(Object.entries(record).reverse()) as IntegrityRecord;
    const a = await registry.register(record);
    const b = await registry.register(shuffled);

    const expected = "0x" + createHash("sha256").update(canonicalize(record)!).digest("hex");
    expect(fetchMock.mock.calls[0][1].body).toBe(canonicalize(record));
    expect(fetchMock.mock.calls[1][1].body).toBe(canonicalize(record));
    expect(a.checksum).toBe(expected);
    expect(b.checksum).toBe(expected);
  });

  it("runs writes one at a time (parallel POSTs break the wallet nonce)", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((r) => setTimeout(r, 20));
        inFlight--;
        return reply({ id: "urn:tar:eip155.31337:0x1", data: record, checksum: "0x00", version: 1 });
      }),
    );

    await Promise.all([registry.register(record), registry.register(record), registry.update("t", record)]);
    expect(maxInFlight).toBe(1);
  });

  it("maps a network failure to RegistryUnavailableError", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));
    await expect(registry.get("t")).rejects.toBeInstanceOf(RegistryUnavailableError);
  });

  it("maps 404 to RegistryNotFoundError", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({}, 404)));
    await expect(registry.get("t")).rejects.toBeInstanceOf(RegistryNotFoundError);
  });

  it("reports other HTTP errors with the status code", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nonce too low\nstack...", { status: 500 })));
    await expect(registry.register(record)).rejects.toThrow("Registry returned 500: nonce too low");
  });

  it("reads a specific version with the id:version path", async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(async () => reply({ id: "t", data: record, checksum: "0xAA", version: 2 }));
    vi.stubGlobal("fetch", fetchMock);
    await registry.getVersion("urn:tar:x", 2);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/api\/v1\/TAR\/version\/urn:tar:x:2$/);
  });
});
