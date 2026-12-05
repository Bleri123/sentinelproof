export function HashDiff({
  left,
  right,
  leftLabel = "Local file",
  rightLabel = "Registered record",
}: {
  left: string;
  right: string;
  leftLabel?: string;
  rightLabel?: string;
}) {
  const length = Math.max(left.length, right.length);
  const leftChars = Array.from({ length }, (_, i) => left[i] ?? "");
  const rightChars = Array.from({ length }, (_, i) => right[i] ?? "");

  function render(chars: string[], reference: string) {
    return (
      <code className="break-all font-mono text-xs leading-6 text-slate-300 sm:text-sm">
        {chars.map((character, index) => (
          <span key={index} className={character && character !== reference[index] ? "hash-character-mismatch" : ""}>
            {character}
          </span>
        ))}
      </code>
    );
  }

  return (
    <div className="grid gap-3 rounded-lg border border-white/[0.06] bg-black/20 p-3">
      <div>
        <div className="mb-1 text-[11px] font-medium uppercase tracking-[0.16em] text-slate-500">{leftLabel}</div>
        {render(leftChars, right)}
      </div>
      <div>
        <div className="mb-1 text-[11px] font-medium uppercase tracking-[0.16em] text-slate-500">{rightLabel}</div>
        {render(rightChars, left)}
      </div>
    </div>
  );
}
