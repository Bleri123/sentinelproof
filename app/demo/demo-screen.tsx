"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock3,
  FileText,
  Fingerprint,
  LoaderCircle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { HashDiff } from "@/app/components/ui/hash-diff";
import { HashDisplay } from "@/app/components/ui/hash-display";
import { StatusBadge } from "@/app/components/ui/status-badge";
import { ErrorBanner } from "@/app/components/ui/states";
import { sha256File } from "@/lib/browser-hash";
import { createRegistrationPayload } from "@/lib/registration-payload";
import { isDemoAsset, isDemoResult, MODIFIED_CONTRACT, ORIGINAL_CONTRACT, type DemoAsset } from "@/lib/demo-ui";
import { failClosedVerification, isVerificationResult } from "@/lib/verification-ui";
import type { Outcome, VerificationResult } from "@/lib/types";

const RECOVERY_KEY = "sentinelproof-demo-recovery";
const POLL_INTERVAL_MS = 1_000;
const POLL_ATTEMPTS = 90;

const FLOW_STEPS = [
  "Register original",
  "Verify original",
  "Change amount",
  "Verify modified",
  "Simulate insider",
  "Verify tampered record",
  "Restore registry",
  "Verify restored original",
] as const;

type TimelineTone = "good" | "warning" | "danger" | "neutral";

interface TimelineEvent {
  id: number;
  at: string;
  title: string;
  detail: string;
  tone: TimelineTone;
}

interface RecoveryAsset {
  assetId: string;
  name: string;
}

interface ActionError {
  title: string;
  message: string;
}

class ApiResponseError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function isRecoveryAsset(value: unknown): value is RecoveryAsset {
  return (
    typeof value === "object" &&
    value !== null &&
    "assetId" in value &&
    typeof value.assetId === "string" &&
    value.assetId.length > 0 &&
    "name" in value &&
    typeof value.name === "string"
  );
}

function apiError(payload: unknown, fallback: string) {
  if (typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string") {
    return payload.error;
  }
  return fallback;
}

async function responseJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

async function postJson(path: string, body: Record<string, string | number | boolean>) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const payload = await responseJson(response);
  if (!response.ok) {
    throw new ApiResponseError(apiError(payload, `Request failed (HTTP ${response.status}).`), response.status);
  }
  return payload;
}

function toneForOutcome(outcome: Outcome): TimelineTone {
  if (outcome === "verified") return "good";
  if (outcome === "pending" || outcome === "registry_unavailable") return "warning";
  if (outcome === "not_registered") return "neutral";
  return "danger";
}

function toneClasses(tone: TimelineTone) {
  if (tone === "good") return "border-emerald-400/15 bg-emerald-400/[0.07] text-emerald-300";
  if (tone === "warning") return "border-amber-300/15 bg-amber-300/[0.07] text-amber-200";
  if (tone === "danger") return "border-rose-400/15 bg-rose-400/[0.07] text-rose-300";
  return "border-slate-400/15 bg-slate-400/[0.06] text-slate-300";
}

function TimelineIcon({ tone }: { tone: TimelineTone }) {
  if (tone === "good") return <CheckCircle2 className="size-4" />;
  if (tone === "warning") return <Clock3 className="size-4" />;
  if (tone === "danger") return <XCircle className="size-4" />;
  return <Fingerprint className="size-4" />;
}

function ContractPanel({
  title,
  label,
  text,
  hash,
  modified = false,
}: {
  title: string;
  label: string;
  text: string;
  hash: string;
  modified?: boolean;
}) {
  return (
    <section className={`overflow-hidden rounded-lg border ${modified ? "border-amber-300/15 bg-amber-300/[0.025]" : "border-white/[0.07] bg-black/10"}`}>
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.055] px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className={`grid size-8 shrink-0 place-items-center rounded-md border ${modified ? "border-amber-300/15 bg-amber-300/[0.08] text-amber-200" : "border-emerald-400/15 bg-emerald-400/[0.07] text-emerald-300"}`}>
            <FileText className="size-4" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-xs font-semibold text-slate-200">{title}</h3>
            <p className="mt-0.5 text-[10px] text-slate-600">{label}</p>
          </div>
        </div>
        <span className={`shrink-0 rounded border px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.14em] ${modified ? "border-amber-300/15 bg-amber-300/[0.06] text-amber-200" : "border-emerald-400/15 bg-emerald-400/[0.06] text-emerald-300"}`}>
          {modified ? "Modified" : "Original"}
        </span>
      </div>

      <ol className="space-y-1 px-2.5 py-3 font-mono text-[11px] leading-5 sm:text-xs">
        {text.split("\n").map((line, index) => {
          const changedLine = line.includes("EUR 5,000.00") || line.includes("EUR 15,000.00");
          return (
            <li
              key={`${index}-${line}`}
              className={`grid grid-cols-[22px_minmax(0,1fr)] gap-2 rounded px-2 py-1 ${changedLine ? modified ? "border border-amber-300/20 bg-amber-300/[0.08] text-amber-100" : "border border-emerald-400/10 bg-emerald-400/[0.035] text-slate-200" : "text-slate-400"}`}
            >
              <span className="select-none text-right text-slate-700">{String(index + 1).padStart(2, "0")}</span>
              <span className="whitespace-pre-wrap break-words">{line}</span>
            </li>
          );
        })}
      </ol>

      <div className="border-t border-white/[0.055] px-3.5 py-3">
        <HashDisplay value={hash} label="Browser-computed SHA-256" size="sm" />
      </div>
    </section>
  );
}

export function DemoScreen() {
  const [hashes, setHashes] = useState<{ original: string; modified: string } | null>(null);
  const [hashError, setHashError] = useState("");
  const [asset, setAsset] = useState<DemoAsset | null>(null);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<ActionError | null>(null);
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [latestVerification, setLatestVerification] = useState<{ label: string; result: VerificationResult } | null>(null);
  const [tamperedAsset, setTamperedAsset] = useState<RecoveryAsset | null>(null);
  const [recoveryAsset, setRecoveryAsset] = useState<RecoveryAsset | null>(null);
  const [recoveryLoaded, setRecoveryLoaded] = useState(false);
  const [storageWarning, setStorageWarning] = useState("");
  const pollController = useRef<AbortController | null>(null);
  const eventId = useRef(0);
  const latestVerificationRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let active = true;
    const originalBlob = new Blob([ORIGINAL_CONTRACT], { type: "text/plain;charset=utf-8" });
    const modifiedBlob = new Blob([MODIFIED_CONTRACT], { type: "text/plain;charset=utf-8" });

    void Promise.all([sha256File(originalBlob), sha256File(modifiedBlob)])
      .then(([original, modified]) => {
        if (active) setHashes({ original, modified });
      })
      .catch((error: unknown) => {
        if (active) setHashError(error instanceof Error ? error.message : "The sample contract could not be fingerprinted.");
      });

    const recoveryTimer = window.setTimeout(() => {
      if (!active) return;
      try {
        const stored = sessionStorage.getItem(RECOVERY_KEY);
        if (stored) {
          const parsed: unknown = JSON.parse(stored);
          if (!isRecoveryAsset(parsed)) {
            setStorageWarning("A saved recovery reminder could not be read. The registry may still contain a simulated edit.");
          } else {
            setRecoveryAsset(parsed);
            setTamperedAsset(parsed);
          }
        }
      } catch (error) {
        setStorageWarning(
          error instanceof Error
            ? `Could not read the saved demo recovery reminder: ${error.message}`
            : "Could not read the saved demo recovery reminder.",
        );
      } finally {
        setRecoveryLoaded(true);
      }
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(recoveryTimer);
      pollController.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!tamperedAsset) return;
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [tamperedAsset]);

  useEffect(() => {
    if (!latestVerification) return;
    latestVerificationRef.current?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "nearest",
    });
  }, [latestVerification]);

  function addEvent(title: string, detail: string, tone: TimelineTone) {
    const event = { id: ++eventId.current, at: new Date().toISOString(), title, detail, tone };
    setEvents((current) => [...current, event]);
  }

  function setFailure(title: string, error: unknown) {
    const message = error instanceof Error ? error.message : "The request could not be completed.";
    setActionError({ title, message });
    addEvent(title, message, "danger");
  }

  async function pollRegistration(startingAsset: DemoAsset) {
    pollController.current?.abort();
    const controller = new AbortController();
    pollController.current = controller;
    setBusy(true);
    setActionError(null);
    try {
      for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, POLL_INTERVAL_MS));
        if (controller.signal.aborted) return;

        const response = await fetch(`/api/assets/${encodeURIComponent(startingAsset.id)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const payload = await responseJson(response);
        if (!response.ok) throw new Error(apiError(payload, `Could not check registration status (HTTP ${response.status}).`));
        if (!isDemoAsset(payload) || payload.id !== startingAsset.id) {
          throw new Error("The server returned an unexpected registration status response.");
        }
        setAsset(payload);
        if (payload.status === "registered") {
          setProgress(1);
          setActionError(null);
          addEvent("Original contract registered", `Asset ${payload.id} is registered and ready to verify.`, "good");
          return;
        }
        if (payload.status === "failed") {
          throw new Error(payload.error ?? "The Registry could not complete this registration.");
        }
      }
      throw new Error("Registration is still pending. Check its status again before submitting another registration.");
    } catch (error) {
      if (controller.signal.aborted) return;
      setFailure("Registration status needs attention", error);
    } finally {
      if (pollController.current === controller) pollController.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function registerOriginal() {
    if (!hashes) return;
    if (asset?.status === "pending") {
      await pollRegistration(asset);
      return;
    }

    setBusy(true);
    setActionError(null);
    const originalBlob = new Blob([ORIGINAL_CONTRACT], { type: "text/plain;charset=utf-8" });
    const body = createRegistrationPayload({
      name: "Service Agreement SA-2026-118",
      category: "Legal document",
      description: "Guided tamper demonstration using a fixed sample agreement.",
      fileName: "service-agreement-SA-2026-118.txt",
      includeFileName: false,
      fileSize: originalBlob.size,
      fileHash: hashes.original,
    });

    try {
      const payload = await postJson("/api/assets", body);
      if (!isDemoAsset(payload)) throw new Error("The server returned an unexpected registration response.");
      setAsset(payload);
      addEvent("Original registration submitted", `Asset ${payload.id} was queued for Registry registration.`, "neutral");
      if (payload.status === "registered") {
        setProgress(1);
        addEvent("Original contract registered", "The Registry confirmed the original contract.", "good");
      } else if (payload.status === "failed") {
        throw new Error(payload.error ?? "The Registry could not complete this registration.");
      } else {
        await pollRegistration(payload);
      }
    } catch (error) {
      setFailure("Could not register the original contract", error);
    } finally {
      setBusy(false);
    }
  }

  async function verify(hash: string, label: string, nextProgress: number) {
    if (!asset || !hash) return;
    setBusy(true);
    setActionError(null);
    try {
      const payload = await postJson("/api/verify", { assetId: asset.id, fileHash: hash });
      if (!isVerificationResult(payload)) throw new Error("The server returned an unexpected verification response.");
      const result = failClosedVerification(payload);
      if (result.assetId !== asset.id || result.fileHash !== hash) {
        throw new Error("The verification response did not match the requested asset and fingerprint.");
      }
      setLatestVerification({ label, result });
      addEvent(`${label}: ${result.outcome.replaceAll("_", " ")}`, result.message, toneForOutcome(result.outcome));
      setProgress(nextProgress);
    } catch (error) {
      setFailure(`${label} could not be completed`, error);
    } finally {
      setBusy(false);
    }
  }

  function changeAmount() {
    setActionError(null);
    setProgress(3);
    addEvent("Payment amount changed", "Only the payment clause changed: EUR 5,000.00 → EUR 15,000.00.", "warning");
  }

  async function simulateInsider() {
    if (!asset || !hashes) return;
    setBusy(true);
    setActionError(null);
    const recovery = { assetId: asset.id, name: asset.name };
    setTamperedAsset(recovery);
    try {
      sessionStorage.setItem(RECOVERY_KEY, JSON.stringify(recovery));
      setStorageWarning("");
    } catch (error) {
      setStorageWarning(
        error instanceof Error
          ? `Could not save the recovery reminder before the insider request: ${error.message}. Keep this tab open and restore the Registry record before leaving.`
          : "Could not save the recovery reminder before the insider request. Keep this tab open and restore the Registry record before leaving.",
      );
    }
    try {
      const payload = await postJson("/api/demo/tamper-record", {
        assetId: asset.id,
        fileHash: hashes.modified,
      });
      if (!isDemoResult(payload) || payload.assetId !== asset.id) {
        throw new Error("The server returned an unexpected insider-simulation response.");
      }
      addEvent("Insider simulation applied", payload.message, "warning");
      setProgress(5);
    } catch (error) {
      if (error instanceof ApiResponseError && error.status < 500) {
        clearRecoveryMarker(false);
      } else {
        setRecoveryAsset(recovery);
      }
      setFailure("Insider simulation was not applied", error);
    } finally {
      setBusy(false);
    }
  }

  function clearRecoveryMarker(restored: boolean) {
    try {
      sessionStorage.removeItem(RECOVERY_KEY);
      setStorageWarning("");
    } catch (error) {
      setStorageWarning(
        error instanceof Error
          ? `${restored ? "The Registry was restored" : "The request was rejected"}, but the browser could not clear its recovery reminder: ${error.message}. A later visit may offer a redundant restore.`
          : `${restored ? "The Registry was restored" : "The request was rejected"}, but the browser could not clear its recovery reminder. A later visit may offer a redundant restore.`,
      );
    }
    setTamperedAsset(null);
    setRecoveryAsset(null);
  }

  async function restoreRecord() {
    const target = recoveryAsset ?? tamperedAsset;
    if (!target) return;
    setBusy(true);
    setActionError(null);
    try {
      const payload = await postJson("/api/demo/restore-record", { assetId: target.assetId });
      if (!isDemoResult(payload) || payload.assetId !== target.assetId) {
        throw new Error("The server returned an unexpected restore response.");
      }
      const restoredAsset: DemoAsset = { id: target.assetId, name: target.name, status: "registered" };
      setAsset(restoredAsset);
      setProgress(7);
      setLatestVerification(null);
      clearRecoveryMarker(true);
      addEvent("Registry record restored", payload.message, "good");
    } catch (error) {
      setFailure("Could not restore the Registry record", error);
    } finally {
      setBusy(false);
    }
  }

  async function runCurrentStep() {
    if (busy) return;
    switch (progress) {
      case 0:
        await registerOriginal();
        return;
      case 1:
        await verify(hashes?.original ?? "", "Original verification", 2);
        return;
      case 2:
        changeAmount();
        return;
      case 3:
        await verify(hashes?.modified ?? "", "Modified verification", 4);
        return;
      case 4:
        await simulateInsider();
        return;
      case 5:
        await verify(hashes?.modified ?? "", "Post-insider verification", 6);
        return;
      case 6:
        await restoreRecord();
        return;
      case 7:
        await verify(hashes?.original ?? "", "Restored-original verification", 8);
        return;
      default:
        return;
    }
  }

  function startAgain() {
    if (tamperedAsset || recoveryAsset) return;
    setAsset(null);
    setProgress(0);
    setActionError(null);
    setLatestVerification(null);
    setEvents([]);
  }

  const actionLabels = [
    asset?.status === "pending" ? "Check registration status" : asset?.status === "failed" ? "Register a new attempt" : "Register original contract",
    "Verify original contract",
    "Change amount to EUR 15,000",
    "Verify modified contract",
    "Simulate insider edit",
    "Verify after insider edit",
    "Restore original record",
    "Verify original after restore",
  ];
  const canRun = recoveryLoaded && Boolean(hashes) && !hashError && !busy && !recoveryAsset && progress < FLOW_STEPS.length;

  return (
    <div className="space-y-5">
      {recoveryAsset ? (
        <section role="alert" className="flex flex-col gap-4 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-start gap-3">
            <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-amber-300/15 bg-amber-300/[0.08] text-amber-200">
              <AlertTriangle className="size-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-amber-100">A Registry edit may still be active</h2>
              <p className="mt-1 text-xs leading-5 text-amber-100/65">
                {recoveryAsset.name} · {recoveryAsset.assetId}. Restore the trusted record before starting another run.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void restoreRecord()}
            disabled={busy}
            className="focus-ring inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-amber-300/20 bg-amber-300/[0.1] px-4 text-sm font-semibold text-amber-100 transition hover:bg-amber-300/[0.16] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? <LoaderCircle className="size-4 animate-spin" /> : <RotateCcw className="size-4" />}
            Restore and continue
          </button>
        </section>
      ) : null}

      {storageWarning ? (
        <div role="status" className="flex items-start gap-2.5 rounded-lg border border-amber-300/15 bg-amber-300/[0.045] px-4 py-3 text-xs leading-5 text-amber-100/75">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-200" />
          <p>{storageWarning}</p>
        </div>
      ) : null}
      {!recoveryLoaded ? (
        <div role="status" className="flex items-center gap-2 text-xs text-slate-600">
          <LoaderCircle className="size-3.5 animate-spin text-emerald-300/70" />
          Checking for an unfinished demo recovery…
        </div>
      ) : null}

      <section className="surface-card overflow-hidden rounded-xl">
        <div className="flex flex-col gap-2 border-b border-white/[0.055] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="grid size-8 place-items-center rounded-lg border border-emerald-400/15 bg-emerald-400/[0.07] text-emerald-300">
              <Sparkles className="size-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-200">Demo sequence</h2>
              <p className="mt-0.5 text-xs text-slate-600">Eight real steps · outcomes come from the API</p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start rounded-md border border-amber-300/15 bg-amber-300/[0.045] px-2.5 py-1.5 text-[10px] font-medium text-amber-100/80 sm:self-auto">
            <ShieldAlert className="size-3.5 text-amber-200" />
            Insider edit is a simulation
          </div>
        </div>
        <ol className="grid gap-px bg-white/[0.035] sm:grid-cols-2 xl:grid-cols-4">
          {FLOW_STEPS.map((step, index) => {
            const completed = index < progress;
            const current = index === progress && progress < FLOW_STEPS.length;
            return (
              <li key={step} className={`flex min-h-[58px] items-center gap-3 px-4 py-3 ${current ? "bg-emerald-400/[0.045]" : "bg-[#0d1117]"}`}>
                <span className={`grid size-7 shrink-0 place-items-center rounded-full border text-[11px] font-semibold ${completed ? "border-emerald-400/20 bg-emerald-400/[0.1] text-emerald-300" : current ? "border-emerald-300/30 bg-emerald-300/[0.08] text-emerald-200" : "border-white/[0.07] bg-white/[0.02] text-slate-600"}`}>
                  {completed ? <Check className="size-3.5" /> : index + 1}
                </span>
                <span className={`text-xs ${completed ? "text-slate-300" : current ? "font-medium text-emerald-100" : "text-slate-600"}`}>{step}</span>
                {current ? <span className="ml-auto size-1.5 rounded-full bg-emerald-300" aria-label="Current step" /> : null}
              </li>
            );
          })}
        </ol>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.12fr)_minmax(360px,.88fr)]">
        <div className="space-y-5">
          <section className="surface-card overflow-hidden rounded-xl">
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.055] px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-200">Contract comparison</h2>
                <p className="mt-1 text-xs leading-5 text-slate-600">The browser fingerprints the exact text below. No contract text is uploaded.</p>
              </div>
              <div className="hidden items-center gap-1.5 rounded-md border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5 text-[10px] text-slate-500 sm:flex">
                <Fingerprint className="size-3.5 text-emerald-300/70" />
                SHA-256 · local
              </div>
            </div>
            <div className="space-y-4 p-4 sm:p-5">
              {hashError ? <ErrorBanner title="Could not fingerprint the sample" message={hashError} /> : null}
              {!hashes && !hashError ? (
                <div role="status" className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/10 p-4 text-xs text-slate-500">
                  <LoaderCircle className="size-4 animate-spin text-emerald-300" />
                  Computing both fingerprints in this browser…
                </div>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <ContractPanel
                  title="Service Agreement SA-2026-118"
                  label="Fingerprint registered in the original step"
                  text={ORIGINAL_CONTRACT}
                  hash={hashes?.original ?? ""}
                />
                <ContractPanel
                  title="Service Agreement SA-2026-118"
                  label="Same agreement with one changed clause"
                  text={MODIFIED_CONTRACT}
                  hash={hashes?.modified ?? ""}
                  modified
                />
              </div>
              {hashes ? (
                <div className="rounded-lg border border-white/[0.06] bg-black/10 p-3.5">
                  <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-500">
                    <Fingerprint className="size-3.5" />
                    Fingerprint comparison
                  </div>
                  <HashDiff
                    left={hashes.modified}
                    right={hashes.original}
                    leftLabel="Modified contract"
                    rightLabel="Original contract"
                  />
                </div>
              ) : null}
              <div className="flex items-start gap-2 rounded-lg border border-amber-300/10 bg-amber-300/[0.025] px-3.5 py-3 text-[11px] leading-5 text-slate-500">
                <ArrowDown className="mt-0.5 size-3.5 shrink-0 text-amber-200/80" />
                <p><span className="font-medium text-amber-100/80">Only the payment clause changes:</span> EUR 5,000.00 → EUR 15,000.00. The hash changes because it covers the full contract text.</p>
              </div>
            </div>
          </section>

          <section className="surface-card overflow-hidden rounded-xl">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.055] px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-200">Activity timeline</h2>
                <p className="mt-1 text-xs text-slate-600">Timestamped requests and the outcomes they returned</p>
              </div>
              <span className="rounded-md border border-white/[0.06] bg-white/[0.02] px-2 py-1 text-[10px] tabular-nums text-slate-500">{events.length} {events.length === 1 ? "event" : "events"}</span>
            </div>
            {events.length ? (
              <ol className="max-h-[360px] space-y-0 overflow-y-auto p-4 sm:p-5">
                {events.map((event, index) => (
                  <li key={event.id} className="relative flex gap-3 pb-4 last:pb-0">
                    {index < events.length - 1 ? <span className="absolute bottom-0 left-[15px] top-8 w-px bg-white/[0.07]" aria-hidden="true" /> : null}
                    <span className={`relative z-10 grid size-8 shrink-0 place-items-center rounded-full border ${toneClasses(event.tone)}`}>
                      <TimelineIcon tone={event.tone} />
                    </span>
                    <div className="min-w-0 flex-1 border-b border-white/[0.045] pb-3 last:border-0 last:pb-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <h3 className="text-xs font-medium text-slate-300">{event.title}</h3>
                        <time className="text-[10px] tabular-nums text-slate-600" dateTime={event.at}>
                          {new Date(event.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                        </time>
                      </div>
                      <p className="mt-1 break-words text-[11px] leading-5 text-slate-500">{event.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="flex min-h-32 items-center justify-center px-6 text-center">
                <p className="max-w-xs text-xs leading-5 text-slate-600">Start the demo to see each registration, verification, and recovery action recorded here.</p>
              </div>
            )}
          </section>
        </div>

        <div className="space-y-5">
          <section className="surface-card overflow-hidden rounded-xl">
            <div className="border-b border-white/[0.055] px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-200">Run the demonstration</h2>
              <p className="mt-1 text-xs leading-5 text-slate-600">Each verification result is taken from the fail-closed API response. Errors never count as success.</p>
            </div>
            <div className="space-y-4 p-5">
              {asset ? (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-black/10 px-3.5 py-3">
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-600">Active asset</div>
                    <div className="mt-1 truncate text-xs font-medium text-slate-300">{asset.name}</div>
                    <code className="mt-1 block truncate text-[10px] text-slate-600">{asset.id}</code>
                  </div>
                  <StatusBadge status={asset.status} />
                </div>
              ) : null}

              {actionError ? <ErrorBanner title={actionError.title} message={actionError.message} /> : null}

              <div className="rounded-lg border border-emerald-400/10 bg-emerald-400/[0.025] p-3.5">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-300/70" />
                  <p className="text-[11px] leading-5 text-slate-500">
                    Registration and verification use the real local APIs. The insider step requires <code className="rounded bg-black/20 px-1 text-emerald-200/75">DEMO_MODE=true</code>; if unavailable, the step stays incomplete and the API error is shown.
                  </p>
                </div>
              </div>

              {progress === 0 && (asset?.status === "failed" || actionError?.title === "Could not register the original contract") ? (
                <p className="text-[11px] leading-5 text-amber-200/75">
                  If you are unsure whether a request reached the server, check the <Link href="/assets" className="text-amber-100 underline decoration-amber-100/30 underline-offset-2 hover:decoration-amber-100">asset registry</Link> before retrying; another attempt creates another asset record.
                </p>
              ) : null}

              {progress === 5 && tamperedAsset ? (
                <div className="flex items-start gap-2 rounded-lg border border-amber-300/15 bg-amber-300/[0.045] px-3 py-2.5 text-[11px] leading-5 text-amber-100/75">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-200" />
                  <p>The Registry is currently altered. Restore is available even if verification fails.</p>
                </div>
              ) : null}

              {progress < FLOW_STEPS.length ? (
                <div className="rounded-lg border border-white/[0.06] bg-black/10 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.15em] text-emerald-300/75">Next action · {Math.min(progress + 1, FLOW_STEPS.length)} of {FLOW_STEPS.length}</div>
                    {busy ? <LoaderCircle className="size-4 animate-spin text-emerald-300" aria-label="Action in progress" /> : null}
                  </div>
                  <h3 className="text-sm font-semibold text-slate-100">{actionLabels[progress]}</h3>
                  <button
                    type="button"
                    onClick={() => void runCurrentStep()}
                    disabled={!canRun}
                    className="focus-ring mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-md bg-emerald-400 px-4 text-sm font-semibold text-[#082016] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:bg-emerald-400/20 disabled:text-emerald-100/40"
                  >
                    {busy ? (
                      <><LoaderCircle className="size-4 animate-spin" /> Working…</>
                    ) : progress === 0 ? (
                      <><Fingerprint className="size-4" /> {actionLabels[progress]}</>
                    ) : progress === 2 ? (
                      <><ArrowRight className="size-4" /> {actionLabels[progress]}</>
                    ) : progress === 4 ? (
                      <><ShieldAlert className="size-4" /> {actionLabels[progress]}</>
                    ) : progress === 6 ? (
                      <><RotateCcw className="size-4" /> {actionLabels[progress]}</>
                    ) : (
                      <><ShieldCheck className="size-4" /> {actionLabels[progress]}</>
                    )}
                  </button>
                  {progress === 5 && tamperedAsset ? (
                    <button
                      type="button"
                      onClick={() => void restoreRecord()}
                      disabled={busy}
                      className="focus-ring mt-2 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-amber-300/15 bg-amber-300/[0.04] px-3 text-xs font-medium text-amber-100/80 transition hover:bg-amber-300/[0.09] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <RotateCcw className="size-3.5" />
                      Skip this check and restore now
                    </button>
                  ) : null}
                </div>
              ) : (
                <div role="status" className={`rounded-lg border p-4 ${latestVerification?.result.outcome === "verified" ? "border-emerald-400/20 bg-emerald-400/[0.06]" : "border-amber-300/20 bg-amber-300/[0.05]"}`}>
                  <div className="flex items-start gap-3">
                    {latestVerification?.result.outcome === "verified" ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-300" /> : <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-200" />}
                    <div>
                      <h3 className="text-sm font-semibold text-slate-100">
                        {latestVerification?.result.outcome === "verified" ? "Original contract verified after restore" : "Flow finished; final verification was inconclusive"}
                      </h3>
                      <p className="mt-1 text-xs leading-5 text-slate-400">
                        {latestVerification?.result.message ?? "The API did not return a final verification result."}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={startAgain}
                    disabled={Boolean(tamperedAsset || recoveryAsset)}
                    className="focus-ring mt-4 inline-flex h-9 items-center gap-2 rounded-md border border-white/[0.08] bg-white/[0.025] px-3 text-xs font-medium text-slate-300 transition hover:bg-white/[0.05] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <RotateCcw className="size-3.5" />
                    Start a new demo
                  </button>
                </div>
              )}
            </div>
          </section>

          {latestVerification ? (
            <section
              ref={latestVerificationRef}
              className={`surface-card overflow-hidden rounded-xl border ${latestVerification.result.outcome === "verified" ? "border-emerald-400/20" : latestVerification.result.outcome === "pending" || latestVerification.result.outcome === "registry_unavailable" ? "border-amber-300/20" : "border-rose-400/20"}`}
              role={latestVerification.result.outcome === "verified" ? "status" : "alert"}
              aria-live={latestVerification.result.outcome === "verified" ? "polite" : "assertive"}
            >
              <div className="flex items-start gap-3 p-4">
                <div className={`grid size-9 shrink-0 place-items-center rounded-lg border ${toneClasses(toneForOutcome(latestVerification.result.outcome))}`}>
                  <TimelineIcon tone={toneForOutcome(latestVerification.result.outcome)} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-slate-100">{latestVerification.label}</h2>
                    <StatusBadge status={latestVerification.result.outcome} />
                  </div>
                  <p className="mt-2 text-xs leading-5 text-slate-400">{latestVerification.result.message}</p>
                  {latestVerification.result.outcome === "error" ? (
                    <p className="mt-2 border-t border-white/[0.06] pt-2 text-[11px] leading-5 text-rose-200/70">
                      No positive integrity result is claimed. You can continue the demonstration or restore the Registry record.
                    </p>
                  ) : null}
                </div>
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
