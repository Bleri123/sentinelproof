"use client";

import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Filter,
  Layers3,
  LoaderCircle,
  RefreshCw,
  ShieldAlert,
  Upload,
  Wifi,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ActivityEvent } from "@/lib/types";
import { EmptyState, ErrorBanner } from "@/app/components/ui/states";
import { PageHeader } from "@/app/components/ui/page-header";

type ActivityFilter = "all" | ActivityEvent["type"];

const FILTERS: { value: ActivityFilter; label: string }[] = [
  { value: "all", label: "All activity" },
  { value: "registration", label: "Registrations" },
  { value: "verification", label: "Verifications" },
  { value: "mismatch", label: "Mismatches" },
  { value: "failure", label: "Failures" },
  { value: "version", label: "Versions" },
  { value: "connection", label: "Connections" },
];

const EVENT_STYLE: Record<ActivityEvent["type"], {
  label: string;
  icon: typeof Activity;
  iconClass: string;
  badgeClass: string;
}> = {
  registration: {
    label: "Registration",
    icon: Upload,
    iconClass: "border-emerald-400/15 bg-emerald-400/[0.08] text-emerald-300",
    badgeClass: "border-emerald-400/15 bg-emerald-400/[0.06] text-emerald-300",
  },
  verification: {
    label: "Verification",
    icon: CheckCircle2,
    iconClass: "border-blue-400/15 bg-blue-400/[0.08] text-blue-300",
    badgeClass: "border-blue-400/15 bg-blue-400/[0.06] text-blue-300",
  },
  mismatch: {
    label: "Mismatch",
    icon: ShieldAlert,
    iconClass: "border-rose-400/15 bg-rose-400/[0.08] text-rose-300",
    badgeClass: "border-rose-400/15 bg-rose-400/[0.06] text-rose-300",
  },
  failure: {
    label: "Failure",
    icon: XCircle,
    iconClass: "border-rose-400/15 bg-rose-400/[0.08] text-rose-300",
    badgeClass: "border-rose-400/15 bg-rose-400/[0.06] text-rose-300",
  },
  version: {
    label: "Version",
    icon: Layers3,
    iconClass: "border-amber-300/15 bg-amber-300/[0.08] text-amber-200",
    badgeClass: "border-amber-300/15 bg-amber-300/[0.06] text-amber-200",
  },
  connection: {
    label: "Connection",
    icon: Wifi,
    iconClass: "border-slate-400/15 bg-slate-400/[0.08] text-slate-300",
    badgeClass: "border-slate-400/15 bg-slate-400/[0.06] text-slate-300",
  },
};

const dateFormatter = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
});

function isActivityEvent(value: unknown): value is ActivityEvent {
  if (typeof value !== "object" || value === null) return false;
  if (!("id" in value) || typeof value.id !== "string") return false;
  if (!("at" in value) || typeof value.at !== "string" || !Number.isFinite(Date.parse(value.at))) return false;
  if (!("type" in value) || typeof value.type !== "string" || !(value.type in EVENT_STYLE)) return false;
  if (!("title" in value) || typeof value.title !== "string") return false;
  if ("detail" in value && value.detail !== undefined && typeof value.detail !== "string") return false;
  if ("assetId" in value && value.assetId !== undefined && typeof value.assetId !== "string") return false;
  return true;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "An unexpected error occurred while loading activity.";
}

function apiError(payload: unknown, fallback: string) {
  return typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    typeof payload.error === "string"
    ? payload.error
    : fallback;
}

export function ActivityScreen() {
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadActivity() {
      setLoading(true);
      setError(null);
      const query = new URLSearchParams({ limit: "200" });
      if (filter !== "all") query.set("type", filter);

      try {
        const response = await fetch(`/api/activity?${query}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        let payload: unknown;
        try {
          payload = await response.json();
        } catch {
          throw new Error(response.ok
            ? "The activity service returned an invalid response."
            : `Activity could not be loaded (HTTP ${response.status}).`);
        }
        if (!response.ok) {
          throw new Error(apiError(payload, `Activity could not be loaded (HTTP ${response.status}).`));
        }
        if (!Array.isArray(payload) || !payload.every(isActivityEvent)) {
          throw new Error("The activity service returned data in an unexpected format.");
        }
        setEvents(payload);
      } catch (loadError) {
        if (!controller.signal.aborted) setError(errorMessage(loadError));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadActivity();
    return () => controller.abort();
  }, [filter, retryCount]);

  const latestEvent = events[0];

  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="Activity log"
        description="A timestamped record of asset registrations, verification outcomes, version updates, and service events."
        actions={
          <button
            type="button"
            onClick={() => setRetryCount((count) => count + 1)}
            disabled={loading}
            className="focus-ring inline-flex h-10 items-center gap-2 rounded-md border border-white/[0.08] bg-white/[0.035] px-3.5 text-sm font-medium text-slate-200 transition hover:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        }
      />

      <section className="mb-5 grid gap-3 sm:grid-cols-3" aria-label="Activity summary">
        <SummaryCard
          label="Events in view"
          value={loading && events.length === 0 ? "—" : String(events.length)}
          detail="Most recent events"
          icon={Activity}
          tone="text-emerald-300"
        />
        <SummaryCard
          label="Latest event"
          value={latestEvent ? dateFormatter.format(new Date(latestEvent.at)) : "—"}
          detail={latestEvent ? latestEvent.title : "No events loaded"}
          icon={Clock3}
          tone="text-blue-300"
        />
        <SummaryCard
          label="History window"
          value="200"
          detail="Newest events returned by the API"
          icon={Layers3}
          tone="text-amber-200"
        />
      </section>

      <section className="surface-card overflow-hidden rounded-xl" aria-label="Activity events">
        <div className="flex flex-col gap-3 border-b border-white/[0.055] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-200">Event stream</h2>
            <p className="mt-1 text-xs text-slate-600">Newest first · timestamps shown in your local time</p>
          </div>
          <label className="flex h-9 items-center gap-2 rounded-md border border-white/[0.07] bg-black/15 px-3 text-xs text-slate-400">
            <Filter className="size-3.5 shrink-0 text-slate-500" />
            <span className="sr-only">Filter activity by type</span>
            <select
              value={filter}
              onChange={(event) => {
                const selected = FILTERS.find((option) => option.value === event.target.value);
                if (selected) setFilter(selected.value);
              }}
              className="focus-ring min-w-36 bg-transparent text-xs text-slate-200"
              aria-label="Filter activity by type"
            >
              {FILTERS.map((option) => (
                <option key={option.value} value={option.value} className="bg-[#0d1117]">
                  {option.label}
                </option>
              ))}
            </select>
            {loading ? <LoaderCircle className="size-3.5 animate-spin text-slate-500" aria-label="Loading events" /> : null}
          </label>
        </div>

        {error ? (
          <div className="p-4 sm:p-5">
            <ErrorBanner message={error} retry={() => setRetryCount((count) => count + 1)} />
          </div>
        ) : null}

        {loading && events.length === 0 ? (
          <div className="space-y-3 p-5" role="status" aria-label="Loading activity">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="flex animate-pulse items-center gap-3 py-2">
                <div className="size-10 rounded-lg bg-white/[0.04]" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-1/3 rounded bg-white/[0.05]" />
                  <div className="h-3 w-2/3 rounded bg-white/[0.035]" />
                </div>
              </div>
            ))}
          </div>
        ) : !loading && events.length === 0 && !error ? (
          <div className="p-5">
            <EmptyState
              title={filter === "all" ? "No activity yet" : `No ${FILTERS.find((option) => option.value === filter)?.label.toLowerCase()} yet`}
              description={filter === "all"
                ? "Events will appear here as assets are registered, verified, or updated."
                : "Try another event type or return when there is new activity."}
            />
          </div>
        ) : (
          <div className="divide-y divide-white/[0.045]">
            {events.map((event) => {
              const style = EVENT_STYLE[event.type];
              const Icon = style.icon;
              return (
                <article key={event.id} className="group flex gap-3.5 px-4 py-4 transition hover:bg-white/[0.015] sm:gap-4 sm:px-5">
                  <div className={`mt-0.5 grid size-10 shrink-0 place-items-center rounded-lg border ${style.iconClass}`}>
                    <Icon className="size-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-medium text-slate-200">{event.title}</h3>
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${style.badgeClass}`}>
                            {style.label}
                          </span>
                        </div>
                        {event.detail ? <p className="mt-1.5 break-words text-xs leading-5 text-slate-500">{event.detail}</p> : null}
                      </div>
                      <time
                        dateTime={event.at}
                        className="shrink-0 text-[11px] text-slate-500 sm:pl-3 sm:text-right"
                        title={new Date(event.at).toISOString()}
                      >
                        {dateFormatter.format(new Date(event.at))}
                      </time>
                    </div>
                    {event.assetId ? (
                      <Link
                        href={`/assets/${encodeURIComponent(event.assetId)}`}
                        className="focus-ring mt-2 inline-flex items-center gap-1 rounded text-[11px] font-medium text-slate-500 transition hover:text-emerald-300"
                      >
                        View asset <ArrowUpRight className="size-3" />
                      </Link>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-white/[0.055] px-4 py-3 text-[11px] text-slate-600 sm:px-5">
          <span>{filter === "all" ? "All event types" : FILTERS.find((option) => option.value === filter)?.label}</span>
          <span>{events.length} {events.length === 1 ? "event" : "events"}</span>
        </div>
      </section>
    </>
  );
}

function SummaryCard({
  label,
  value,
  detail,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  icon: typeof Activity;
  tone: string;
}) {
  return (
    <div className="surface-card rounded-xl p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500">{label}</div>
          <div className="mt-2 truncate text-lg font-semibold tracking-tight text-slate-100">{value}</div>
          <div className="mt-1 truncate text-xs text-slate-600">{detail}</div>
        </div>
        <div className={`grid size-9 shrink-0 place-items-center rounded-lg bg-white/[0.035] ${tone}`}>
          <Icon className="size-4" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
