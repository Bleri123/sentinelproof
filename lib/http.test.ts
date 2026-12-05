import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseBody, sha256Hex } from "./http";

const jsonRequest = (body: string) => new Request("http://x/api", { method: "POST", body });

describe("sha256Hex", () => {
  it("accepts a 64-character hex digest and lowercases it", () => {
    expect(sha256Hex.parse("  " + "AB".repeat(32) + " ")).toBe("ab".repeat(32));
  });

  it.each(["", "abc", "g".repeat(64), "a".repeat(63), "a".repeat(65), "0x" + "a".repeat(64)])("rejects %j", (v) => {
    expect(sha256Hex.safeParse(v).success).toBe(false);
  });
});

describe("parseBody", () => {
  const schema = z.object({ fileHash: sha256Hex });

  it("returns 400 for a body that is not JSON", async () => {
    const r = await parseBody(jsonRequest("not json"), schema);
    expect("response" in r && r.response.status).toBe(400);
  });

  it("returns 400 naming the bad field", async () => {
    const r = await parseBody(jsonRequest(JSON.stringify({ fileHash: "nope" })), schema);
    if (!("response" in r)) throw new Error("expected a 400");
    expect(r.response.status).toBe(400);
    expect((await r.response.json()).error).toMatch(/^fileHash:/);
  });

  it("returns parsed data for a valid body", async () => {
    const r = await parseBody(jsonRequest(JSON.stringify({ fileHash: "A".repeat(64) })), schema);
    expect(r).toEqual({ data: { fileHash: "a".repeat(64) } });
  });
});
