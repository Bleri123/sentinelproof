"use client";

import Link from "next/link";
import {
  AlertCircle,
  ArrowUpFromLine,
  CheckCircle2,
  CircleAlert,
  Clock3,
  Fingerprint,
  LoaderCircle,
  Network,
  RefreshCw,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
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
import type { Asset, Category, Outcome, VerificationResult, VerificationStep } from "@/lib/types";
import { sha256File } from "@/lib/browser-hash";
import { buildProofReceipt } from "@/lib/proof-receipt";
import { completeVerificationSteps, failClosedVerification, isVerificationResult, outcomeTone } from "@/lib/verification-ui";
import { CopyButton } from "@/app/components/ui/copy-button";
import { HashDiff } from "@/app/components/ui/hash-diff";
import { HashDisplay } from "@/app/components/ui/hash-display";
import { ProofReceiptActions } from "@/app/components/proof-receipt-actions";
import { StatusBadge } from "@/app/components/ui/status-badge";
import { ErrorBanner } from "@/app/components/ui/states";

type AssetOption = Pick<Asset, "id" | "name" | "category" | "status" | "currentVersion" | "contractAddress" | "network">;
type RequestState = "ready" | "submitting" | "result" | "error";

const CATEGORIES: Category[] = [
  "Legal document",
  "Financial record",
  "Policy document",
  "Software release",
  "Audit log",
  "Other digital asset",
];
const REGISTRATION_STATUSES = ["pending", "registered", "failed"] as const;

const OUTCOME_TONE_CLASSES = {
  success: {
    panel: "border-emerald-400/20 bg-emerald-400/[0.07]",
    icon: "border-emerald-400/15 bg-emerald-400/[0.08] text-emerald-300",
  },
  warning: {
    panel: "border-amber-300/20 bg-amber-300/[0.07]",
    icon: "border-amber-300/15 bg-amber-300/[0.08] text-amber-200",
  },
  neutral: {
    panel: "border-slate-400/20 bg-slate-400/[0.06]",
    icon: "border-slate-400/15 bg-slate-400/[0.07] text-slate-300",
  },
  danger: {
    panel: "border-rose-400/20 bg-rose-400/[0.07]",
    icon: "border-rose-400/15 bg-rose-400/[0.08] text-rose-300",
  },
};

const OUTCOME_COPY: Record<Outcome, { title: string; detail: string; classes: string; icon: typeof CheckCircle2 }> = {
  verified: {
    title: "File verified",
    detail: "The Registry record passed its on-chain proof, and this file matches the registered fingerprint.",
    classes: OUTCOME_TONE_CLASSES.success.panel,
    icon: CheckCircle2,
  },
  mismatch: {
    title: "Integrity mismatch",
    detail: "The Registry record proof passed, but this file does not match the current registered fingerprint.",
    classes: OUTCOME_TONE_CLASSES.danger.panel,
    icon: ShieldAlert,
  },
  proof_failed: {
    title: "Registry proof failed",
    detail: "The record checksum does not match its on-chain value. File comparison was not trusted.",
    classes: OUTCOME_TONE_CLASSES.danger.panel,
    icon: XCircle,
  },
  pending: {
    title: "Registration pending",
    detail: "The asset is not anchored yet. No verification result can be given until registration completes.",
    classes: OUTCOME_TONE_CLASSES.warning.panel,
    icon: Clock3,
  },
  registry_unavailable: {
    title: "Could not verify",
    detail: "The Registry or blockchain could not be reached. No verified result was produced.",
    classes: OUTCOME_TONE_CLASSES.warning.panel,
    icon: Network,
  },
  not_registered: {
    title: "No registration found",
    detail: "No registered asset matched this file fingerprint and selection.",
    classes: OUTCOME_TONE_CLASSES.neutral.panel,
    icon: SearchCheck,
  },
  error: {
    title: "Verification error",
    detail: "An unexpected error occurred. No verified result was produced.",
    classes: OUTCOME_TONE_CLASSES.danger.panel,
    icon: CircleAlert,
  },
};

function isCategory(value: unknown): value is Category {
  return typeof value === "string" && CATEGORIES.some((category) => category === value);
}

function isNetwork(value: unknown): value is Asset["network"] {
  return (
    typeof value === "object" &&
    value !== null &&
    "chainId" in value &&
    typeof value.chainId === "number" &&
    "name" in value &&
    typeof value.name === "string"
  );
}

function parseAssetOptions(value: unknown): AssetOption[] | null {
  if (!Array.isArray(value)) return null;
  const parsed: AssetOption[] = [];
  for (const item of value) {
    if (
      typeof item !== "object" ||
      item === null ||
      !("id" in item) ||
      typeof item.id !== "string" ||
      !("name" in item) ||
      typeof item.name !== "string" ||
      !("category" in item) ||
      !isCategory(item.category) ||
      !("status" in item) ||
      typeof item.status !== "string" ||
      !REGISTRATION_STATUSES.some((status) => status === item.status) ||
      !("currentVersion" in item) ||
      typeof item.currentVersion !== "number" ||
      !("network" in item) ||
      !isNetwork(item.network) ||
      ("contractAddress" in item && item.contractAddress !== undefined && typeof item.contractAddress !== "string")
    ) {
      return null;
    }
    parsed.push({
      id: item.id,
      name: item.name,
      category: item.category,
      status: item.status,
      currentVersion: item.currentVersion,
      contractAddress: "contractAddress" in item && typeof item.contractAddress === "string" ? item.contractAddress : undefined,
      network: item.network,
    });
  }
  return parsed;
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

function stepPresentation(status: VerificationStep["status"]) {
  if (status === "ok") {
    return {
      icon: CheckCircle2,
      classes: "border-emerald-400/15 bg-emerald-400/[0.07] text-emerald-300",
      label: "Passed",
    };
  }
  if (status === "fail") {
    return {
      icon: XCircle,
      classes: "border-rose-400/15 bg-rose-400/[0.07] text-rose-300",
      label: "Failed",
    };
  }
  return {
    icon: CircleAlert,
    classes: "border-white/[0.07] bg-white/[0.025] text-slate-500",
    label: "Not reached",
  };
}

export function VerifyForm() {
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [assetsError, setAssetsError] = useState("");
  const [assetLoadAttempt, setAssetLoadAttempt] = useState(0);
  const [selectedAssetId, setSelectedAssetId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileHash, setFileHash] = useState("");
  const [hashing, setHashing] = useState(false);
  const [hashError, setHashError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [requestState, setRequestState] = useState<RequestState>("ready");
  const [requestError, setRequestError] = useState("");
  const [result, setResult] = useState<VerificationResult | null>(null);
  const hashRun = useRef(0);

  useEffect(() => {
    let active = true;
    async function loadAssets() {
      try {
        const response = await fetch("/api/assets", { cache: "no-store" });
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) throw new Error(errorMessage(payload, `Could not load assets (HTTP ${response.status}).`));
        const parsed = parseAssetOptions(payload);
        if (!parsed) throw new Error("The server returned an unexpected asset list.");
        if (active) {
          setAssets(parsed);
          setAssetsError("");
        }
      } catch (error) {
        if (active) setAssetsError(error instanceof Error ? error.message : "Could not load registered assets.");
      } finally {
        if (active) setAssetsLoading(false);
      }
    }
    void loadAssets();
    return () => {
      active = false;
    };
  }, [assetLoadAttempt]);

  const busy = requestState === "submitting";
  const canVerify = Boolean(file && fileHash && !hashing && !busy);
  const selectedAsset = assets.find((item) => item.id === selectedAssetId);
  const receiptAsset = result
    ? result.assetId
      ? assets.find((item) => item.id === result.assetId)
      : selectedAsset
    : undefined;
  const proofReceipt = result ? buildProofReceipt(result, receiptAsset) : null;
  const steps = result ? completeVerificationSteps(result.steps) : [];
  const proofPassed = steps.find((step) => step.key === "proof")?.status === "ok";
  const showFileComparison = Boolean(
    result &&
      proofPassed &&
      result.fileHash &&
      result.record?.fileHash &&
      (result.outcome === "verified" || result.outcome === "mismatch"),
  );
  const outcome = result ? OUTCOME_COPY[result.outcome] : null;
  const tone = result ? OUTCOME_TONE_CLASSES[outcomeTone(result.outcome)] : null;

  function selectFile(selected: File | undefined) {
    const run = ++hashRun.current;
    setFile(selected ?? null);
    setFileHash("");
    setHashError("");
    setResult(null);
    setRequestError("");
    setRequestState("ready");
    if (!selected) {
      setHashing(false);
      return;
    }

    setHashing(true);
    void sha256File(selected)
      .then((hash) => {
        if (hashRun.current === run) setFileHash(hash);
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

  function onFileInput(event: ChangeEvent<HTMLInputElement>) {
    selectFile(event.currentTarget.files?.[0]);
    event.currentTarget.value = "";
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    selectFile(event.dataTransfer.files[0]);
  }

  async function runVerification() {
    if (!file || !fileHash || hashing || busy) return;

    setRequestState("submitting");
    setRequestError("");
    setResult(null);
    try {
      const response = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(selectedAssetId ? { assetId: selectedAssetId } : {}),
          fileHash,
        }),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(errorMessage(payload, `Verification request failed (HTTP ${response.status}).`));
      }
      if (!isVerificationResult(payload)) {
        throw new Error("The server returned an unexpected verification response.");
      }
      setResult(failClosedVerification(payload));
      setRequestState("result");
    } catch (error) {
      setRequestState("error");
      setRequestError(error instanceof Error ? error.message : "The verification request could not be completed.");
    }
  }

  function retryAssetLoad() {
    setAssetsLoading(true);
    setAssetsError("");
    setAssetLoadAttempt((attempt) => attempt + 1);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runVerification();
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(380px,.95fr)]">
      <div className="space-y-5">
        <form onSubmit={submit} className="surface-card overflow-hidden rounded-xl">
          <div className="flex items-center gap-3 border-b border-white/[0.055] px-5 py-4">
            <div className="grid size-8 place-items-center rounded-lg border border-blue-400/15 bg-blue-400/[0.07] text-blue-300">
              <Fingerprint className="size-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-200">File to verify</h2>
              <p className="mt-0.5 text-xs text-slate-600">Fingerprint is computed in your browser</p>
            </div>
          </div>

          <div className="space-y-5 p-5">
            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <label htmlFor="verify-file" className="text-xs font-medium text-slate-300">Choose a file</label>
                <span className="text-[11px] text-slate-600">Contents never leave this device</span>
              </div>
              <label
                htmlFor="verify-file"
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                className={`focus-within:ring-2 focus-within:ring-blue-400/70 relative flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-5 py-5 text-center transition ${
                  dragging
                    ? "border-blue-300/60 bg-blue-400/[0.08]"
                    : "border-white/[0.12] bg-black/10 hover:border-blue-300/30 hover:bg-white/[0.02]"
                }`}
              >
                <input
                  id="verify-file"
                  type="file"
                  className="sr-only"
                  onChange={onFileInput}
                  disabled={busy}
                  aria-describedby="verify-file-help"
                />
                <div className="mb-2.5 grid size-9 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.035] text-slate-400">
                  <ArrowUpFromLine className="size-4" />
                </div>
                <div className="text-sm font-medium text-slate-200">
                  Drop the file to check <span className="font-normal text-slate-500">or browse</span>
                </div>
                <p id="verify-file-help" className="mt-1 text-xs text-slate-600">A local SHA-256 fingerprint is the only file data sent.</p>
              </label>

              {file ? (
                <div className="mt-3 rounded-lg border border-white/[0.06] bg-white/[0.018] p-3.5">
                  <div className="flex items-start gap-3">
                    <div className="grid size-9 shrink-0 place-items-center rounded-md border border-white/[0.06] bg-white/[0.035] text-slate-400">
                      <Fingerprint className="size-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-200">{file.name}</div>
                      <div className="mt-1 text-xs text-slate-500">{formatFileSize(file.size)}</div>
                      <div className="mt-3 border-t border-white/[0.05] pt-3">
                        {hashing ? (
                          <div className="flex items-center gap-2 text-xs text-slate-400" role="status">
                            <LoaderCircle className="size-3.5 animate-spin text-blue-300" />
                            Computing SHA-256 locally…
                          </div>
                        ) : hashError ? (
                          <div role="alert" className="flex items-start gap-2 text-xs text-rose-300">
                            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                            <span>{hashError}</span>
                          </div>
                        ) : (
                          <HashDisplay value={fileHash} label="Current file fingerprint" size="sm" />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <label htmlFor="verify-asset" className="text-xs font-medium text-slate-300">Registered asset <span className="font-normal text-slate-600">· optional</span></label>
                <button
                  type="button"
                  onClick={retryAssetLoad}
                  disabled={assetsLoading}
                  className="focus-ring inline-flex h-7 items-center gap-1.5 rounded px-2 text-[11px] text-slate-500 hover:bg-white/[0.04] hover:text-slate-200 disabled:opacity-50"
                >
                  <RefreshCw className={`size-3 ${assetsLoading ? "animate-spin" : ""}`} />
                  Refresh
                </button>
              </div>
              <select
                id="verify-asset"
                value={selectedAssetId}
                onChange={(event) => {
                  setSelectedAssetId(event.target.value);
                  setResult(null);
                  setRequestError("");
                  setRequestState("ready");
                }}
                disabled={busy}
                className="focus-ring h-10 w-full appearance-none rounded-md border border-white/[0.08] bg-[#090d12] px-3 text-sm text-slate-200 transition hover:border-white/[0.12] focus:border-blue-400/40 disabled:cursor-not-allowed disabled:opacity-55"
              >
                <option value="">Look up by fingerprint (no asset selected)</option>
                {assets.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.category} · v{item.currentVersion} · {item.status}
                  </option>
                ))}
              </select>
              {assetsLoading ? (
                <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-600">
                  <LoaderCircle className="size-3 animate-spin" /> Loading workspace assets
                </div>
              ) : assetsError ? (
                <div className="mt-2 flex items-start justify-between gap-3 text-[11px] leading-5 text-amber-200/80" role="status">
                  <span>{assetsError} You can still look up by fingerprint.</span>
                  <button type="button" onClick={retryAssetLoad} className="focus-ring shrink-0 rounded text-amber-200 hover:text-amber-100">Retry</button>
                </div>
              ) : assets.length === 0 ? (
                <p className="mt-2 text-[11px] text-slate-600">
                  No assets in this workspace yet. Leave this blank to check by fingerprint.
                </p>
              ) : (
                <p className="mt-2 text-[11px] text-slate-600">
                  Leave unselected to search registered assets by the file fingerprint.
                </p>
              )}
              {selectedAsset ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/[0.05] bg-white/[0.018] px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-slate-300">{selectedAsset.name}</div>
                    <div className="mt-1 text-[10px] text-slate-600">{selectedAsset.category}</div>
                  </div>
                  <StatusBadge status={selectedAsset.status} />
                </div>
              ) : null}
            </div>

            {requestState === "error" ? (
              <ErrorBanner title="Unable to submit verification" message={requestError} retry={() => void runVerification()} />
            ) : null}

            <div className="flex flex-col gap-3 border-t border-white/[0.055] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2 text-[11px] leading-5 text-slate-600">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-emerald-300/60" />
                Record proof is checked before file fingerprints are compared.
              </div>
              <button
                type="submit"
                disabled={!canVerify}
                className="focus-ring inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-emerald-400 px-4 text-sm font-semibold text-[#082016] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:bg-emerald-400/20 disabled:text-emerald-100/40"
              >
                {busy ? (
                  <><LoaderCircle className="size-4 animate-spin" /> Checking proof…</>
                ) : (
                  <><SearchCheck className="size-4" /> Verify file</>
                )}
              </button>
            </div>
          </div>
        </form>

        <div className="flex items-start gap-2.5 px-1 text-[11px] leading-5 text-slate-600">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-slate-500" />
          <p>A matching fingerprint means the file matches the registered version. It does not prove who created it or whether it was safe.</p>
        </div>
      </div>

      <div className="space-y-5">
        {requestState === "result" && result && outcome ? (
          <>
            <section
              className={`surface-card overflow-hidden rounded-xl border ${tone?.panel ?? outcome.classes}`}
              role={result.outcome === "verified" ? "status" : "alert"}
              aria-live={result.outcome === "verified" ? "polite" : "assertive"}
            >
              <div className="flex items-start gap-3 p-5">
                <div className={`grid size-10 shrink-0 place-items-center rounded-lg border ${tone?.icon ?? OUTCOME_TONE_CLASSES.danger.icon}`}>
                  <outcome.icon className="size-[18px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-slate-100">{outcome.title}</h2>
                    <StatusBadge status={result.outcome} />
                  </div>
                  <p className="mt-2 text-sm leading-6 text-slate-400">{outcome.detail}</p>
                  {result.outcome === "mismatch" && result.matchedOlderVersion ? (
                    <p className="mt-2 text-xs font-medium text-amber-200">
                      This file matches an earlier registered version: v{result.matchedOlderVersion}.
                    </p>
                  ) : null}
                  {result.message ? <p className="mt-2 border-t border-white/[0.06] pt-2 text-xs leading-5 text-slate-500">{result.message}</p> : null}
                </div>
              </div>
              {result.outcome === "verified" ? (
                <div className="flex items-start gap-2 border-t border-emerald-400/[0.09] bg-emerald-400/[0.025] px-5 py-3 text-[11px] leading-5 text-slate-500">
                  <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-emerald-300/70" />
                  This confirms integrity since registration; it does not establish authenticity, safety, or authorization.
                </div>
              ) : null}
            </section>

            {proofReceipt ? <ProofReceiptActions receipt={proofReceipt} /> : null}

            <section className="surface-card overflow-hidden rounded-xl">
              <div className="flex items-center justify-between border-b border-white/[0.055] px-5 py-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-200">Verification steps</h2>
                  <p className="mt-0.5 text-xs text-slate-600">Record proof runs before file comparison</p>
                </div>
                <span className="rounded border border-white/[0.06] bg-white/[0.025] px-2 py-1 font-mono text-[10px] text-slate-500">SHA-256</span>
              </div>
              <ol className="divide-y divide-white/[0.045]">
                {steps.map((step, index) => {
                  const presentation = stepPresentation(step.status);
                  const Icon = presentation.icon;
                  return (
                    <li key={step.key} className="flex items-start gap-3 px-5 py-3">
                      <div className="relative flex flex-col items-center">
                        <div className={`grid size-7 shrink-0 place-items-center rounded-md border ${presentation.classes}`}>
                          <Icon className="size-3.5" />
                        </div>
                      </div>
                      <div className="min-w-0 flex-1 pt-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <span className="text-xs font-medium text-slate-300">{step.label}</span>
                          <span className={`text-[10px] ${step.status === "ok" ? "text-emerald-300/80" : step.status === "fail" ? "text-rose-300/80" : "text-slate-600"}`}>
                            {presentation.label}
                          </span>
                        </div>
                        {step.detail ? <p className="mt-1 break-all font-mono text-[10px] leading-4 text-slate-600">{step.detail}</p> : null}
                      </div>
                      <span className="sr-only">Step {index + 1} of 6</span>
                    </li>
                  );
                })}
              </ol>
            </section>

            {showFileComparison && result?.record?.fileHash && result.fileHash ? (
              <section className="surface-card rounded-xl p-5">
                <div className="mb-4 flex items-center gap-2">
                  <Fingerprint className="size-4 text-slate-500" />
                  <h2 className="text-sm font-semibold text-slate-200">File fingerprint comparison</h2>
                </div>
                <div className="mb-4 grid gap-3 sm:grid-cols-2">
                  <HashDisplay value={result.fileHash} label="File checked" size="sm" />
                  <HashDisplay value={result.record.fileHash} label="Registered file hash" size="sm" />
                </div>
                <HashDiff left={result.fileHash} right={result.record.fileHash} />
              </section>
            ) : null}

            <section className="surface-card overflow-hidden rounded-xl">
              <div className="flex items-center gap-2 border-b border-white/[0.055] px-5 py-4">
                <Network className="size-4 text-slate-500" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-200">Registry proof</h2>
                  <p className="mt-0.5 text-xs text-slate-600">Independent record and on-chain checksum values</p>
                </div>
              </div>
              <div className="space-y-4 p-5">
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                  <div className="min-w-0">
                    <div className="mb-1.5 text-xs font-medium text-slate-500">TAR ID</div>
                    <div className="break-all rounded-md border border-white/[0.06] bg-black/20 px-2.5 py-2 font-mono text-xs leading-5 text-slate-300">
                      {result.record?.tarId ?? "Not available"}
                    </div>
                  </div>
                  {result.record?.tarId ? <CopyButton value={result.record.tarId} /> : null}
                  <div className="sm:col-span-2">
                    <div className="mb-1.5 text-xs font-medium text-slate-500">Registry version</div>
                    <div className="font-mono text-sm text-slate-300">{result.record?.version ?? "Not reached"}</div>
                  </div>
                </div>
                <div className="grid gap-4 border-t border-white/[0.05] pt-4">
                  <HashDisplay value={result.record?.checksum} label="Record checksum" size="sm" />
                  <HashDisplay value={result.recomputedChecksum} label="Recomputed checksum" size="sm" />
                  <HashDisplay value={result.onChainChecksum} label="On-chain checksum" size="sm" />
                </div>
              </div>
            </section>
          </>
        ) : requestState === "error" ? (
          <section className="surface-card rounded-xl p-5">
            <ErrorBanner title="No verification result" message={`${requestError} A request error is never a successful verification.`} />
            <div className="mt-4 text-xs text-slate-600">
              Check the service status above, then submit again. The selected file remains local.
            </div>
          </section>
        ) : requestState === "submitting" ? (
          <section className="surface-card flex min-h-64 flex-col items-center justify-center rounded-xl p-6 text-center" role="status">
            <div className="mb-4 grid size-11 place-items-center rounded-full border border-blue-400/15 bg-blue-400/[0.07] text-blue-300">
              <LoaderCircle className="size-5 animate-spin" />
            </div>
            <h2 className="text-sm font-semibold text-slate-200">Checking integrity proof</h2>
            <p className="mt-2 max-w-sm text-xs leading-5 text-slate-500">
              Retrieving the Registry record, recomputing its checksum, and checking the anchored value before comparing fingerprints.
            </p>
          </section>
        ) : (
          <section className="surface-card flex min-h-64 flex-col items-center justify-center rounded-xl p-6 text-center">
            <div className="mb-4 grid size-11 place-items-center rounded-full border border-white/[0.07] bg-white/[0.025] text-slate-500">
              <SearchCheck className="size-5" />
            </div>
            <h2 className="text-sm font-semibold text-slate-200">Verification result</h2>
            <p className="mt-2 max-w-sm text-xs leading-5 text-slate-500">
              Select a file and run the independent Registry proof to see each check and its result.
            </p>
            <Link href="/register" className="focus-ring mt-4 rounded text-xs font-medium text-emerald-300 hover:text-emerald-200">
              Register a new asset
            </Link>
          </section>
        )}
      </div>
    </div>
  );
}
