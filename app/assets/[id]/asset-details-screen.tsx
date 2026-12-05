"use client";

import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpFromLine,
  CheckCircle2,
  Clock3,
  FileText,
  Fingerprint,
  History,
  LoaderCircle,
  Network,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Upload,
  XCircle,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import type { Asset, AssetVersion, Outcome, VerificationResult, VerificationStep } from "@/lib/types";
import { sha256File } from "@/lib/browser-hash";
import { buildProofReceipt } from "@/lib/proof-receipt";
import { failClosedRecordProof, isVerificationResult } from "@/lib/verification-ui";
import { getVersionUpdateState } from "@/lib/version-update-state";
import { CopyButton } from "@/app/components/ui/copy-button";
import { HashDisplay } from "@/app/components/ui/hash-display";
import { PageHeader } from "@/app/components/ui/page-header";
import { ProofReceiptActions } from "@/app/components/proof-receipt-actions";
import { StatusBadge } from "@/app/components/ui/status-badge";
import { EmptyState, ErrorBanner, LoadingState } from "@/app/components/ui/states";

interface AssetDetails extends Asset {
  verifications: VerificationResult[];
}

type VersionPhase = "ready" | "submitting" | "updating" | "success" | "failed" | "request-error" | "status-error" | "timed-out" | "unresolved";
type ProofState =
  | { kind: "idle" }
  | { kind: "loading"; version: number }
  | { kind: "error"; version: number; message: string }
  | { kind: "result"; version: number; result: VerificationResult };

const OUTCOME_SUMMARY: Record<Outcome, string> = {
  verified: "Verification passed",
  mismatch: "File integrity mismatch",
  proof_failed: "Registry proof failed",
  pending: "Verification pending",
  registry_unavailable: "Registry unavailable",
  not_registered: "Not registered",
  error: "Verification error",
};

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
    (!("description" in value) || value.description === undefined || typeof value.description === "string") &&
    "category" in value &&
    isCategory(value.category) &&
    "status" in value &&
    (value.status === "pending" || value.status === "registered" || value.status === "failed") &&
    "updating" in value &&
    typeof value.updating === "boolean" &&
    (!("versionError" in value) || value.versionError === undefined || typeof value.versionError === "string") &&
    (!("error" in value) || value.error === undefined || typeof value.error === "string") &&
    (!("tarId" in value) || value.tarId === undefined || typeof value.tarId === "string") &&
    (!("contractAddress" in value) || value.contractAddress === undefined || typeof value.contractAddress === "string") &&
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
    typeof value.createdAt === "string"
  );
}

function isAssetDetails(value: unknown): value is AssetDetails {
  return (
    isAsset(value) &&
    "verifications" in value &&
    Array.isArray(value.verifications) &&
    value.verifications.every(isVerificationResult)
  );
}

function errorMessage(payload: unknown, fallback: string) {
  if (typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string") {
    return payload.error;
  }
  return fallback;
}

function formatFileSize(bytes: number) {
  if (bytes < 1_000) return `${bytes} bytes`;
  if (bytes < 1_000_000) return `${(bytes / 1_000).toFixed(1)} KB`;
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(2)} MB`;
  return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Unknown date"
    : new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function pause(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

function isCategory(value: unknown): value is Asset["category"] {
  return typeof value === "string" && [
    "Legal document",
    "Financial record",
    "Policy document",
    "Software release",
    "Audit log",
    "Other digital asset",
  ].some((category) => category === value);
}

const STEP_ORDER: VerificationStep["key"][] = ["fetch", "recompute", "chain", "proof"];

export function AssetDetailsScreen({ assetId }: { assetId: string }) {
  const [asset, setAsset] = useState<AssetDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadCount, setReloadCount] = useState(0);
  const [proofState, setProofState] = useState<ProofState>({ kind: "idle" });
  const [versionFile, setVersionFile] = useState<File | null>(null);
  const [versionHash, setVersionHash] = useState("");
  const [hashing, setHashing] = useState(false);
  const [hashError, setHashError] = useState("");
  const [includeFileName, setIncludeFileName] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [versionPhase, setVersionPhase] = useState<VersionPhase>("ready");
  const [versionMessage, setVersionMessage] = useState("");
  const [versionError, setVersionError] = useState("");
  const hashRun = useRef(0);
  const [versionBaseline, setVersionBaseline] = useState<number | null>(null);
  const versionController = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    async function loadAsset() {
      try {
        const response = await fetch(`/api/assets/${encodeURIComponent(assetId)}`, { cache: "no-store" });
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) throw new Error(errorMessage(payload, `Could not load asset (HTTP ${response.status}).`));
        if (!isAssetDetails(payload)) throw new Error("The server returned an unexpected asset response.");
        if (active) {
          setAsset(payload);
          setLoadError("");
          if (payload.updating) {
            setVersionBaseline(payload.currentVersion);
            setVersionPhase("updating");
          }
          if (payload.versionError) {
            setVersionPhase("failed");
            setVersionError(payload.versionError);
          }
        }
      } catch (error) {
        if (active) setLoadError(error instanceof Error ? error.message : "Could not load asset details.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadAsset();
    return () => {
      active = false;
      versionController.current?.abort();
    };
  }, [assetId, reloadCount]);

  function retryLoad() {
    setAsset(null);
    setLoading(true);
    setLoadError("");
    setVersionBaseline(null);
    setVersionPhase("ready");
    setVersionError("");
    setVersionMessage("");
    setReloadCount((count) => count + 1);
  }

  function chooseVersionFile(file: File | undefined) {
    const run = ++hashRun.current;
    setVersionFile(file ?? null);
    setVersionHash("");
    setHashError("");
    setVersionMessage("");
    setVersionError("");
    if (!file) {
      setHashing(false);
      if (!asset?.updating) setVersionPhase("ready");
      return;
    }
    setVersionPhase("ready");
    setHashing(true);
    void sha256File(file)
      .then((hash) => {
        if (hashRun.current === run) setVersionHash(hash);
      })
      .catch((error: unknown) => {
        if (hashRun.current === run) {
          setHashError(error instanceof Error ? error.message : "The file could not be fingerprinted.");
        }
      })
      .finally(() => {
        if (hashRun.current === run) setHashing(false);
      });
  }

  function onVersionFileInput(event: ChangeEvent<HTMLInputElement>) {
    chooseVersionFile(event.currentTarget.files?.[0]);
    event.currentTarget.value = "";
  }

  function onVersionDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (!asset || asset.status !== "registered" || asset.updating || versionPhase === "submitting" || versionPhase === "updating") return;
    chooseVersionFile(event.dataTransfer.files[0]);
  }

  async function pollVersionUpdate(previousVersion: number) {
    versionController.current?.abort();
    const controller = new AbortController();
    versionController.current = controller;
    setVersionPhase("updating");
    setVersionMessage("");
    setVersionError("");

    for (let attempt = 0; attempt < 90; attempt++) {
      await pause(1_000);
      if (controller.signal.aborted) return;
      try {
        const response = await fetch(`/api/assets/${encodeURIComponent(assetId)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) throw new Error(errorMessage(payload, `Could not check version status (HTTP ${response.status}).`));
        if (!isAssetDetails(payload)) throw new Error("The server returned an unexpected version status.");
        setAsset(payload);
        const state = getVersionUpdateState(payload, previousVersion);
        if (state === "updated") {
          setVersionPhase("success");
          setVersionMessage(`Version ${payload.currentVersion} is registered.`);
          setVersionFile(null);
          setVersionHash("");
          setIncludeFileName(false);
          return;
        }
        if (state === "failed") {
          setVersionPhase("failed");
          setVersionError(payload.versionError ?? "The version update failed.");
          return;
        }
        if (state === "unresolved") {
          setVersionPhase("unresolved");
          setVersionError("The update stopped without a new version or a reported error. Check activity before trying again.");
          return;
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setVersionPhase("status-error");
        setVersionError(error instanceof Error ? error.message : "Could not check version status.");
        return;
      }
    }

    if (!controller.signal.aborted) {
      setVersionPhase("timed-out");
      setVersionMessage("The version is still being processed. Check its status again before submitting another update.");
    }
  }

  async function submitVersion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!asset || !versionFile || !versionHash || hashing || asset.status !== "registered" || asset.updating) return;

    const previousVersion = asset.currentVersion;
    setVersionBaseline(previousVersion);
    setVersionPhase("submitting");
    setVersionError("");
    setVersionMessage("");
    try {
      const response = await fetch(`/api/assets/${encodeURIComponent(asset.id)}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(includeFileName ? { fileName: versionFile.name } : {}),
          fileSize: versionFile.size,
          fileHash: versionHash,
        }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(errorMessage(payload, `Version request failed (HTTP ${response.status}).`));
      if (!isAsset(payload)) throw new Error("The server returned an unexpected version update response.");
      setAsset((current) => current ? { ...current, ...payload } : current);
      await pollVersionUpdate(previousVersion);
    } catch (error) {
      setVersionPhase("request-error");
      setVersionError(error instanceof Error ? error.message : "Could not submit the new version.");
    }
  }

  async function checkProof(version: number) {
    setProofState({ kind: "loading", version });
    try {
      const response = await fetch(`/api/proof/${encodeURIComponent(assetId)}?version=${version}`, { cache: "no-store" });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) throw new Error(errorMessage(payload, `Proof check failed (HTTP ${response.status}).`));
      if (!isVerificationResult(payload)) throw new Error("The server returned an unexpected proof response.");
      setProofState({ kind: "result", version, result: failClosedRecordProof(payload, version) });
    } catch (error) {
      setProofState({
        kind: "error",
        version,
        message: error instanceof Error ? error.message : "Could not check the Registry proof.",
      });
    }
  }

  if (loading) {
    return <div className="surface-card rounded-xl p-6"><LoadingState label="Loading asset details" /></div>;
  }

  if (loadError || !asset) {
    return (
      <div className="space-y-4">
        <Link href="/assets" className="focus-ring inline-flex items-center gap-2 rounded text-xs text-slate-400 hover:text-slate-200">
          <ArrowLeft className="size-3.5" /> Back to asset registry
        </Link>
        <ErrorBanner title={loadError.toLowerCase().includes("not found") ? "Asset not found" : "Unable to load asset"} message={loadError || "This asset is unavailable."} retry={retryLoad} />
      </div>
    );
  }

  const versions = [...asset.versions].sort((a, b) => b.version - a.version);
  const currentVersion = asset.versions.find((version) => version.version === asset.currentVersion);
  const canRegisterVersion = asset.status === "registered" && !asset.updating && !hashing && Boolean(versionFile && versionHash);
  const updateIsUnresolved = versionPhase === "timed-out" || versionPhase === "status-error" || versionPhase === "updating";
  const baselineVersion = versionBaseline;

  return (
    <>
      <div className="mb-5">
        <Link href="/assets" className="focus-ring inline-flex items-center gap-2 rounded text-xs text-slate-500 transition hover:text-slate-200">
          <ArrowLeft className="size-3.5" /> Asset registry
        </Link>
      </div>
      <PageHeader
        eyebrow={asset.category}
        title={asset.name}
        description={asset.description || "Integrity metadata and registration history for this digital asset."}
        actions={
          <>
            <Link href="/verify" className="focus-ring inline-flex h-9 items-center gap-2 rounded-md border border-white/[0.08] bg-white/[0.035] px-3 text-xs font-medium text-slate-200 transition hover:bg-white/[0.07]">
              <Fingerprint className="size-3.5" /> Verify file
            </Link>
            <span className="text-[10px] text-slate-600">Select this asset on Verify</span>
          </>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="surface-card rounded-lg p-3.5">
          <div className="text-[11px] text-slate-500">Registration</div>
          <div className="mt-2"><StatusBadge status={asset.status} spinning={asset.status === "pending"} /></div>
        </div>
        <div className="surface-card rounded-lg p-3.5">
          <div className="text-[11px] text-slate-500">Network</div>
          <div className="mt-1.5 flex items-center gap-2 text-sm text-slate-200"><Network className="size-3.5 text-slate-500" />{asset.network.name}</div>
          <div className="mt-1 font-mono text-[10px] text-slate-600">Chain ID {asset.network.chainId}</div>
        </div>
        <div className="surface-card rounded-lg p-3.5">
          <div className="text-[11px] text-slate-500">Current version</div>
          <div className="mt-1.5 font-mono text-lg text-slate-200">{asset.currentVersion || "—"}</div>
          {asset.updating ? <div className="mt-1 text-[10px] text-amber-200">Update in progress</div> : null}
        </div>
        <div className="surface-card rounded-lg p-3.5">
          <div className="text-[11px] text-slate-500">Created</div>
          <div className="mt-1.5 text-sm text-slate-200">{formatDate(asset.createdAt)}</div>
        </div>
      </div>

      {asset.status === "failed" && asset.error ? (
        <div className="mb-5"><ErrorBanner title="Initial registration failed" message={asset.error} /></div>
      ) : null}

      <div className="mb-5 grid gap-5 xl:grid-cols-2">
        <section className="surface-card overflow-hidden rounded-xl">
          <div className="flex items-center gap-3 border-b border-white/[0.055] px-5 py-4">
            <div className="grid size-8 place-items-center rounded-lg border border-blue-400/15 bg-blue-400/[0.07] text-blue-300">
              <Fingerprint className="size-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-200">File integrity</h2>
              <p className="mt-0.5 text-xs text-slate-600">Fingerprint of the file bytes</p>
            </div>
          </div>
          <div className="space-y-4 p-5">
            {currentVersion ? (
              <>
                <HashDisplay value={currentVersion.fileHash} label={`Current file hash · version ${currentVersion.version}`} size="sm" />
                <div className="grid gap-3 border-t border-white/[0.05] pt-4 sm:grid-cols-2">
                  <div>
                    <div className="text-[11px] text-slate-500">File name</div>
                    <div className="mt-1.5 break-all text-xs text-slate-300">{currentVersion.fileName ?? "Not included"}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">File size</div>
                    <div className="mt-1.5 text-xs text-slate-300">{formatFileSize(currentVersion.fileSize)}</div>
                  </div>
                  <div className="sm:col-span-2">
                    <div className="text-[11px] text-slate-500">Registered at</div>
                    <div className="mt-1.5 text-xs text-slate-300">{formatDate(currentVersion.registeredAt)}</div>
                  </div>
                </div>
              </>
            ) : (
              <EmptyState
                title={asset.status === "pending" ? "Registration is pending" : "No registered file version"}
                description="File integrity details appear after a Registry record has been created."
              />
            )}
          </div>
        </section>

        <section className="surface-card overflow-hidden rounded-xl">
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.055] px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg border border-emerald-400/15 bg-emerald-400/[0.07] text-emerald-300">
                <ShieldCheck className="size-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-200">Record integrity</h2>
                <p className="mt-0.5 text-xs text-slate-600">Registry checksum and independent chain proof</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void checkProof(asset.currentVersion)}
              disabled={asset.status !== "registered" || !asset.currentVersion || proofState.kind === "loading"}
              className="focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-white/[0.07] bg-white/[0.025] px-2.5 text-[11px] font-medium text-slate-300 transition hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {proofState.kind === "loading" && proofState.version === asset.currentVersion
                ? <LoaderCircle className="size-3.5 animate-spin" />
                : <ShieldCheck className="size-3.5" />}
              Check proof
            </button>
          </div>
          <div className="space-y-4 p-5">
            <div className="grid gap-3">
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-slate-500">TAR ID</div>
                <div className="flex items-start gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-md border border-white/[0.06] bg-black/20 px-2.5 py-2 font-mono text-xs leading-5 text-slate-300">{asset.tarId ?? "Not registered"}</code>
                  {asset.tarId ? <CopyButton value={asset.tarId} /> : null}
                </div>
              </div>
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-slate-500">Contract address</div>
                <div className="flex items-start gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-md border border-white/[0.06] bg-black/20 px-2.5 py-2 font-mono text-xs leading-5 text-slate-300">{asset.contractAddress ?? "Not available"}</code>
                  {asset.contractAddress ? <CopyButton value={asset.contractAddress} /> : null}
                </div>
              </div>
              <HashDisplay value={currentVersion?.checksum} label="Current Registry checksum" size="sm" />
            </div>

            {proofState.kind === "error" ? (
              <ErrorBanner title="Record proof unavailable" message={proofState.message} />
            ) : null}
            {proofState.kind === "result" ? (
              <RecordProofResult proofState={proofState} />
            ) : null}
          </div>
        </section>
      </div>

      <section className="surface-card mb-5 overflow-hidden rounded-xl">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.055] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="grid size-8 place-items-center rounded-lg border border-white/[0.07] bg-white/[0.025] text-slate-400">
              <History className="size-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-200">Version history</h2>
              <p className="mt-0.5 text-xs text-slate-600">{versions.length} registered {versions.length === 1 ? "version" : "versions"}</p>
            </div>
          </div>
          {asset.updating ? <StatusBadge status="pending" spinning /> : null}
        </div>
        {versions.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] text-left">
              <thead>
                <tr className="border-b border-white/[0.045] text-[10px] font-medium uppercase tracking-[0.12em] text-slate-600">
                  <th className="px-5 py-3">Version</th>
                  <th className="px-4 py-3">Registered</th>
                  <th className="px-4 py-3">File</th>
                  <th className="px-4 py-3">File hash</th>
                  <th className="px-4 py-3">Registry checksum</th>
                  <th className="px-4 py-3">Proof</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {versions.map((version) => (
                  <tr key={version.version} className="align-top transition hover:bg-white/[0.015]">
                    <td className="px-5 py-3.5">
                      <span className="font-mono text-xs text-slate-200">v{version.version}</span>
                      {version.version === asset.currentVersion ? <span className="ml-2 rounded border border-emerald-400/15 bg-emerald-400/[0.06] px-1.5 py-0.5 text-[9px] text-emerald-300">CURRENT</span> : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-500">{formatDate(version.registeredAt)}</td>
                    <td className="px-4 py-3.5">
                      <div className="max-w-[150px] truncate text-xs text-slate-300" title={version.fileName ?? undefined}>{version.fileName ?? "Filename not recorded"}</div>
                      <div className="mt-1 text-[10px] text-slate-600">{formatFileSize(version.fileSize)}</div>
                    </td>
                    <td className="px-4 py-3.5"><HashDisplay value={version.fileHash} size="sm" /></td>
                    <td className="px-4 py-3.5"><HashDisplay value={version.checksum} size="sm" /></td>
                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => void checkProof(version.version)}
                        disabled={asset.status !== "registered" || proofState.kind === "loading"}
                        className="focus-ring inline-flex h-7 items-center gap-1 rounded border border-white/[0.07] px-2 text-[10px] text-slate-400 hover:bg-white/[0.04] hover:text-slate-200 disabled:opacity-40"
                      >
                        {proofState.kind === "loading" && proofState.version === version.version
                          ? <LoaderCircle className="size-3 animate-spin" />
                          : <ShieldCheck className="size-3" />}
                        Check
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-5">
            <EmptyState title="No versions yet" description="A version is added after the initial Registry registration completes." />
          </div>
        )}
      </section>

      <section className="surface-card mb-5 overflow-hidden rounded-xl">
        <div className="flex items-center gap-3 border-b border-white/[0.055] px-5 py-4">
          <div className="grid size-8 place-items-center rounded-lg border border-blue-400/15 bg-blue-400/[0.07] text-blue-300">
            <Upload className="size-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-200">Register a new version</h2>
            <p className="mt-0.5 text-xs text-slate-600">The file is fingerprinted locally; only its hash and metadata are sent.</p>
          </div>
        </div>
        <form onSubmit={submitVersion} className="grid gap-5 p-5 xl:grid-cols-[minmax(0,1fr)_minmax(280px,.8fr)]">
          <div>
            <label
              htmlFor="next-version-file"
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onVersionDrop}
              className={`focus-within:ring-2 focus-within:ring-blue-400/70 flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-5 text-center transition ${
                dragging ? "border-blue-300/60 bg-blue-400/[0.08]" : "border-white/[0.1] bg-black/10 hover:border-blue-300/30"
              } ${asset.status !== "registered" || asset.updating ? "cursor-not-allowed opacity-50" : ""}`}
            >
              <input
                id="next-version-file"
                type="file"
                className="sr-only"
                onChange={onVersionFileInput}
                disabled={asset.status !== "registered" || asset.updating || versionPhase === "submitting" || versionPhase === "updating"}
                aria-describedby={versionFile ? undefined : "next-version-file-help"}
              />
              {versionFile ? (
                <>
                  <FileText className="mb-2 size-5 text-blue-300" />
                  <div className="max-w-full truncate text-xs font-medium text-slate-200">{versionFile.name}</div>
                  <div className="mt-1 text-[10px] text-slate-500">{formatFileSize(versionFile.size)}</div>
                  {hashing ? (
                    <div className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-400"><LoaderCircle className="size-3 animate-spin" /> Hashing locally</div>
                  ) : hashError ? (
                    <div role="alert" className="mt-2 text-[10px] text-rose-300">{hashError}</div>
                  ) : (
                    <div className="mt-2 inline-flex items-center gap-1.5 text-[10px] text-emerald-300"><CheckCircle2 className="size-3" /> Fingerprint ready</div>
                  )}
                </>
              ) : (
                <>
                  <ArrowUpFromLine className="mb-2 size-5 text-slate-500" />
                  <div className="text-xs font-medium text-slate-300">Drop a replacement file or browse</div>
                  <p id="next-version-file-help" className="mt-1 text-[10px] text-slate-600">A new immutable Registry version will be created.</p>
                </>
              )}
            </label>
            {versionFile && versionHash ? <div className="mt-3"><HashDisplay value={versionHash} label="New file SHA-256" size="sm" /></div> : null}
            {versionFile ? (
              <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-400">
                <input
                  type="checkbox"
                  checked={includeFileName}
                  onChange={(event) => setIncludeFileName(event.target.checked)}
                  disabled={asset.updating || versionPhase === "submitting" || versionPhase === "updating"}
                  className="size-3.5 accent-emerald-400"
                />
                Include this filename in the version record
              </label>
            ) : null}
          </div>

          <div className="flex flex-col justify-between gap-4">
            <div className="space-y-3">
              {asset.updating ? (
                <div className="flex items-start gap-2.5 rounded-lg border border-amber-300/15 bg-amber-300/[0.05] p-3 text-xs leading-5 text-amber-100/80" role="status">
                  <LoaderCircle className="mt-0.5 size-3.5 shrink-0 animate-spin text-amber-200" />
                  <span>A version update is in progress. Wait for confirmation before submitting another.</span>
                </div>
              ) : null}
              {asset.versionError || versionPhase === "failed" || versionPhase === "unresolved" || versionPhase === "request-error" || versionPhase === "status-error" ? (
                <ErrorBanner
                  title={versionPhase === "request-error" ? "Could not submit version" : versionPhase === "status-error" ? "Could not check version status" : "Version update did not complete"}
                  message={versionError || asset.versionError || "The update could not be confirmed."}
                />
              ) : null}
              {versionPhase === "success" ? (
                <div role="status" className="flex items-start gap-2.5 rounded-lg border border-emerald-400/15 bg-emerald-400/[0.05] p-3 text-xs leading-5 text-emerald-100/80">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-300" />
                  <span>{versionMessage}</span>
                </div>
              ) : null}
              {versionPhase === "timed-out" ? (
                <div role="status" className="flex items-start gap-2.5 rounded-lg border border-amber-300/15 bg-amber-300/[0.05] p-3 text-xs leading-5 text-amber-100/80">
                  <Clock3 className="mt-0.5 size-3.5 shrink-0 text-amber-200" />
                  <span>{versionMessage}</span>
                </div>
              ) : null}
              {versionPhase === "submitting" || versionPhase === "updating" ? (
                <div className="flex items-center gap-2 text-xs text-slate-400" role="status">
                  <LoaderCircle className="size-3.5 animate-spin text-blue-300" />
                  {versionPhase === "submitting" ? "Submitting version update…" : "Waiting for Registry confirmation…"}
                </div>
              ) : null}
              {!asset.updating && asset.status !== "registered" ? (
                <p className="text-xs leading-5 text-slate-500">A new version can be registered after the initial asset registration succeeds.</p>
              ) : null}
              <p className="text-[10px] leading-5 text-slate-600">The file itself is never uploaded. Version writes are queued serially through the backend.</p>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {updateIsUnresolved && baselineVersion !== null ? (
                <button
                  type="button"
                  onClick={() => void pollVersionUpdate(baselineVersion)}
                  className="focus-ring inline-flex h-9 items-center gap-2 rounded-md border border-amber-300/20 bg-amber-300/[0.06] px-3 text-xs font-medium text-amber-100 hover:bg-amber-300/[0.1]"
                >
                  <RefreshCw className="size-3.5" /> Check update status
                </button>
              ) : null}
              <button
                type="submit"
                disabled={!canRegisterVersion || versionPhase === "submitting" || versionPhase === "updating"}
                className="focus-ring inline-flex h-9 items-center gap-2 rounded-md bg-emerald-400 px-3.5 text-xs font-semibold text-[#082016] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:bg-emerald-400/20 disabled:text-emerald-100/40"
              >
                {versionPhase === "submitting" ? <LoaderCircle className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
                Register new version
              </button>
            </div>
          </div>
        </form>
      </section>

      <section className="surface-card overflow-hidden rounded-xl">
        <div className="flex items-center gap-3 border-b border-white/[0.055] px-5 py-4">
          <div className="grid size-8 place-items-center rounded-lg border border-white/[0.07] bg-white/[0.025] text-slate-400">
            <History className="size-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-200">Verification history</h2>
            <p className="mt-0.5 text-xs text-slate-600">Recent file checks for this asset</p>
          </div>
        </div>
        {asset.verifications.length ? (
          <ol className="divide-y divide-white/[0.045]">
            {asset.verifications.map((verification, index) => {
              const receipt = buildProofReceipt(verification, asset);
              return (
                <li key={`${verification.at}-${verification.outcome}-${index}`} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={verification.outcome} />
                      <time className="text-[10px] text-slate-600" dateTime={verification.at}>{formatDate(verification.at)}</time>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-slate-400">{verification.message || OUTCOME_SUMMARY[verification.outcome]}</p>
                    {verification.fileHash ? <div className="mt-3"><HashDisplay value={verification.fileHash} label="Checked file fingerprint" size="sm" /></div> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ProofReceiptActions receipt={receipt} />
                    <Link href="/verify" className="focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 self-start rounded-md border border-white/[0.07] px-2.5 text-[11px] text-slate-400 hover:bg-white/[0.04] hover:text-slate-200">
                      <Fingerprint className="size-3.5" /> Verify again
                    </Link>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="p-5">
            <EmptyState title="No verification history" description="File verification attempts will appear here." />
          </div>
        )}
      </section>
    </>
  );
}

function RecordProofResult({ proofState }: { proofState: Extract<ProofState, { kind: "result" }> }) {
  const { result, version } = proofState;
  const relevantSteps = result.steps.filter((step) => STEP_ORDER.includes(step.key));
  const successful = result.outcome === "verified";
  return (
    <div className={`rounded-lg border p-3.5 ${successful ? "border-emerald-400/15 bg-emerald-400/[0.045]" : "border-white/[0.06] bg-black/15"}`} aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {successful ? <CheckCircle2 className="size-4 text-emerald-300" /> : result.outcome === "proof_failed" ? <ShieldAlert className="size-4 text-rose-300" /> : <AlertCircle className="size-4 text-amber-200" />}
          <span className={`text-xs font-semibold ${successful ? "text-emerald-200" : "text-slate-200"}`}>
            {successful ? `Record proof passed · v${version}` : `${OUTCOME_SUMMARY[result.outcome]} · v${version}`}
          </span>
        </div>
        {!successful ? <StatusBadge status={result.outcome} /> : null}
      </div>
      <p className="mt-2 text-[11px] leading-5 text-slate-500">
        {successful
          ? "The Registry record checksum matches the on-chain checksum. No file was compared."
          : result.message || "No successful record proof was produced."}
      </p>
      {relevantSteps.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {STEP_ORDER.map((key) => {
            const step = relevantSteps.find((item) => item.key === key);
            if (!step) return null;
            const icon = step.status === "ok" ? <CheckCircle2 className="size-3" /> : step.status === "fail" ? <XCircle className="size-3" /> : <Clock3 className="size-3" />;
            return (
              <span key={key} className={`inline-flex items-center gap-1 rounded border px-1.5 py-1 text-[9px] ${
                step.status === "ok"
                  ? "border-emerald-400/15 bg-emerald-400/[0.04] text-emerald-200/80"
                  : step.status === "fail"
                    ? "border-rose-400/15 bg-rose-400/[0.04] text-rose-200/80"
                    : "border-white/[0.06] bg-white/[0.02] text-slate-500"
              }`}>
                {icon}{step.key}
              </span>
            );
          })}
        </div>
      ) : null}
      <div className="mt-4 grid gap-3 border-t border-white/[0.05] pt-3">
        <HashDisplay value={result.record?.checksum} label="Registry checksum" size="sm" />
        <HashDisplay value={result.recomputedChecksum} label="Recomputed checksum" size="sm" />
        <HashDisplay value={result.onChainChecksum} label="On-chain checksum" size="sm" />
      </div>
    </div>
  );
}
