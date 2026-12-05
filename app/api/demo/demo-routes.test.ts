import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));
const tamper = await import("./tamper-record/route");
const restore = await import("./restore-record/route");

const post = (body: unknown) =>
  new Request("http://x/api/demo", { method: "POST", body: JSON.stringify(body) });

afterEach(() => vi.unstubAllEnvs());

describe("demo routes", () => {
  it("do not exist unless DEMO_MODE=true", async () => {
    vi.stubEnv("DEMO_MODE", "false");
    expect((await tamper.POST(post({ assetId: "a", fileHash: "a".repeat(64) }))).status).toBe(404);
    expect((await restore.POST(post({ assetId: "a" }))).status).toBe(404);
  });

  it("validate the fingerprint in demo mode", async () => {
    vi.stubEnv("DEMO_MODE", "true");
    expect((await tamper.POST(post({ assetId: "a", fileHash: "nope" }))).status).toBe(400);
  });
});
