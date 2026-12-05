// Numbers for the overview page and GET /api/stats. Real data only, straight from the database.
import "server-only";
import { db } from "./db";
import { listActivity, listAssets } from "./assets";
import type { ActivityEvent, Asset, Outcome } from "./types";

export const OUTCOMES: Outcome[] = [
  "verified",
  "mismatch",
  "proof_failed",
  "pending",
  "registry_unavailable",
  "not_registered",
  "error",
];

export interface DayCount {
  /** YYYY-MM-DD (UTC) */
  date: string;
  verified: number;
  mismatch: number;
  /** proof_failed: the record no longer matches the chain */
  proofFailed: number;
  /** every other outcome (pending, not registered, unavailable, error) */
  other: number;
}

export interface RecentVerification {
  id: string;
  at: string;
  outcome: Outcome;
  message: string;
  assetId?: string;
  assetName?: string;
}

export interface Overview {
  assets: { total: number; registered: number; pending: number; failed: number; categories: number };
  verifications: { total: number; byOutcome: Record<Outcome, number> };
  perDay: DayCount[];
  recentAssets: Asset[];
  recentVerifications: RecentVerification[];
  recentActivity: ActivityEvent[];
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/** One bucket per UTC day for the last `days` days (oldest first), including empty days. */
export function bucketByDay(rows: { createdAt: Date; outcome: string }[], days: number, now: Date): DayCount[] {
  const buckets = new Map<string, DayCount>();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (let i = days - 1; i >= 0; i--) {
    const date = dayKey(new Date(today - i * 86_400_000));
    buckets.set(date, { date, verified: 0, mismatch: 0, proofFailed: 0, other: 0 });
  }
  for (const r of rows) {
    const b = buckets.get(dayKey(r.createdAt));
    if (!b) continue;
    if (r.outcome === "verified") b.verified++;
    else if (r.outcome === "mismatch") b.mismatch++;
    else if (r.outcome === "proof_failed") b.proofFailed++;
    else b.other++;
  }
  return [...buckets.values()];
}

export async function getOverview(now = new Date(), days = 14): Promise<Overview> {
  const since = new Date(now.getTime() - days * 86_400_000);
  const [statusGroups, categoryGroups, outcomeGroups, recentRows, dayRows, recentAssets, recentActivity] =
    await Promise.all([
      db.asset.groupBy({ by: ["status"], _count: { _all: true } }),
      db.asset.groupBy({ by: ["category"], where: { status: "registered" } }),
      db.verification.groupBy({ by: ["outcome"], _count: { _all: true } }),
      db.verification.findMany({
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { asset: { select: { name: true } } },
      }),
      db.verification.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true, outcome: true } }),
      listAssets({ sort: "createdAt", order: "desc" }).then((a) => a.slice(0, 5)),
      listActivity(undefined, 6),
    ]);

  const byStatus = Object.fromEntries(statusGroups.map((g) => [g.status, g._count._all]));
  const byOutcome = Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<Outcome, number>;
  for (const g of outcomeGroups) if (g.outcome in byOutcome) byOutcome[g.outcome as Outcome] = g._count._all;

  return {
    assets: {
      total: statusGroups.reduce((n, g) => n + g._count._all, 0),
      registered: byStatus.registered ?? 0,
      pending: byStatus.pending ?? 0,
      failed: byStatus.failed ?? 0,
      categories: categoryGroups.length,
    },
    verifications: { total: outcomeGroups.reduce((n, g) => n + g._count._all, 0), byOutcome },
    perDay: bucketByDay(dayRows, days, now),
    recentAssets,
    recentVerifications: recentRows.map((r) => ({
      id: r.id,
      at: r.createdAt.toISOString(),
      outcome: r.outcome as Outcome,
      message: r.message,
      assetId: r.assetId ?? undefined,
      assetName: r.asset?.name,
    })),
    recentActivity,
  };
}
