"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Boxes,
  ChevronRight,
  CircleGauge,
  CloudCog,
  Menu,
  Network,
  SearchCheck,
  Settings,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { Health } from "@/lib/types";

const NAV_ITEMS = [
  { label: "Overview", href: "/", icon: CircleGauge },
  { label: "Asset registry", href: "/assets", icon: Boxes },
  { label: "Register", href: "/register", icon: Upload },
  { label: "Verify", href: "/verify", icon: SearchCheck },
  { label: "Activity", href: "/activity", icon: Activity },
  { label: "Settings", href: "/settings", icon: Settings },
];

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="focus-ring flex items-center gap-3 rounded-lg" aria-label="SentinelProof overview">
      <div className="relative grid size-9 shrink-0 place-items-center rounded-lg border border-emerald-400/25 bg-emerald-400/[0.09] text-emerald-300">
        <ShieldCheck className="size-5" />
        <span className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full border-2 border-[#0d1117] bg-emerald-400" />
      </div>
      {!compact ? (
        <div>
          <div className="text-[15px] font-semibold tracking-tight text-slate-100">SentinelProof</div>
          <div className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.16em] text-slate-500">Integrity system</div>
        </div>
      ) : null}
    </Link>
  );
}

function SidebarContent({
  onNavigate,
  health,
  checking,
}: {
  onNavigate?: () => void;
  health: Health | null;
  checking: boolean;
}) {
  const pathname = usePathname();
  const chainStatus = checking || !health
    ? "Checking..."
    : health.chain.ok
      ? `${health.chain.name ?? "Anvil"} · ${health.chain.chainId ?? health.chain.expectedChainId ?? 31337}`
      : "Chain unavailable";
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[72px] items-center border-b border-white/[0.055] px-5">
        <Brand />
      </div>
      <nav className="flex-1 px-3 py-5" aria-label="Primary navigation">
        <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.17em] text-slate-600">Workspace</div>
        <div className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={`focus-ring group flex h-10 items-center gap-3 rounded-md px-3 text-sm transition ${
                  active
                    ? "border border-emerald-400/10 bg-emerald-400/[0.08] text-emerald-200"
                    : "border border-transparent text-slate-400 hover:border-white/[0.055] hover:bg-white/[0.025] hover:text-slate-200"
                }`}
              >
                <Icon className={`size-4 ${active ? "text-emerald-300" : "text-slate-500 group-hover:text-slate-300"}`} />
                <span className="flex-1">{item.label}</span>
                {active ? <ChevronRight className="size-3.5 text-emerald-300/70" /> : null}
              </Link>
            );
          })}
        </div>
      </nav>
      <div className="border-t border-white/[0.055] p-3">
        <div className="rounded-lg border border-white/[0.055] bg-white/[0.018] p-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
            <Network className="size-3.5 text-slate-500" />
            Local network
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>{chainStatus}</span>
            <span
              className={`size-1.5 rounded-full ${checking || !health ? "bg-slate-500" : health.chain.ok ? "bg-emerald-400" : "bg-amber-400"}`}
              aria-label={checking || !health ? "Checking chain status" : health.chain.ok ? "Local network reachable" : "Chain unavailable"}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function TopBar({
  onMenu,
  onCheckHealth,
  health,
  checking,
}: {
  onMenu: () => void;
  onCheckHealth: () => void;
  health: Health | null;
  checking: boolean;
}) {
  const pathname = usePathname();
  const active = NAV_ITEMS.find((item) => item.href === "/" ? pathname === "/" : pathname.startsWith(item.href));
  const registryOk = health?.registry.ok;
  const chainOk = health?.chain.ok;
  const statusLabel = checking
    ? "Checking services"
    : registryOk && chainOk
      ? "All systems operational"
      : !registryOk && !chainOk
        ? "Registry and chain unavailable"
        : !registryOk
          ? "Registry unavailable"
          : "Chain unavailable";
  const compactStatusLabel = checking
    ? "Checking..."
    : registryOk && chainOk
      ? "Operational"
      : !registryOk && !chainOk
        ? "Both unavailable"
        : !registryOk
          ? "Registry down"
          : "Chain down";
  const statusDescription = health
    ? `Registry ${registryOk ? "available" : "unavailable"}; chain ${chainOk ? "connected" : "unavailable"}.`
    : "Checking registry and chain status.";

  return (
    <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between border-b border-white/[0.055] bg-[#080b10]/90 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onMenu} className="focus-ring grid size-9 place-items-center rounded-md border border-white/[0.07] text-slate-400 hover:bg-white/[0.04] hover:text-slate-200 lg:hidden" aria-label="Open navigation">
          <Menu className="size-5" />
        </button>
        <div>
          <div className="text-sm font-semibold text-slate-200">{active?.label ?? "SentinelProof"}</div>
          <div className="mt-0.5 hidden text-[11px] text-slate-600 sm:block">ZeroTrust workspace</div>
        </div>
      </div>
      <button
        type="button"
        onClick={onCheckHealth}
        className="focus-ring flex h-10 items-center gap-2.5 rounded-md border border-white/[0.065] bg-white/[0.025] px-2.5 transition hover:bg-white/[0.045] sm:px-3"
        title={`${statusDescription} Select to check again.`}
        aria-label={`Service status: ${statusDescription} Select to check again.`}
      >
        <span className="relative flex size-2">
          {!checking ? (
            <>
              <span className={`absolute inline-flex size-full rounded-full opacity-50 ${registryOk && chainOk ? "animate-ping bg-emerald-400" : "bg-amber-400"}`} />
              <span className={`relative inline-flex size-2 rounded-full ${registryOk && chainOk ? "bg-emerald-400" : "bg-amber-400"}`} />
            </>
          ) : (
            <span className="relative inline-flex size-2 animate-pulse rounded-full bg-slate-500" />
          )}
        </span>
        <span className="max-w-[6rem] truncate text-[10px] font-medium text-slate-300 sm:hidden">
          {compactStatusLabel}
        </span>
        <div className="hidden text-left sm:block">
          <div className="text-xs font-medium text-slate-300">
            {statusLabel}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-600">
            {health ? `${health.queueDepth} queued` : "Registry status"}
          </div>
        </div>
        <CloudCog className="size-4 text-slate-500 sm:hidden" />
      </button>
    </header>
  );
}

async function requestHealth(): Promise<Health> {
  try {
    const response = await fetch("/api/health", { cache: "no-store" });
    return await response.json();
  } catch {
    return {
      registry: { ok: false, url: "http://localhost:8080", message: "Registry unavailable" },
      chain: { ok: false, message: "Chain unavailable" },
      queueDepth: 0,
    };
  }
}

export function AppShell({ children }: { children: ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [checking, setChecking] = useState(true);

  async function checkHealth() {
    setChecking(true);
    setHealth(await requestHealth());
    setChecking(false);
  }

  useEffect(() => {
    let active = true;
    void requestHealth().then((nextHealth) => {
      if (!active) return;
      setHealth(nextHealth);
      setChecking(false);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#080b10]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[232px] border-r border-white/[0.055] bg-[#0d1117] lg:block">
        <SidebarContent health={health} checking={checking} />
      </aside>
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />
          <aside className="absolute inset-y-0 left-0 w-[280px] border-r border-white/[0.07] bg-[#0d1117] shadow-2xl">
            <button type="button" onClick={() => setMobileOpen(false)} className="focus-ring absolute right-3 top-4 z-10 grid size-8 place-items-center rounded-md text-slate-500 hover:bg-white/[0.05] hover:text-slate-200" aria-label="Close navigation">
              <X className="size-4" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} health={health} checking={checking} />
          </aside>
        </div>
      ) : null}
      <div className="lg:pl-[232px]">
        <TopBar onMenu={() => setMobileOpen(true)} onCheckHealth={checkHealth} health={health} checking={checking} />
        <main className="relative min-h-[calc(100vh-72px)]">
          <div className="noise-grid pointer-events-none absolute inset-0 -z-0 h-80" />
          <div className="relative z-10 mx-auto w-full max-w-[1480px] px-4 py-7 sm:px-6 sm:py-8 lg:px-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
