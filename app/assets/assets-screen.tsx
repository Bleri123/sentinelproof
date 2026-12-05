"use client";

import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Clock3,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Asset, AssetVersion, Category, Outcome, RegistrationStatus } from "@/lib/types";
import { buildAssetQuery, sortAssets, type AssetSortKey, type SortDirection } from "@/lib/asset-registry";
import { CopyButton } from "@/app/components/ui/copy-button";
import { HashDisplay } from "@/app/components/ui/hash-display";
import { PageHeader } from "@/app/components/ui/page-header";
import { StatusBadge } from "@/app/components/ui/status-badge";
import { EmptyState, ErrorBanner, LoadingState } from "@/app/components/ui/states";

const CATEGORIES: Category[] = [
  "Legal document",
  "Financial record",
  "Policy document",
  "Software release",
  "Audit log",
  "Other digital asset",
];

const OUTCOMES: Outcome[] = [
  "verified",
  "mismatch",
  "proof_failed",
  "pending",
  "registry_unavailable",
  "not_registered",
  "error",
];

const STATUSES: RegistrationStatus[] = ["registered", "pending", "failed"];

interface SortState {
  key: AssetSortKey;
  direction: SortDirection;
}

function isCategory(value: unknown): value is Category {
  return typeof value === "string" && CATEGORIES.some((category) => category === value);
}

function isOutcome(value: unknown): value is Outcome {
  return typeof value === "string" && OUTCOMES.some((outcome) => outcome === value);
}

function isAssetVersion(value: unknown): value is AssetVersion {
  if (typeof value !== "object" || value === null) return false;
  return (
    "version" in value &&
    typeof value.version === "number" &&
    "fileHash" in value &&
    typeof value.fileHash === "string" &&
    "checksum" in value &&
    typeof value.checksum === "string" &&
    "registeredAt" in value &&
    typeof value.registeredAt === "string" &&
    "fileSize" in value &&
    typeof value.fileSize === "number" &&
    (!("fileName" in value) || value.fileName === undefined || typeof value.fileName === "string")
  );
}

function isAsset(value: unknown): value is Asset {
  if (typeof value !== "object" || value === null) return false;
  return (
    "id" in value &&
    typeof value.id === "string" &&
    "name" in value &&
    typeof value.name === "string" &&
    "category" in value &&
    isCategory(value.category) &&
    "status" in value &&
    (value.status === "pending" || value.status === "registered" || value.status === "failed") &&
    "updating" in value &&
    typeof value.updating === "boolean" &&
    "network" in value &&
    typeof value.network === "object" &&
    value.network !== null &&
    "chainId" in value.network &&
    typeof value.network.chainId === "number" &&
    "name" in value.network &&
    typeof value.network.name === "string" &&
    "currentVersion" in value &&
    typeof value.currentVersion === "number" &&
    "versions" in value &&
    Array.isArray(value.versions) &&
    value.versions.every(isAssetVersion) &&
    "createdAt" in value &&
    typeof value.createdAt === "string" &&
    (!("description" in value) || value.description === undefined || typeof value.description === "string") &&
    (!("error" in value) || value.error === undefined || typeof value.error === "string") &&
    (!("versionError" in value) || value.versionError === undefined || typeof value.versionError === "string") &&
    (!("tarId" in value) || value.tarId === undefined || typeof value.tarId === "string") &&
    (!("contractAddress" in value) || value.contractAddress === undefined || typeof value.contractAddress === "string") &&
    (!("lastVerification" in value) ||
      value.lastVerification === undefined ||
      (typeof value.lastVerification === "object" &&
        value.lastVerification !== null &&
        "at" in value.lastVerification &&
        typeof value.lastVerification.at === "string" &&
        "outcome" in value.lastVerification &&
        isOutcome(value.lastVerification.outcome)))
  );
}

function isAssetList(value: unknown): value is Asset[] {
  return Array.isArray(value) && value.every(isAsset);
}

function errorMessage(payload: unknown, fallback: string) {
  if (typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string") {
    return payload.error;
  }
  return fallback;
}

function currentVersion(asset: Asset) {
  return asset.versions.find((version) => version.version === asset.currentVersion);
}

function registrationDate(asset: Asset) {
  return currentVersion(asset)?.registeredAt;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unknown date"
    : new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function RegisteredDate({ asset }: { asset: Asset }) {
  const date = registrationDate(asset);
  if (date) {
    return <time dateTime={date} className="whitespace-nowrap text-xs text-slate-400">{formatDate(date)}</time>;
  }
  return <span className="text-xs text-slate-600">{asset.status === "pending" ? "Awaiting registration" : "Not registered"}</span>;
}

function AssetStatus({ asset }: { asset: Asset }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <StatusBadge status={asset.status} spinning={asset.status === "pending"} />
      {asset.updating ? (
        <span className="inline-flex items-center gap-1 text-[10px] text-amber-200/80">
          <LoaderCircle className="size-3 animate-spin" /> Version update
        </span>
      ) : null}
    </div>
  );
}

function VerificationCell({ asset }: { asset: Asset }) {
  if (!asset.lastVerification) {
    return <span className="text-xs text-slate-600">Never verified</span>;
  }
  return (
    <div className="flex min-w-[145px] flex-col items-start gap-1">
      <StatusBadge status={asset.lastVerification.outcome} />
      <time dateTime={asset.lastVerification.at} className="text-[10px] text-slate-600">
        {formatDate(asset.lastVerification.at)}
      </time>
    </div>
  );
}

function TarId({ value }: { value?: string }) {
  if (!value) return <span className="text-xs text-slate-600">Not anchored</span>;
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <code className="max-w-40 truncate rounded border border-white/[0.06] bg-black/15 px-2 py-1.5 font-mono text-[10px] text-slate-400" title={value}>
        {value}
      </code>
      <CopyButton value={value} className="shrink-0" />
    </div>
  );
}

function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
}: {
  label: string;
  sortKey: AssetSortKey;
  sort: SortState;
  onSort: (key: AssetSortKey) => void;
}) {
  const active = sort.key === sortKey;
  const Icon = active ? (sort.direction === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
      className="px-4 py-3"
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`focus-ring inline-flex items-center gap-1.5 rounded text-[10px] font-semibold uppercase tracking-[0.12em] transition ${
          active ? "text-emerald-200" : "text-slate-500 hover:text-slate-300"
        }`}
      >
        {label}
        <Icon className="size-3" aria-hidden="true" />
      </button>
    </th>
  );
}

function DetailsLink({ asset, compact = false }: { asset: Asset; compact?: boolean }) {
  return (
    <Link
      href={`/assets/${encodeURIComponent(asset.id)}`}
      aria-label={`View details for ${asset.name}`}
      className={`focus-ring inline-flex items-center justify-center gap-1.5 rounded-md border border-white/[0.07] text-slate-400 transition hover:border-emerald-400/20 hover:bg-emerald-400/[0.05] hover:text-emerald-200 ${
        compact ? "size-8" : "h-8 px-2.5 text-[11px] font-medium"
      }`}
      title="View asset details"
    >
      {compact ? <ArrowRight className="size-3.5" /> : <>Details <ArrowRight className="size-3.5" /></>}
    </Link>
  );
}

function MobileAssetCard({ asset }: { asset: Asset }) {
  const version = currentVersion(asset);
  return (
    <article className="border-b border-white/[0.045] p-4 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            href={`/assets/${encodeURIComponent(asset.id)}`}
            className="focus-ring rounded text-sm font-semibold text-slate-200 hover:text-emerald-200"
          >
            {asset.name}
          </Link>
          <div className="mt-1 text-[11px] text-slate-500">{asset.category}</div>
        </div>
        <AssetStatus asset={asset} />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
        <div>
          <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-600">Registered</dt>
          <dd className="mt-1"><RegisteredDate asset={asset} /></dd>
        </div>
        <div>
          <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-600">Version</dt>
          <dd className="mt-1 font-mono text-xs text-slate-300">{asset.currentVersion || "—"}</dd>
        </div>
        <div className="col-span-2 min-w-0">
          <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-600">Current file hash</dt>
          <dd className="mt-1"><HashDisplay value={version?.fileHash} size="sm" /></dd>
        </div>
        <div className="col-span-2 min-w-0">
          <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-600">TAR ID</dt>
          <dd className="mt-1"><TarId value={asset.tarId} /></dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-600">Last verification</dt>
          <dd className="mt-1"><VerificationCell asset={asset} /></dd>
        </div>
      </dl>
      <div className="mt-4 flex justify-end">
        <DetailsLink asset={asset} />
      </div>
    </article>
  );
}

export function AssetsScreen() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "registeredAt", direction: "desc" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const query = useMemo(
    () => buildAssetQuery(debouncedSearch, category, status),
    [category, debouncedSearch, status],
  );

  useEffect(() => {
    const controller = new AbortController();
    async function loadAssets() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(`/api/assets${query ? `?${query}` : ""}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(errorMessage(payload, `Could not load assets (HTTP ${response.status}).`));
        }
        if (!isAssetList(payload)) {
          throw new Error("The server returned an unexpected asset list.");
        }
        if (!controller.signal.aborted) setAssets(payload);
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setAssets([]);
          setError(loadError instanceof Error ? loadError.message : "Could not load assets.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadAssets();
    return () => controller.abort();
  }, [query, reloadCount]);

  function retry() {
    setReloadCount((count) => count + 1);
  }

  function clearFilters() {
    setSearch("");
    setDebouncedSearch("");
    setCategory("");
    setStatus("");
  }

  function changeSort(key: AssetSortKey) {
    setSort((current) => ({
      key,
      direction: current.key === key ? (current.direction === "asc" ? "desc" : "asc") : key === "name" ? "asc" : "desc",
    }));
  }

  const sortedAssets = useMemo(
    () => sortAssets(assets, sort.key, sort.direction),
    [assets, sort.direction, sort.key],
  );
  const filtersActive = Boolean(search.trim() || category || status);

  return (
    <>
      <PageHeader
        eyebrow="Integrity records"
        title="Asset registry"
        description="Search registered assets, check their latest fingerprints, and open the full version history."
        actions={
          <Link
            href="/register"
            className="focus-ring inline-flex h-10 items-center gap-2 rounded-md border border-emerald-400/20 bg-emerald-400 px-3.5 text-sm font-semibold text-[#082016] transition hover:bg-emerald-300"
          >
            <Plus className="size-4" /> Register asset
          </Link>
        }
      />

      <section className="surface-card mb-4 rounded-xl p-3.5 sm:p-4" aria-label="Asset search and filters">
        <div className="grid gap-3 md:grid-cols-[minmax(240px,1fr)_minmax(170px,.55fr)_minmax(150px,.45fr)_auto] md:items-end">
          <div>
            <label htmlFor="asset-search" className="mb-1.5 block text-[11px] font-medium text-slate-500">Search assets</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-600" aria-hidden="true" />
              <input
                id="asset-search"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by asset name…"
                className="focus-ring h-10 w-full rounded-md border border-white/[0.07] bg-black/15 pl-9 pr-3 text-sm text-slate-200 outline-none placeholder:text-slate-600"
              />
            </div>
          </div>
          <div>
            <label htmlFor="asset-category" className="mb-1.5 block text-[11px] font-medium text-slate-500">Category</label>
            <select
              id="asset-category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="focus-ring h-10 w-full rounded-md border border-white/[0.07] bg-[#0d1117] px-3 text-sm text-slate-300 outline-none"
            >
              <option value="">All categories</option>
              {CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="asset-status" className="mb-1.5 block text-[11px] font-medium text-slate-500">Status</label>
            <select
              id="asset-status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="focus-ring h-10 w-full rounded-md border border-white/[0.07] bg-[#0d1117] px-3 text-sm text-slate-300 outline-none"
            >
              <option value="">All statuses</option>
              {STATUSES.map((item) => <option key={item} value={item}>{item === "registered" ? "Registered" : item === "pending" ? "Pending" : "Failed"}</option>)}
            </select>
          </div>
          <div className="flex items-end gap-2">
            {filtersActive ? (
              <button
                type="button"
                onClick={clearFilters}
                className="focus-ring inline-flex h-10 items-center gap-2 rounded-md border border-white/[0.07] px-3 text-xs font-medium text-slate-400 transition hover:bg-white/[0.04] hover:text-slate-200"
              >
                <SlidersHorizontal className="size-3.5" /> Clear filters
              </button>
            ) : null}
          </div>
        </div>
      </section>

      <section className="surface-card overflow-hidden rounded-xl" aria-label="Assets">
        <div className="flex min-h-14 items-center justify-between gap-3 border-b border-white/[0.055] px-4 sm:px-5">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-semibold text-slate-200">Assets</h2>
            {!loading && !error ? (
              <span className="rounded-full border border-white/[0.07] bg-white/[0.025] px-2 py-0.5 text-[10px] text-slate-500">
                {assets.length === 500 ? "500 max" : assets.length}
              </span>
            ) : null}
            {loading ? <LoaderCircle className="size-3.5 animate-spin text-slate-500" aria-label="Loading assets" /> : null}
          </div>
          <button
            type="button"
            onClick={retry}
            disabled={loading}
            className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[11px] font-medium text-slate-500 transition hover:bg-white/[0.04] hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>

        {error ? (
          <div className="p-4 sm:p-5"><ErrorBanner title="Unable to load assets" message={error} retry={retry} /></div>
        ) : loading ? (
          <div className="p-5"><LoadingState label="Loading asset registry" /></div>
        ) : assets.length === 0 ? (
          <div className="p-4 sm:p-5">
            <EmptyState
              title={filtersActive ? "No matching assets" : "No assets yet"}
              description={filtersActive ? "Try a different search or clear the selected filters." : "Register a file to create the first integrity record."}
              action={
                filtersActive ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="focus-ring rounded-md border border-white/[0.08] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/[0.04]"
                  >
                    Clear filters
                  </button>
                ) : (
                  <Link href="/register" className="focus-ring rounded-md bg-emerald-400 px-3 py-2 text-xs font-semibold text-[#082016] hover:bg-emerald-300">
                    Register an asset
                  </Link>
                )
              }
            />
          </div>
        ) : (
          <>
            <div className="divide-y divide-white/[0.045] md:hidden">
              {sortedAssets.map((asset) => <MobileAssetCard key={asset.id} asset={asset} />)}
            </div>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[1120px] text-left">
                <thead className="border-b border-white/[0.045]">
                  <tr>
                    <SortHeader label="Name" sortKey="name" sort={sort} onSort={changeSort} />
                    <th scope="col" className="px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Type</th>
                    <SortHeader label="Registered" sortKey="registeredAt" sort={sort} onSort={changeSort} />
                    <SortHeader label="Version" sortKey="currentVersion" sort={sort} onSort={changeSort} />
                    <th scope="col" className="px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Current file hash</th>
                    <th scope="col" className="px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">TAR ID</th>
                    <th scope="col" className="px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Status</th>
                    <SortHeader label="Last verification" sortKey="lastVerification" sort={sort} onSort={changeSort} />
                    <th scope="col" className="px-4 py-3 text-right text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {sortedAssets.map((asset) => {
                    const version = currentVersion(asset);
                    return (
                      <tr key={asset.id} className="group transition hover:bg-white/[0.018]">
                        <td className="max-w-[220px] px-4 py-3.5">
                          <Link
                            href={`/assets/${encodeURIComponent(asset.id)}`}
                            className="focus-ring block truncate rounded text-xs font-semibold text-slate-200 transition group-hover:text-emerald-200"
                            title={asset.name}
                          >
                            {asset.name}
                          </Link>
                          <div className="mt-1 truncate font-mono text-[9px] text-slate-600" title={asset.id}>{asset.id}</div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-400">{asset.category}</td>
                        <td className="px-4 py-3.5"><RegisteredDate asset={asset} /></td>
                        <td className="px-4 py-3.5 font-mono text-xs text-slate-300">{asset.currentVersion || "—"}</td>
                        <td className="max-w-[190px] px-4 py-3.5"><HashDisplay value={version?.fileHash} size="sm" /></td>
                        <td className="px-4 py-3.5"><TarId value={asset.tarId} /></td>
                        <td className="px-4 py-3.5"><AssetStatus asset={asset} /></td>
                        <td className="px-4 py-3.5"><VerificationCell asset={asset} /></td>
                        <td className="px-4 py-3.5 text-right"><DetailsLink asset={asset} compact /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {!loading && !error && assets.length === 500 ? (
        <p className="mt-3 flex items-center gap-1.5 text-[10px] text-slate-600">
          <Clock3 className="size-3" /> Showing the first 500 matching assets. Narrow the search to find a specific record.
        </p>
      ) : null}
    </>
  );
}
