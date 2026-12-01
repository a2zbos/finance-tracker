"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCompactINR, formatINR } from "@/lib/money";

type Point = { label: string; value: number };

/** Single-series area with crosshair + tooltip. Thin 2px line, recessive grid. */
export function TrendArea({
  data,
  color = "var(--accent)",
  height = 180,
  id,
  name,
}: {
  data: Point[];
  color?: string;
  height?: number;
  id: string;
  name: string;
}) {
  return (
    <div style={{ height }} role="img" aria-label={`${name} chart`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={`g-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--fg-subtle)", fontSize: 11 }}
            interval="preserveStartEnd"
            minTickGap={28}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={48}
            tick={{ fill: "var(--fg-subtle)", fontSize: 11 }}
            tickFormatter={(v: number) => formatCompactINR(v)}
          />
          <Tooltip
            cursor={{ stroke: "var(--border-strong)", strokeWidth: 1 }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <div className="rounded-xl border border-border-strong bg-bg-elevated px-3 py-2 text-xs shadow-xl">
                  <div className="text-fg-muted">{label}</div>
                  <div className="num mt-0.5 text-sm font-semibold text-fg">{formatINR(payload[0].value as number)}</div>
                </div>
              ) : null
            }
          />
          <Area
            type="monotone"
            dataKey="value"
            name={name}
            stroke={color}
            strokeWidth={2}
            fill={`url(#g-${id})`}
            activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2, fill: color }}
            animationDuration={700}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
