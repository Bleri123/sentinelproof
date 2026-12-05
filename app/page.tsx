import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Box,
  CheckCircle2,
  Clock3,
  FileCheck2,
  Plus,
  SearchCheck,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";
import { PageHeader } from "@/app/components/ui/page-header";
import { StatusBadge } from "@/app/components/ui/status-badge";
import { HashDisplay } from "@/app/components/ui/hash-display";
import { MOCK_ACTIVITY, MOCK_ASSETS } from "@/lib/mock-ui";

const SUMMARY = [
  { label: "Registered assets", value: "12", detail: "Across 5 categories", icon: Box, tone: "text-emerald-300", background: "bg-emerald-400/[0.08]" },
  { label: "Verified", value: "34", detail: "Successful checks", icon: CheckCircle2, tone: "text-emerald-300", background: "bg-emerald-400/[0.08]" },
  { label: "Mismatches", value: "3", detail: "Files changed", icon: ShieldAlert, tone: "text-rose-300", background: "bg-rose-400/[0.08]" },
  { label: "Pending", value: "1", detail: "Registration queue", icon: Clock3, tone: "text-amber-300", background: "bg-amber-400/[0.08]" },
];

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function activityIcon(type: (typeof MOCK_ACTIVITY)[number]["type"]) {
  if (type === "verification") return <CheckCircle2 className="size-4 text-emerald-300" />;
  if (type === "mismatch") return <ShieldAlert className="size-4 text-rose-300" />;
  if (type === "failure") return <TriangleAlert className="size-4 text-rose-300" />;
  if (type === "version") return <Activity className="size-4 text-blue-300" />;
  return <FileCheck2 className="size-4 text-slate-400" />;
}

export default function Home() {
  return (
    <>
      <PageHeader
        eyebrow="Workspace overview"
        title="Integrity overview"
        description="Monitor registered assets, verification results, and Registry anchor health."
        actions={
          <>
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

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Integrity summary">
        {SUMMARY.map((item) => {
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
          <div className="flex h-14 items-center justify-between border-b border-white/[0.055] px-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-200">Recent assets</h2>
              <p className="mt-0.5 text-[11px] text-slate-600">Latest registered integrity records</p>
            </div>
            <Link href="/assets" className="focus-ring inline-flex items-center gap-1 rounded-md text-xs font-medium text-slate-400 hover:text-slate-200">
              View all <ArrowRight className="size-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-white/[0.045]">
            {MOCK_ASSETS.map((asset) => (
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
                  <div className="mt-2">
                    <HashDisplay value={asset.versions[0]?.fileHash} size="sm" />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-4 sm:block sm:text-right">
                  <div className="text-xs text-slate-400">Version {asset.currentVersion}</div>
                  {asset.lastVerification ? <div className="mt-1.5"><StatusBadge status={asset.lastVerification.outcome} /></div> : null}
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div className="surface-card rounded-xl">
          <div className="flex h-14 items-center justify-between border-b border-white/[0.055] px-5">
            <div>
              <h2 className="text-sm font-semibold text-slate-200">Recent activity</h2>
              <p className="mt-0.5 text-[11px] text-slate-600">Workspace event stream</p>
            </div>
            <Link href="/activity" className="focus-ring rounded-md text-xs font-medium text-slate-500 hover:text-slate-300">All events</Link>
          </div>
          <div className="divide-y divide-white/[0.045]">
            {MOCK_ACTIVITY.slice(0, 4).map((event) => (
              <div key={event.id} className="flex gap-3 px-5 py-3.5">
                <div className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md border border-white/[0.06] bg-white/[0.025]">
                  {activityIcon(event.type)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-slate-300">{event.title}</div>
                  {event.detail ? <div className="mt-1 truncate text-[11px] text-slate-600">{event.detail}</div> : null}
                </div>
                <time className="shrink-0 text-[10px] text-slate-600" dateTime={event.at}>
                  {formatDate(event.at).split(",")[1]?.trim() ?? ""}
                </time>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
