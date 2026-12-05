import {
  CheckCircle2,
  CircleAlert,
  Clock3,
  LoaderCircle,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import type { Outcome, RegistrationStatus } from "@/lib/types";

type StatusValue = Outcome | RegistrationStatus;

const CONFIG: Record<StatusValue, { label: string; classes: string; icon: typeof CheckCircle2 }> = {
  verified: { label: "Verified", classes: "border-emerald-400/20 bg-emerald-400/10 text-emerald-300", icon: CheckCircle2 },
  registered: { label: "Registered", classes: "border-emerald-400/20 bg-emerald-400/10 text-emerald-300", icon: CheckCircle2 },
  mismatch: { label: "Integrity mismatch", classes: "border-rose-400/20 bg-rose-400/10 text-rose-300", icon: ShieldAlert },
  proof_failed: { label: "Proof failed", classes: "border-rose-400/20 bg-rose-400/10 text-rose-300", icon: XCircle },
  failed: { label: "Failed", classes: "border-rose-400/20 bg-rose-400/10 text-rose-300", icon: XCircle },
  pending: { label: "Pending", classes: "border-amber-300/20 bg-amber-300/10 text-amber-200", icon: Clock3 },
  registry_unavailable: { label: "Registry unavailable", classes: "border-amber-300/20 bg-amber-300/10 text-amber-200", icon: CircleAlert },
  not_registered: { label: "Not registered", classes: "border-slate-400/20 bg-slate-400/10 text-slate-300", icon: CircleAlert },
  error: { label: "Verification error", classes: "border-rose-400/20 bg-rose-400/10 text-rose-300", icon: CircleAlert },
};

export function StatusBadge({ status, spinning = false }: { status: StatusValue; spinning?: boolean }) {
  const config = CONFIG[status];
  const Icon = spinning ? LoaderCircle : config.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${config.classes}`}>
      <Icon className={`size-3.5 ${spinning ? "animate-spin" : ""}`} aria-hidden="true" />
      {config.label}
    </span>
  );
}
