import { describe, expect, it } from "vitest";
import type { Asset } from "./types";
import { buildAssetQuery, sortAssets } from "./asset-registry";

function asset(overrides: Partial<Asset>): Asset {
  return {
    id: "asset-1",
    name: "Asset 1",
    category: "Legal document",
    status: "registered",
    updating: false,
    network: { chainId: 31337, name: "Local Anvil" },
    currentVersion: 1,
    versions: [{
      version: 1,
      fileHash: "a".repeat(64),
      checksum: "0x" + "b".repeat(64),
      registeredAt: "2026-12-01T10:00:00.000Z",
      fileSize: 1024,
    }],
    createdAt: "2026-12-01T09:00:00.000Z",
    ...overrides,
  };
}

describe("sortAssets", () => {
  it("sorts names naturally without mutating the source list", () => {
    const assets = [asset({ id: "10", name: "Asset 10" }), asset({ id: "2", name: "Asset 2" })];

    expect(sortAssets(assets, "name", "asc").map(({ name }) => name)).toEqual(["Asset 2", "Asset 10"]);
    expect(assets.map(({ name }) => name)).toEqual(["Asset 10", "Asset 2"]);
  });

  it("sorts registered assets by their current version's registration time", () => {
    const older = asset({ id: "older" });
    const newer = asset({
      id: "newer",
      versions: [{
        version: 1,
        fileHash: "c".repeat(64),
        checksum: "0x" + "d".repeat(64),
        registeredAt: "2026-12-04T10:00:00.000Z",
        fileSize: 2048,
      }],
    });

    expect(sortAssets([older, newer], "registeredAt", "desc").map(({ id }) => id)).toEqual(["newer", "older"]);
  });

  it("keeps assets without verification history last in either direction", () => {
    const checked = asset({
      id: "checked",
      lastVerification: { at: "2026-12-03T10:00:00.000Z", outcome: "verified" },
    });
    const neverChecked = asset({ id: "never-checked", lastVerification: undefined });

    expect(sortAssets([neverChecked, checked], "lastVerification", "asc").map(({ id }) => id)).toEqual(["checked", "never-checked"]);
    expect(sortAssets([neverChecked, checked], "lastVerification", "desc").map(({ id }) => id)).toEqual(["checked", "never-checked"]);
  });

  it("orders version zero as unregistered while preserving valid version numbers", () => {
    const unregistered = asset({ id: "pending", status: "pending", currentVersion: 0, versions: [] });
    const registered = asset({ id: "registered", currentVersion: 2 });

    expect(sortAssets([unregistered, registered], "currentVersion", "desc").map(({ id }) => id)).toEqual(["registered", "pending"]);
  });
});

describe("buildAssetQuery", () => {
  it("trims and includes selected search and filter values", () => {
    expect(buildAssetQuery("  policy  ", "Policy document", "failed")).toBe(
      "q=policy&category=Policy+document&status=failed",
    );
  });

  it("omits unset filters", () => {
    expect(buildAssetQuery("  ", "", "")).toBe("");
  });
});
