"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DayCount } from "@/lib/overview";

// Colours from app/globals.css (--emerald, --coral, --amber, --muted)
const SERIES = [
  { key: "verified", name: "Verified", color: "#34d399" },
  { key: "mismatch", name: "Mismatch", color: "#fb7185" },
  { key: "proofFailed", name: "Proof failed", color: "#fbbf24" },
  { key: "other", name: "Other outcomes", color: "#8d9aa8" },
] as const;

const label = (date: string) =>
  new Intl.DateTimeFormat("en", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(date));

export function VerificationChart({ data }: { data: DayCount[] }) {
  return (
    <div className="h-56 w-full" role="img" aria-label="Verifications per day for the last 14 days, by outcome">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
          <CartesianGrid vertical={false} stroke="#202833" />
          <XAxis dataKey="date" tickFormatter={label} tick={{ fill: "#8d9aa8", fontSize: 11 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
          <YAxis allowDecimals={false} tick={{ fill: "#8d9aa8", fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.03)" }}
            labelFormatter={(d) => label(String(d))}
            contentStyle={{ background: "#111820", border: "1px solid #202833", borderRadius: 8, fontSize: 12 }}
            labelStyle={{ color: "#edf2f7" }}
          />
          <Legend itemSorter={(item) => SERIES.findIndex((s) => s.key === item.dataKey)} iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, color: "#8d9aa8" }} />
          {SERIES.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} stackId="outcomes" fill={s.color} maxBarSize={28} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
