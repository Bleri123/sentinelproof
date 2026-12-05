import { describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({ db: {} }));
const { parseReceipts, replaceReceiptChecksum } = await import("./demo");

const csv =
  "urn:tar:eip155.31337:0xaa;11111111-1111-1111-1111-111111111111;0xAAA;1\n" +
  "urn:tar:eip155.31337:0xaa;22222222-2222-2222-2222-222222222222;0xBBB;2\n" +
  "urn:tar:eip155.31337:0xcc;33333333-3333-3333-3333-333333333333;0xCCC;1\n";

describe("registry receipts index", () => {
  it("parses tar id, file id, checksum and version", () => {
    expect(parseReceipts(csv)[1]).toEqual({
      tarId: "urn:tar:eip155.31337:0xaa",
      fileId: "22222222-2222-2222-2222-222222222222",
      checksum: "0xBBB",
      version: 2,
    });
  });

  it("changes only the checksum of the chosen record", () => {
    const out = replaceReceiptChecksum(csv, "22222222-2222-2222-2222-222222222222", "0xFORGED");
    expect(out).toBe(csv.replace("0xBBB", "0xFORGED"));
  });

  it("keeps Windows line endings intact", () => {
    const crlf = csv.replaceAll("\n", "\r\n");
    const out = replaceReceiptChecksum(crlf, "33333333-3333-3333-3333-333333333333", "0xNEW");
    expect(out).toBe(crlf.replace("0xCCC", "0xNEW"));
  });

  it("refuses when the record is not in the index", () => {
    expect(() => replaceReceiptChecksum(csv, "44444444-4444-4444-4444-444444444444", "0x1")).toThrow(/found 0/);
  });
});
