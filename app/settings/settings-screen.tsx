"use client";

import {
  Building2,
  Check,
  CircleAlert,
  Clock3,
  Hash,
  LoaderCircle,
  Network,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/app/components/ui/page-header";
import type { Health } from "@/lib/types";

const ORGANISATION_KEY = "sentinelproof-organisation-name";
const ORGANISATION_CHANGE_EVENT = "sentinelproof:organisation-change";
const STORAGE_UNAVAILABLE = "\u0000storage-unavailable";

function subscribeToOrganisation(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(ORGANISATION_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(ORGANISATION_CHANGE_EVENT, callback);
  };
}

function getOrganisationSnapshot() {
  try {
    return window.localStorage.getItem(ORGANISATION_KEY) ?? "";
  } catch {
    return STORAGE_UNAVAILABLE;
  }
}

function getServerOrganisationSnapshot() {
  return "";
}

function isHealth(value: unknown): value is Health {
  if (typeof value !== "object" || value === null || !("registry" in value) || !("chain" in value)) return false;
  if (!("queueDepth" in value) || typeof value.queueDepth !== "number" || !Number.isFinite(value.queueDepth)) return false;
  const registry = value.registry;
  const chain = value.chain;
  if (typeof registry !== "object" || registry === null || typeof chain !== "object" || chain === null) return false;
  if (!("ok" in registry) || typeof registry.ok !== "boolean" || !("url" in registry) || typeof registry.url !== "string") return false;
  if (!("ok" in chain) || typeof chain.ok !== "boolean") return false;
  if ("name" in chain && chain.name !== undefined && typeof chain.name !== "string") return false;
  if ("chainId" in chain && chain.chainId !== undefined && (typeof chain.chainId !== "number" || !Number.isFinite(chain.chainId))) return false;
  if ("expectedChainId" in chain && chain.expectedChainId !== undefined && (typeof chain.expectedChainId !== "number" || !Number.isFinite(chain.expectedChainId))) return false;
  if ("blockNumber" in chain && chain.blockNumber !== undefined && (typeof chain.blockNumber !== "number" || !Number.isFinite(chain.blockNumber))) return false;
  if ("message" in registry && registry.message !== undefined && typeof registry.message !== "string") return false;
  if ("message" in chain && chain.message !== undefined && typeof chain.message !== "string") return false;
  return true;
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "An unexpected error occurred while checking the connection.";
}

async function requestHealth(record = false): Promise<Health> {
  const response = await fetch(`/api/health${record ? "?record=true" : ""}`, { cache: "no-store" });
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The health service returned an invalid response.");
  }
  if (!isHealth(payload)) {
    const message = typeof payload === "object" && payload !== null && "error" in payload && typeof payload.error === "string"
      ? payload.error
      : `The health service returned an unexpected response (HTTP ${response.status}).`;
    throw new Error(message);
  }
  if (!response.ok && response.status !== 503) {
    throw new Error(`The health check failed (HTTP ${response.status}).`);
  }
  return payload;
}

function formatCheckedAt(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function SettingsScreen() {
  const savedOrganisation = useSyncExternalStore(
    subscribeToOrganisation,
    getOrganisationSnapshot,
    getServerOrganisationSnapshot,
  );
  const storageUnavailable = savedOrganisation === STORAGE_UNAVAILABLE;
  const savedName = storageUnavailable ? "" : savedOrganisation;
  const [organisationDraft, setOrganisationDraft] = useState<string | null>(null);
  const organisationName = organisationDraft ?? savedName;
  const [profileError, setProfileError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    async function checkInitialHealth() {
      try {
        const result = await requestHealth();
        if (active) {
          setHealth(result);
          setCheckedAt(new Date().toISOString());
        }
      } catch (error) {
        if (active) setHealthError(errorMessage(error));
      } finally {
        if (active) setChecking(false);
      }
    }
    void checkInitialHealth();
    return () => {
      active = false;
    };
  }, []);

  async function testConnection() {
    setChecking(true);
    setHealthError(null);
    try {
      const result = await requestHealth(true);
      setHealth(result);
      setCheckedAt(new Date().toISOString());
    } catch (error) {
      setHealthError(errorMessage(error));
    } finally {
      setChecking(false);
    }
  }

  function saveOrganisation() {
    const trimmed = organisationName.trim();
    if (!trimmed) {
      setProfileError("Enter an organisation name before saving.");
      setSaveMessage(null);
      return;
    }
    if (storageUnavailable) {
      setProfileError("Browser storage is unavailable. The organisation name cannot be saved on this device.");
      setSaveMessage(null);
      return;
    }
    try {
      window.localStorage.setItem(ORGANISATION_KEY, trimmed);
      window.dispatchEvent(new Event(ORGANISATION_CHANGE_EVENT));
      setOrganisationDraft(null);
      setProfileError(null);
      setSaveMessage("Organisation name saved in this browser.");
    } catch {
      setProfileError("The organisation name could not be saved to browser storage.");
      setSaveMessage(null);
    }
  }

  const registryOk = health?.registry.ok;
  const chainOk = health?.chain.ok;
  const hasUnsavedName = organisationDraft !== null && organisationName.trim() !== savedName;
  const currentProfileError = profileError ?? (storageUnavailable
    ? "Browser storage is unavailable. The organisation name cannot be saved on this device."
    : null);

  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="Settings"
        description="Manage your local workspace identity and review the backend's active Registry and network configuration."
        actions={
          <button
            type="button"
            onClick={testConnection}
            disabled={checking}
            className="focus-ring inline-flex h-10 items-center gap-2 rounded-md border border-emerald-400/20 bg-emerald-400 px-3.5 text-sm font-semibold text-[#082016] transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {checking ? <LoaderCircle className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            Test connection
          </button>
        }
      />

      {healthError ? (
        <div role="alert" className="mb-5 flex items-start gap-3 rounded-lg border border-rose-400/20 bg-rose-400/[0.07] p-4">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-rose-300" />
          <div>
            <div className="text-sm font-semibold text-rose-200">Connection check failed</div>
            <p className="mt-1 text-sm leading-6 text-rose-100/65">{healthError}</p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(340px,.9fr)]">
        <section className="surface-card overflow-hidden rounded-xl" aria-labelledby="workspace-profile-title">
          <PanelHeader
            headingId="workspace-profile-title"
            icon={Building2}
            eyebrow="Workspace profile"
            title="Organisation"
            description="A local label for this browser. It is not sent to the Registry or stored on the server."
          />
          <div className="p-5">
            <label htmlFor="organisation-name" className="mb-2 block text-xs font-medium text-slate-300">
              Organisation name
            </label>
            <input
              id="organisation-name"
              value={organisationName}
              onChange={(event) => {
                setOrganisationDraft(event.target.value);
                setSaveMessage(null);
                setProfileError(null);
              }}
              maxLength={100}
              autoComplete="organization"
              placeholder="e.g. SentinelProof Demo"
              className="focus-ring h-11 w-full rounded-md border border-white/[0.08] bg-black/20 px-3 text-sm text-slate-100 placeholder:text-slate-600"
            />
            <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-slate-600">
              <span>Stored only in this browser</span>
              <span>{organisationName.length}/100</span>
            </div>
            {currentProfileError ? <p className="mt-3 text-xs text-rose-300" role="alert">{currentProfileError}</p> : null}
            {saveMessage ? <p className="mt-3 text-xs text-emerald-300" role="status">{saveMessage}</p> : null}
            <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/[0.055] pt-4">
              <p className="text-[11px] leading-5 text-slate-600">No keys, credentials, or secrets are stored here.</p>
              <button
                type="button"
                onClick={saveOrganisation}
                disabled={!hasUnsavedName || storageUnavailable}
                className="focus-ring inline-flex h-9 shrink-0 items-center gap-2 rounded-md border border-white/[0.08] bg-white/[0.04] px-3 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {saveMessage ? <Check className="size-3.5 text-emerald-300" /> : <Save className="size-3.5" />}
                Save name
              </button>
            </div>
          </div>
        </section>

        <section className="surface-card overflow-hidden rounded-xl" aria-labelledby="infrastructure-title">
          <PanelHeader
            headingId="infrastructure-title"
            icon={Network}
            eyebrow="Backend configuration"
            title="Registry & network"
            description="These values are provided by the server and are not editable in the browser."
          />
          <div className="divide-y divide-white/[0.045]">
            <div className="p-5">
              <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-400">
                <Server className="size-3.5 text-slate-500" />
                Registry URL
              </div>
              <div className="break-all rounded-md border border-white/[0.055] bg-black/15 px-3 py-2.5 font-mono text-xs text-slate-300">
                {health?.registry.url || (checking ? "Checking backend configuration…" : "Unavailable")}
              </div>
              <p className="mt-2 text-[11px] leading-5 text-slate-600">Configured on the server with REGISTRY_URL.</p>
            </div>
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <ConfigValue
                label="Network"
                value={health?.chain.name ?? (checking ? "Checking…" : "Unavailable")}
                icon={Network}
              />
              <ConfigValue
                label="Expected chain ID"
                value={health?.chain.expectedChainId === undefined ? "—" : String(health.chain.expectedChainId)}
                icon={Hash}
              />
              <ConfigValue
                label="Live chain ID"
                value={health?.chain.chainId === undefined ? "Not connected" : String(health.chain.chainId)}
                icon={ShieldCheck}
              />
              <ConfigValue
                label="Current block"
                value={health?.chain.blockNumber === undefined ? "Not connected" : health.chain.blockNumber.toLocaleString()}
                icon={Clock3}
              />
            </div>
          </div>
        </section>

        <section className="surface-card overflow-hidden rounded-xl xl:col-span-2" aria-labelledby="connection-status-title">
          <div className="flex flex-col gap-3 border-b border-white/[0.055] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-300/75">Live check</div>
              <h2 id="connection-status-title" className="text-sm font-semibold text-slate-200">Service connection</h2>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-600">
              {checkedAt ? (
                <>
                  <Clock3 className="size-3.5" />
                  Last checked {formatCheckedAt(checkedAt)}
                </>
              ) : checking ? (
                <>
                  <LoaderCircle className="size-3.5 animate-spin" />
                  Checking services…
                </>
              ) : (
                "No connection check completed"
              )}
            </div>
          </div>
          <div className="grid divide-y divide-white/[0.045] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <ServiceStatus
              label="Compellio Registry"
              ok={registryOk}
              value={registryOk === undefined ? "Waiting for check" : registryOk ? "Reachable" : health?.registry.message ?? "Unavailable"}
            />
            <ServiceStatus
              label="Blockchain"
              ok={chainOk}
              value={chainOk === undefined
                ? "Waiting for check"
                : chainOk
                  ? `Chain ${health?.chain.chainId} · block ${health?.chain.blockNumber?.toLocaleString()}`
                  : health?.chain.message ?? "Unavailable"}
            />
            <ServiceStatus
              label="Registration queue"
              ok={health ? health.queueDepth === 0 : undefined}
              value={health ? health.queueDepth === 0 ? "Idle" : `${health.queueDepth} waiting` : "Waiting for check"}
            />
          </div>
          <div className="border-t border-white/[0.055] px-5 py-3 text-[11px] leading-5 text-slate-600">
            Connection tests use the application&apos;s <code className="rounded bg-white/[0.04] px-1 py-0.5 text-slate-400">/api/health</code> endpoint. The browser never connects directly to the Registry.
          </div>
        </section>
      </div>
    </>
  );
}

function PanelHeader({
  headingId,
  icon: Icon,
  eyebrow,
  title,
  description,
}: {
  headingId: string;
  icon: typeof Building2;
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="flex items-start gap-3 border-b border-white/[0.055] px-5 py-4">
      <div className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/[0.07] bg-white/[0.035] text-emerald-300">
        <Icon className="size-4" />
      </div>
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-300/75">{eyebrow}</div>
        <h2 id={headingId} className="mt-1 text-sm font-semibold text-slate-200">{title}</h2>
        <p className="mt-1 text-xs leading-5 text-slate-500">{description}</p>
      </div>
    </div>
  );
}

function ConfigValue({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: typeof Network;
}) {
  return (
    <div className="min-w-0">
      <div className="mb-2 flex items-center gap-2 text-[11px] font-medium text-slate-500">
        <Icon className="size-3.5" />
        {label}
      </div>
      <div className="truncate text-sm font-medium text-slate-200" title={value}>{value}</div>
    </div>
  );
}

function ServiceStatus({ label, ok, value }: { label: string; ok: boolean | undefined; value: string }) {
  return (
    <div className="flex min-h-[78px] items-center justify-between gap-3 px-5 py-4">
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-400">{label}</div>
        <div className={`mt-1 truncate text-xs ${ok === false ? "text-rose-300" : ok ? "text-slate-300" : "text-slate-600"}`} title={value}>
          {value}
        </div>
      </div>
      <span
        className={`size-2 shrink-0 rounded-full ${
          ok === undefined ? "bg-slate-600" : ok ? "bg-emerald-400" : "bg-rose-400"
        }`}
        aria-label={ok === undefined ? "Not checked" : ok ? "Connected" : "Unavailable"}
      />
    </div>
  );
}
