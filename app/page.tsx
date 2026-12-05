import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import {
  ArrowRight,
  Box,
  CheckCircle2,
  Clock3,
  FlaskConical,
  Plus,
  SearchCheck,
  ShieldAlert,
} from "lucide-react";
import { PageHeader } from "@/app/components/ui/page-header";
import { StatusBadge } from "@/app/components/ui/status-badge";
import { HashDisplay } from "@/app/components/ui/hash-display";
import { EmptyState, LoadingState } from "@/app/components/ui/states";
import { VerificationChart } from "@/app/components/verification-chart";
import { getHealth } from "@/lib/health";
import { getOverview } from "@/lib/overview";
import type { Health } from "@/lib/types";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function Home() {
  return (
    <>
      <PageHeader
        eyebrow="Workspace overview"
        title="Integrity overview"
        description="Monitor registered assets, verification results, and Registry anchor health."
        actions={
          <>
            <Link href="/demo" className="focus-ring inline-flex h-10 items-center gap-2 rounded-md border border-white/[0.08] bg-white/[0.035] px-3.5 text-sm font-medium text-slate-200 transition hover:bg-white/[0.07]">
              <FlaskConical className="size-4" />
              Run demo
            </Link>
            <Link href="/verify" className="focus-ring inline-flex h-10 items-center gap-2 rounded-md border border-white/[0.08] bg-white/[0.035] px-3.5 text-sm font-medium text-slate-200 transition hover:bg-white/[0.07]">
              <SearchCheck className="size-4" />
              Verify file
            </Link>
            <Link href="/register" className="focus-ring inline-flex h-10 items-center gap-2 rounded-md border border-emerald-400/20 bg-emerald-400 px-3.5 text-sm font-semibold text-[#082016] transition hover:bg-emerald-300">
              <Plus className="size-4" />
              Register asset
            </Link>
          </>
        }
      />
      <Suspense fallback={<LoadingState label="Loading overview" />}>
        <OverviewContent />
      </Suspense>
    </>
  );
}

// Reads the database and the registry/chain status at request time (never prerendered).
async function OverviewContent() {
  await connection();
  const [overview, health] = await Promise.all([getOverview(), getHealth()]);
  const { assets, verifications, perDay, recentAssets, recentVerifications } = overview;
  const outcomes = verifications.byOutcome;
  const alerts = outcomes.mismatch + outcomes.proof_failed;

  const summary = [
    {
      label: "Registered assets",
      value: assets.registered,
      detail: `Across ${plural(assets.categories, "category", "categories")}`,
      icon: Box,
      tone: "text-emerald-300",
      background: "bg-emerald-400/[0.08]",
    },
    {
      label: "Verified",
      value: outcomes.verified,
      detail: `Of ${plural(verifications.total, "check")}`,
      icon: CheckCircle2,
      tone: "text-emerald-300",
      background: "bg-emerald-400/[0.08]",
    },
    {
      label: "Integrity alerts",
      value: alerts,
      detail: `${plural(outcomes.mismatch, "changed file")} · ${plural(outcomes.proof_failed, "proof failure")}`,
      icon: ShieldAlert,
      tone: "text-rose-300",
      background: "bg-rose-400/[0.08]",
    },
    {
      label: "Pending",
      value: assets.pending, // waiting registrations (the status card shows the whole queue)
      detail: `${plural(assets.failed, "failed registration")}`,
      icon: Clock3,
      tone: "text-amber-300",
      background: "bg-amber-400/[0.08]",
    },
  ];

  return (
    <>
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Integrity summary">
        {summary.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="surface-card rounded-xl p-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs font-medium text-slate-500">{item.label}</div>
                  <div className="mt-2 text-3xl font-semibold tracking-tight text-slate-100">{item.value}</div>
                  <div className="mt-1.5 text-xs text-slate-600">{item.detail}</div>
                </div>
                <div className={`grid size-9 place-items-center rounded-lg ${item.background}`}>
                  <Icon className={`size-4 ${item.tone}`} />
                </div>
              </div>
            </div>
          );
        })}
      </section>

      <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,.75fr)]">
        <div className="surface-card min-w-0 rounded-xl">
          <CardHeader title="Verifications per day" subtitle="Last 14 days, by outcome" />
          <div className="px-3 py-4">
            <VerificationChart data={perDay} />
          </div>
        </div>
        <ServiceStatus health={health} />
      </section>

      <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,.75fr)]">
        <div className="surface-card min-w-0 rounded-xl">
          <CardHeader title="Recent assets" subtitle="Latest integrity records" href="/assets" linkLabel="View all" />
          {recentAssets.length === 0 ? (
            <div className="p-5">
              <EmptyState title="No assets yet" description="Register a file to create its first integrity record." />
            </div>
          ) : (
            <div className="divide-y divide-white/[0.045]">
              {recentAssets.map((asset) => {
                const latest = asset.versions.at(-1);
                return (
                  <Link
                    key={asset.id}
                    href={`/assets/${asset.id}`}
                    className="focus-ring group grid gap-3 px-5 py-4 transition hover:bg-white/[0.018] sm:grid-cols-[minmax(170px,1fr)_auto] sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-slate-200 group-hover:text-white">{asset.name}</span>
                        <StatusBadge status={asset.status} />
                      </div>
                      {latest ? (
                        <div className="mt-2">
                          <HashDisplay value={latest.fileHash} size="sm" />
                        </div>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between gap-4 sm:block sm:text-right">
                      <div className="text-xs text-slate-400">
                        {asset.currentVersion > 0 ? `Version ${asset.currentVersion}` : "Not anchored yet"}
                      </div>
                      {asset.lastVerification ? (
                        <div className="mt-1.5">
                          <StatusBadge status={asset.lastVerification.outcome} />
                        </div>
                      ) : null}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="surface-card min-w-0 rounded-xl">
          <CardHeader title="Recent verifications" subtitle="Latest checks, newest first" href="/activity" linkLabel="All events" />
          {recentVerifications.length === 0 ? (
            <div className="p-5">
              <EmptyState title="No checks yet" description="Verify a file to see its result here." />
            </div>
          ) : (
            <div className="divide-y divide-white/[0.045]">
              {recentVerifications.map((v) => (
                <div key={v.id} className="px-5 py-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-xs font-medium text-slate-300">{v.assetName ?? "Fingerprint lookup"}</span>
                    <StatusBadge status={v.outcome} />
                  </div>
                  <div className="mt-1.5 flex justify-between gap-3 text-[11px] text-slate-600">
                    <span className="truncate">{v.message}</span>
                    <time className="shrink-0" dateTime={v.at}>{formatDate(v.at)}</time>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}

function CardHeader({ title, subtitle, href, linkLabel }: { title: string; subtitle: string; href?: string; linkLabel?: string }) {
  return (
    <div className="flex h-14 items-center justify-between border-b border-white/[0.055] px-5">
      <div>
        <h2 className="text-sm font-semibold text-slate-200">{title}</h2>
        <p className="mt-0.5 text-[11px] text-slate-600">{subtitle}</p>
      </div>
      {href ? (
        <Link href={href} className="focus-ring inline-flex items-center gap-1 rounded-md text-xs font-medium text-slate-400 hover:text-slate-200">
          {linkLabel} <ArrowRight className="size-3.5" />
        </Link>
      ) : null}
    </div>
  );
}

function ServiceStatus({ health }: { health: Health }) {
  const rows = [
    { label: "Compellio Registry", ok: health.registry.ok, value: health.registry.ok ? "Reachable" : health.registry.message ?? "Unreachable" },
    {
      label: "Blockchain",
      ok: health.chain.ok,
      value: health.chain.ok ? `Chain ${health.chain.chainId} · block ${health.chain.blockNumber}` : health.chain.message ?? "Unreachable",
    },
    { label: "Registration queue", ok: true, value: health.queueDepth === 0 ? "Idle" : `${health.queueDepth} waiting` },
  ];
  return (
    <div className="surface-card rounded-xl">
      <CardHeader title="Service status" subtitle="Checked when this page loaded" />
      <dl className="divide-y divide-white/[0.045]">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-3 px-5 py-3.5">
            <dt className="text-xs text-slate-400">{r.label}</dt>
            <dd className="flex items-center gap-2 text-right text-xs text-slate-300">
              <span className={`size-1.5 rounded-full ${r.ok ? "bg-emerald-400" : "bg-rose-400"}`} aria-hidden />
              <span className="truncate">{r.value}</span>
              <span className="sr-only">{r.ok ? "(ok)" : "(problem)"}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="border-t border-white/[0.055] px-5 py-3 text-[11px] leading-relaxed text-slate-600">
        If the registry or chain is down, verification answers “registry unavailable”, never “verified”.
      </p>
    </div>
  );
}
