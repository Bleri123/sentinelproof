import { describe, expect, it, vi } from "vitest";

// buildRecord is pure; keep the database out of unit tests.
vi.mock("./db", () => ({ db: {} }));
const { buildRecord, CATEGORIES } = await import("./assets");

const file = { fileHash: "b".repeat(64), fileSize: 1234, fileName: "contract.pdf" };
const at = "2026-12-05T12:00:00.000Z";

describe("buildRecord", () => {
  it("builds the integrity record we register as a TAR", () => {
    expect(buildRecord({ id: "a1", category: "Legal document", includeFileName: true }, file, at)).toEqual({
      type: "DocumentIntegrity",
      assetId: "a1",
      category: "Legal document",
      algorithm: "SHA-256",
      fileHash: file.fileHash,
      fileSize: 1234,
      fileName: "contract.pdf",
      registeredAt: at,
      status: "active",
    });
  });

  it("leaves the file name out when the user opts out", () => {
    const r = buildRecord({ id: "a1", category: "Legal document", includeFileName: false }, file, at);
    expect(r).not.toHaveProperty("fileName");
  });

  it("never puts file contents in the record", () => {
    for (const category of CATEGORIES) {
      const r = buildRecord({ id: "a1", category, includeFileName: true }, file, at);
      expect(Object.keys(r).sort()).toEqual(
        ["algorithm", "assetId", "category", "fileHash", "fileName", "fileSize", "registeredAt", "status", "type"],
      );
    }
  });

  it.each([
    ["Software release", "SoftwareReleaseIntegrity"],
    ["Audit log", "AuditLogSnapshot"],
    ["Other digital asset", "DigitalAssetIntegrity"],
    ["Policy document", "DocumentIntegrity"],
  ])("maps %s to record type %s", (category, type) => {
    expect(buildRecord({ id: "a1", category, includeFileName: true }, file, at).type).toBe(type);
  });
});
