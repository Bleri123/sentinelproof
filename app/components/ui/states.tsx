import { AlertTriangle, Inbox, LoaderCircle, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-56 flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.09] bg-white/[0.015] px-6 text-center">
      <div className="mb-4 grid size-11 place-items-center rounded-full border border-white/[0.08] bg-white/[0.035] text-slate-400">
        <Inbox className="size-5" />
      </div>
      <h3 className="text-sm font-semibold text-slate-200">{title}</h3>
      <p className="mt-1 max-w-sm text-sm leading-6 text-slate-500">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({
  title = "Unable to load",
  message,
  retry,
}: {
  title?: string;
  message: string;
  retry?: () => void;
}) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-lg border border-rose-400/20 bg-rose-400/[0.07] p-4">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-300" />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-rose-200">{title}</div>
        <p className="mt-1 text-sm leading-6 text-rose-100/65">{message}</p>
      </div>
      {retry ? (
        <button type="button" onClick={retry} className="focus-ring inline-flex size-8 shrink-0 items-center justify-center rounded-md text-rose-200 transition hover:bg-rose-400/10" aria-label="Retry">
          <RefreshCw className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

export function LoadingState({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-slate-400" role="status">
      <LoaderCircle className="size-4 animate-spin" />
      {label}
    </div>
  );
}
