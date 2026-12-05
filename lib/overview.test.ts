import { describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({ db: {} }));
const { bucketByDay } = await import("./overview");

const now = new Date("2026-12-05T15:00:00Z");
const at = (iso: string, outcome: string) => ({ createdAt: new Date(iso), outcome });

describe("bucketByDay", () => {
  it("returns one bucket per day, oldest first, including empty days", () => {
    const days = bucketByDay([], 3, now);
    expect(days.map((d) => d.date)).toEqual(["2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(days.every((d) => d.verified + d.mismatch + d.proofFailed + d.other === 0)).toBe(true);
  });

  it("counts each outcome in its own column", () => {
    const days = bucketByDay(
      [
        at("2026-12-05T09:00:00Z", "verified"),
        at("2026-12-05T10:00:00Z", "verified"),
        at("2026-12-05T11:00:00Z", "mismatch"),
        at("2026-12-04T11:00:00Z", "proof_failed"),
        at("2026-12-04T12:00:00Z", "registry_unavailable"),
        at("2026-12-04T13:00:00Z", "error"),
      ],
      2,
      now,
    );
    expect(days).toEqual([
      { date: "2026-12-04", verified: 0, mismatch: 0, proofFailed: 1, other: 2 },
      { date: "2026-12-05", verified: 2, mismatch: 1, proofFailed: 0, other: 0 },
    ]);
  });

  it("ignores rows outside the window", () => {
    const days = bucketByDay([at("2026-11-01T09:00:00Z", "verified")], 7, now);
    expect(days.reduce((n, d) => n + d.verified, 0)).toBe(0);
  });
});
