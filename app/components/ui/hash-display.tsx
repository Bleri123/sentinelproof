import { CopyButton } from "./copy-button";

export function shortenHash(hash: string) {
  if (hash.length <= 18) return hash;
  return `${hash.slice(0, 10)}•••${hash.slice(-8)}`;
}

export function HashDisplay({
  value,
  label,
  size = "md",
}: {
  value?: string;
  label?: string;
  size?: "sm" | "md";
}) {
  if (!value) {
    return (
      <div className="text-sm text-slate-500">
        {label ? <span className="mb-1.5 block text-xs font-medium text-slate-400">{label}</span> : null}
        Not available
      </div>
    );
  }

  return (
    <div className="min-w-0">
      {label ? <div className="mb-1.5 text-xs font-medium text-slate-400">{label}</div> : null}
      <div className="flex min-w-0 items-center gap-2">
        <code
          title={value}
          className={`min-w-0 truncate rounded-md border border-white/[0.06] bg-black/20 px-2.5 font-mono text-slate-300 ${size === "sm" ? "h-8 py-1.5 text-xs" : "h-9 py-2 text-sm"}`}
        >
          {shortenHash(value)}
        </code>
        <CopyButton value={value} className="shrink-0" />
      </div>
    </div>
  );
}
