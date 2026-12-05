"use client";

import Link from "next/link";
import {
  AlertCircle,
  ArrowUpFromLine,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  FileCheck2,
  FileCode2,
  FileText,
  Fingerprint,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import type { Asset, Category, IntegrityRecord } from "@/lib/types";
import { sha256File } from "@/lib/browser-hash";
import { createRegistrationPayload } from "@/lib/registration-payload";
import { CopyButton } from "@/app/components/ui/copy-button";
import { HashDisplay } from "@/app/components/ui/hash-display";
import { StatusBadge } from "@/app/components/ui/status-badge";
import { ErrorBanner } from "@/app/components/ui/states";

const CATEGORIES: Category[] = [
  "Legal document",
  "Financial record",
  "Policy document",
  "Software release",
  "Audit log",
  "Other digital asset",
];

const RECORD_TYPE: Record<Category, IntegrityRecord["type"]> = {
  "Legal document": "DocumentIntegrity",
  "Financial record": "DocumentIntegrity",
  "Policy document": "DocumentIntegrity",
  "Software release": "SoftwareReleaseIntegrity",
  "Audit log": "AuditLogSnapshot",
  "Other digital asset": "DigitalAssetIntegrity",
};

type Phase =
  | "ready"
  | "submitting"
  | "pending"
  | "checking"
  | "complete"
  | "registration-failed"
  | "request-error"
  | "status-error"
  | "timed-out";

const REGISTRATION_POLL_INTERVAL_MS = 1_000;
const REGISTRATION_POLL_ATTEMPTS = 90;

function isCategory(value: unknown): value is Category {
  return typeof value === "string" && CATEGORIES.some((category) => category === value);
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
    (!("versionError" in value) || value.versionError === undefined || typeof value.versionError === "string") &&
    "network" in value &&
    typeof value.network === "object" &&
    value.network !== null &&
    "chainId" in value.network &&
    typeof value.network.chainId === "number" &&
    "name" in value.network &&
    typeof value.network.name === "string" &&
    "versions" in value &&
    Array.isArray(value.versions)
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

function pause(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

function fieldClass(disabled = false) {
  return `focus-ring h-10 w-full rounded-md border border-white/[0.08] bg-[#090d12] px-3 text-sm text-slate-200 placeholder:text-slate-600 transition hover:border-white/[0.12] focus:border-emerald-400/40 ${
    disabled ? "cursor-not-allowed opacity-55" : ""
  }`;
}

export function RegisterForm() {
  const [file, setFile] = useState<File | null>(null);
  const [fileHash, setFileHash] = useState("");
  const [hashing, setHashing] = useState(false);
  const [hashError, setHashError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<Category>("Legal document");
  const [description, setDescription] = useState("");
  const [includeFileName, setIncludeFileName] = useState(false);
  const [phase, setPhase] = useState<Phase>("ready");
  const [asset, setAsset] = useState<Asset | null>(null);
  const [requestError, setRequestError] = useState("");
  const hashRun = useRef(0);
  const pollController = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      pollController.current?.abort();
    },
    [],
  );

  const pendingAsset = asset?.status === "pending";
  const locked =
    phase === "submitting" ||
    phase === "pending" ||
    phase === "checking" ||
    phase === "complete" ||
    ((phase === "status-error" || phase === "timed-out") && pendingAsset);
  const canSubmit = Boolean(name.trim() && file && fileHash && !hashing && !locked);
  const currentVersion = asset?.versions.find((version) => version.version === asset.currentVersion);
  const preview = {
    type: RECORD_TYPE[category],
    assetId: asset?.id ?? "<assigned when submitted>",
    category,
    algorithm: "SHA-256",
    fileHash: fileHash || "<computed from selected file>",
    fileSize: file?.size ?? "<selected file size>",
    ...(includeFileName && file ? { fileName: file.name } : {}),
    registeredAt: currentVersion?.registeredAt ?? "<set during registration>",
    status: "active",
  };

  function selectFile(selected: File | undefined) {
    const run = ++hashRun.current;
    setFile(selected ?? null);
    setFileHash("");
    setHashError("");
    setRequestError("");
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

  async function checkRegistration(startingAsset: Asset) {
    pollController.current?.abort();
    const controller = new AbortController();
    pollController.current = controller;
    setAsset(startingAsset);

    if (startingAsset.status === "registered") {
      setPhase("complete");
      setRequestError("");
      return;
    }
    if (startingAsset.status === "failed") {
      setPhase("registration-failed");
      setRequestError(startingAsset.error ?? "The Registry could not complete this registration.");
      return;
    }

    setPhase("pending");
    setRequestError("");
    for (let attempt = 0; attempt < REGISTRATION_POLL_ATTEMPTS; attempt++) {
      await pause(REGISTRATION_POLL_INTERVAL_MS);
      if (controller.signal.aborted) return;

      let response: Response;
      try {
        response = await fetch(`/api/assets/${encodeURIComponent(startingAsset.id)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        setPhase("status-error");
        setRequestError(error instanceof Error ? error.message : "Could not check the registration status.");
        return;
      }

      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setPhase("status-error");
        setRequestError(errorMessage(payload, `Status check failed (HTTP ${response.status}).`));
        return;
      }
      if (!isAsset(payload)) {
        setPhase("status-error");
        setRequestError("The server returned an unexpected registration status response.");
        return;
      }

      setAsset(payload);
      if (payload.status === "registered") {
        setPhase("complete");
        return;
      }
      if (payload.status === "failed") {
        setPhase("registration-failed");
        setRequestError(payload.error ?? "The Registry could not complete this registration.");
        return;
      }
    }

    if (!controller.signal.aborted) {
      setPhase("timed-out");
      setRequestError("Registration is still pending. You can check its status again without submitting another request.");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !fileHash || !name.trim() || hashing || locked) return;

    setPhase("submitting");
    setRequestError("");
    setAsset(null);
    const body = createRegistrationPayload({
      name,
      category,
      description,
      fileName: file.name,
      includeFileName,
      fileSize: file.size,
      fileHash,
    });

    try {
      const response = await fetch("/api/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(errorMessage(payload, `Registration request failed (HTTP ${response.status}).`));
      }
      if (!isAsset(payload)) throw new Error("The server returned an unexpected registration response.");
      setAsset(payload);
      await checkRegistration(payload);
    } catch (error) {
      setPhase("request-error");
      setRequestError(error instanceof Error ? error.message : "The registration request could not be completed.");
    }
  }

  function resetForm() {
    pollController.current?.abort();
    setAsset(null);
    setPhase("ready");
    setRequestError("");
    setName("");
    setDescription("");
    setCategory("Legal document");
    setIncludeFileName(false);
    selectFile(undefined);
  }

  const isPending = phase === "pending" || phase === "checking" || phase === "timed-out" || phase === "status-error";
  const isRetryableStatus = phase === "timed-out" || phase === "status-error";
  const isTerminalFailure = phase === "registration-failed";

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(340px,.75fr)]">
      <div className="space-y-5">
        <form onSubmit={submit} className="surface-card overflow-hidden rounded-xl">
          <div className="flex items-center gap-3 border-b border-white/[0.055] px-5 py-4">
            <div className="grid size-8 place-items-center rounded-lg border border-emerald-400/15 bg-emerald-400/[0.07] text-emerald-300">
              <ArrowUpFromLine className="size-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-200">Asset details</h2>
              <p className="mt-0.5 text-xs text-slate-600">Choose a file and define its record metadata</p>
            </div>
          </div>

          <div className="space-y-6 p-5">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label htmlFor="asset-file" className="text-xs font-medium text-slate-300">File to fingerprint</label>
                <span className="text-[11px] text-slate-600">File contents stay local</span>
              </div>
              <label
                htmlFor="asset-file"
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                className={`focus-within:ring-2 focus-within:ring-emerald-400/70 relative flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-5 py-6 text-center transition ${
                  dragging
                    ? "border-emerald-300/60 bg-emerald-400/[0.08]"
                    : "border-white/[0.12] bg-black/10 hover:border-emerald-300/30 hover:bg-white/[0.02]"
                }`}
              >
                <input
                  ref={inputRef}
                  id="asset-file"
                  type="file"
                  className="sr-only"
                  onChange={onFileInput}
                  disabled={locked}
                  aria-describedby="file-help"
                />
                <div className="mb-3 grid size-10 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.035] text-slate-400">
                  <ArrowUpFromLine className="size-[18px]" />
                </div>
                <div className="text-sm font-medium text-slate-200">
                  Drop a file here <span className="font-normal text-slate-500">or browse</span>
                </div>
                <p id="file-help" className="mt-1.5 text-xs text-slate-600">The browser computes a SHA-256 fingerprint. The file is never uploaded.</p>
              </label>

              {file ? (
                <div className="mt-3 rounded-lg border border-white/[0.06] bg-white/[0.018] p-3.5">
                  <div className="flex items-start gap-3">
                    <div className="grid size-9 shrink-0 place-items-center rounded-md border border-white/[0.06] bg-white/[0.035] text-slate-400">
                      <FileText className="size-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-slate-200">{file.name}</div>
                          <div className="mt-1 text-xs text-slate-500">{formatFileSize(file.size)}</div>
                        </div>
                        {!locked ? (
                          <button
                            type="button"
                            onClick={() => selectFile(undefined)}
                            className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs text-slate-500 hover:bg-white/[0.04] hover:text-slate-200"
                            aria-label="Remove selected file"
                          >
                            <Trash2 className="size-3.5" />
                            Remove
                          </button>
                        ) : null}
                      </div>
                      <div className="mt-3 border-t border-white/[0.05] pt-3">
                        {hashing ? (
                          <div className="flex items-center gap-2 text-xs text-slate-400" role="status">
                            <LoaderCircle className="size-3.5 animate-spin text-emerald-300" />
                            Computing SHA-256 locally…
                          </div>
                        ) : hashError ? (
                          <div role="alert" className="flex items-start gap-2 text-xs text-rose-300">
                            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                            <span>{hashError}</span>
                          </div>
                        ) : (
                          <HashDisplay value={fileHash} label="File SHA-256" size="sm" />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="asset-name" className="mb-2 block text-xs font-medium text-slate-300">Asset name <span className="text-rose-300">*</span></label>
                <input
                  id="asset-name"
                  className={fieldClass(locked)}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Service Agreement SA-2026-118"
                  maxLength={200}
                  required
                  disabled={locked}
                />
              </div>
              <div>
                <label htmlFor="asset-category" className="mb-2 block text-xs font-medium text-slate-300">Category</label>
                <select
                  id="asset-category"
                  className={`${fieldClass(locked)} appearance-none`}
                  value={category}
                  onChange={(event) => setCategory(event.target.value as Category)}
                  disabled={locked}
                >
                  {CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </div>
              <div className="flex items-end">
                <label className={`flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-md border border-white/[0.07] bg-white/[0.018] px-3 text-xs text-slate-300 ${locked ? "cursor-not-allowed opacity-55" : "hover:bg-white/[0.035]"}`}>
                  <input
                    type="checkbox"
                    checked={includeFileName}
                    onChange={(event) => setIncludeFileName(event.target.checked)}
                    disabled={locked}
                    className="size-3.5 accent-emerald-400"
                  />
                  Include file name in the record
                </label>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="asset-description" className="mb-2 block text-xs font-medium text-slate-300">Description <span className="font-normal text-slate-600">· optional, stays in workspace only</span></label>
                <textarea
                  id="asset-description"
                  className={`${fieldClass(locked)} h-20 resize-y py-2.5`}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Add context for your team…"
                  maxLength={1000}
                  disabled={locked}
                />
              </div>
            </div>

            {phase === "request-error" ? (
              <ErrorBanner
                title="Registration request failed"
                message={`${requestError} If you did not receive confirmation, check the asset registry before retrying to avoid creating a duplicate.`}
              />
            ) : null}

            {phase === "status-error" ? (
              <ErrorBanner title="Could not check registration status" message={requestError} />
            ) : null}

            {phase === "timed-out" ? (
              <div role="status" className="flex gap-3 rounded-lg border border-amber-300/20 bg-amber-300/[0.06] p-4">
                <Clock3 className="mt-0.5 size-4 shrink-0 text-amber-200" />
                <div className="text-sm text-amber-100/80">{requestError}</div>
              </div>
            ) : null}

            {isTerminalFailure ? (
              <ErrorBanner
                title="Registration failed"
                message={`${requestError} Submitting again creates a new registration.`}
              />
            ) : null}

            <div className="flex flex-col gap-3 border-t border-white/[0.055] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2 text-[11px] leading-5 text-slate-600">
                <LockKeyhole className="mt-0.5 size-3.5 shrink-0 text-emerald-300/60" />
                Only the fingerprint and chosen metadata are sent to SentinelProof.
              </div>
              {isRetryableStatus && asset ? (
                <button
                  type="button"
                  onClick={() => void checkRegistration(asset)}
                  className="focus-ring inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-amber-300/20 bg-amber-300/[0.08] px-4 text-sm font-medium text-amber-100 transition hover:bg-amber-300/[0.13]"
                >
                  <RefreshCw className="size-4" />
                  Check status again
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="focus-ring inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-emerald-400 px-4 text-sm font-semibold text-[#082016] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:bg-emerald-400/20 disabled:text-emerald-100/40"
                >
                  {phase === "submitting" ? (
                    <><LoaderCircle className="size-4 animate-spin" /> Submitting…</>
                  ) : phase === "pending" ? (
                    <><LoaderCircle className="size-4 animate-spin" /> In registration queue</>
                  ) : isTerminalFailure ? (
                    <>Create new registration <ChevronRight className="size-4" /></>
                  ) : phase === "request-error" ? (
                    <>Try again <RefreshCw className="size-3.5" /></>
                  ) : (
                    <>Register asset <ChevronRight className="size-4" /></>
                  )}
                </button>
              )}
            </div>
          </div>
        </form>

        {isPending && asset ? (
          <section className="surface-card rounded-xl p-5" aria-live="polite">
            <div className="flex items-start gap-3">
              <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-amber-300/15 bg-amber-300/[0.07] text-amber-200">
                {phase === "status-error" || phase === "timed-out" ? <Clock3 className="size-4" /> : <LoaderCircle className="size-4 animate-spin" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-200">Registration queued</h2>
                  <StatusBadge status="pending" />
                </div>
                <p className="mt-1.5 text-xs leading-5 text-slate-500">
                  Writes are processed one at a time. This page checks the asset status and will show the Registry receipt when it is ready.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
                  <span>Asset ID <code className="ml-1 font-mono text-slate-300">{asset.id}</code></span>
                  <Link href="/assets" className="focus-ring rounded text-emerald-300 hover:text-emerald-200">View registry</Link>
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {phase === "complete" && asset ? (
          <section className="surface-card overflow-hidden rounded-xl border-emerald-400/15" aria-live="polite">
            <div className="flex items-start gap-3 border-b border-emerald-400/[0.09] bg-emerald-400/[0.035] p-5">
              <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-emerald-400/15 bg-emerald-400/[0.08] text-emerald-300">
                <CheckCircle2 className="size-[18px]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-100">Asset registered</h2>
                  <StatusBadge status="registered" />
                </div>
                <p className="mt-1 text-xs leading-5 text-slate-500">The Registry confirmed the record and anchored its checksum.</p>
              </div>
              <FileCheck2 className="mt-1 size-4 text-emerald-300/60" />
            </div>
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <div className="mb-1.5 text-xs font-medium text-slate-500">TAR ID</div>
                <div className="flex items-start justify-between gap-3 rounded-md border border-white/[0.06] bg-black/20 p-2.5">
                  <code className="break-all font-mono text-xs leading-5 text-slate-300">{asset.tarId ?? "Not returned"}</code>
                  {asset.tarId ? <CopyButton value={asset.tarId} /> : null}
                </div>
              </div>
              <div className="rounded-md border border-white/[0.05] bg-white/[0.018] p-3">
                <div className="text-[11px] text-slate-500">Version</div>
                <div className="mt-1.5 font-mono text-sm text-slate-200">{asset.currentVersion || "—"}</div>
              </div>
              <div className="rounded-md border border-white/[0.05] bg-white/[0.018] p-3">
                <div className="text-[11px] text-slate-500">Network</div>
                <div className="mt-1.5 text-sm text-slate-200">{asset.network.name}</div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-500">Chain {asset.network.chainId}</div>
              </div>
              <div className="sm:col-span-2">
                <HashDisplay value={currentVersion?.checksum} label="Registry checksum" size="sm" />
              </div>
              {asset.contractAddress ? (
                <div className="sm:col-span-2">
                  <div className="mb-1.5 text-xs font-medium text-slate-500">Contract address</div>
                  <div className="flex items-center justify-between gap-3 rounded-md border border-white/[0.06] bg-black/20 p-2.5">
                    <code className="break-all font-mono text-xs text-slate-300">{asset.contractAddress}</code>
                    <CopyButton value={asset.contractAddress} />
                  </div>
                </div>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.055] px-5 py-3.5">
              <Link href="/assets" className="focus-ring inline-flex items-center gap-1.5 rounded text-xs font-medium text-slate-400 hover:text-slate-200">
                View asset registry <ChevronRight className="size-3.5" />
              </Link>
              <button type="button" onClick={resetForm} className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-md border border-white/[0.07] px-2.5 text-xs text-slate-300 hover:bg-white/[0.04]">
                <Check className="size-3.5 text-emerald-300" /> Register another
              </button>
            </div>
          </section>
        ) : null}
      </div>

      <aside className="space-y-4 xl:sticky xl:top-[92px]">
        <section className="surface-card overflow-hidden rounded-xl">
          <div className="flex items-center justify-between border-b border-white/[0.055] px-4 py-3.5">
            <div className="flex items-center gap-2">
              <FileCode2 className="size-4 text-slate-500" />
              <h2 className="text-xs font-semibold text-slate-200">Integrity record preview</h2>
            </div>
            <span className="rounded border border-white/[0.06] bg-white/[0.025] px-1.5 py-0.5 font-mono text-[9px] text-slate-500">JSON</span>
          </div>
          <div className="p-3.5">
            <pre className="max-h-[390px] overflow-auto rounded-lg border border-white/[0.045] bg-[#080b10] p-3 text-[11px] leading-[1.75] text-slate-400 sm:text-xs">
              <code>{JSON.stringify(preview, null, 2)}</code>
            </pre>
            <p className="mt-3 text-[11px] leading-5 text-slate-600">
              Generated fields are filled by the server at registration. This preview contains no file contents.
            </p>
          </div>
        </section>

        <section className="rounded-xl border border-emerald-400/[0.12] bg-emerald-400/[0.035] p-4">
          <div className="flex items-start gap-3">
            <div className="grid size-8 shrink-0 place-items-center rounded-md border border-emerald-400/[0.12] bg-emerald-400/[0.06] text-emerald-300">
              <Fingerprint className="size-4" />
            </div>
            <div>
              <h3 className="text-xs font-semibold text-emerald-100/90">Private by design</h3>
              <p className="mt-1.5 text-[11px] leading-5 text-slate-500">
                Hashing happens in this browser. Only the SHA-256 fingerprint and selected metadata go to SentinelProof; the document itself stays here.
              </p>
            </div>
          </div>
        </section>

        <div className="flex items-start gap-2.5 px-1 text-[11px] leading-5 text-slate-600">
          <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-slate-500" />
          <p>A registered fingerprint helps detect later changes. It does not prove that the original file was safe or authentic.</p>
        </div>
      </aside>
    </div>
  );
}
