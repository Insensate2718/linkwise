"use client";

import { use } from "react";
import { browser } from "react-dom";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SweepPoint } from "@/lib/linkbudget";
import { fmt } from "./format";

export interface ChartBodyProps {
  sweep: SweepPoint[];
  elevationDeg: number;
  currentMarginDb: number;
  targetMarginDb: number;
  minElevTarget: number | null;
}

/**
 * The Recharts chart. It is loaded lazily by MarginChart (Recharts is the largest part of the
 * bundle) and renders in the browser only: it measures its container and generates random ids.
 */
export default function ChartBody({ sweep, elevationDeg, currentMarginDb, targetMarginDb, minElevTarget }: ChartBodyProps) {
  use(browser("Recharts measures the container and generates random ids."));
  return (
    <LineChart
      responsive
      data={sweep}
      style={{ width: "100%", height: 260 }}
      margin={{ top: 8, right: 12, bottom: 4, left: -8 }}
    >
      <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
      <XAxis
        dataKey="elevationDeg"
        type="number"
        domain={[0, 90]}
        ticks={[0, 10, 20, 30, 45, 60, 75, 90]}
        tick={{ fill: "var(--muted)", fontSize: 12 }}
        stroke="var(--line)"
        unit="°"
      />
      <YAxis
        tick={{ fill: "var(--muted)", fontSize: 12 }}
        stroke="var(--line)"
        width={48}
        tickFormatter={(v: number) => fmt(v, 0)}
      />
      <Tooltip
        formatter={(v) => [`${fmt(Number(v))} dB`, "Margin"]}
        labelFormatter={(e) => `Elevation ${e}°`}
        contentStyle={{
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: 6,
          fontSize: 12,
          color: "var(--fg)",
        }}
      />
      <ReferenceLine
        y={0}
        stroke="var(--bad)"
        strokeDasharray="4 4"
        label={{ value: "0 dB", position: "insideBottomRight", fill: "var(--bad)", fontSize: 11 }}
      />
      <ReferenceLine
        y={targetMarginDb}
        stroke="var(--warn)"
        strokeDasharray="4 4"
        label={{ value: `target ${fmt(targetMarginDb, 1)} dB`, position: "insideTopRight", fill: "var(--warn)", fontSize: 11 }}
      />
      {minElevTarget !== null && minElevTarget > 0 && (
        <ReferenceLine x={minElevTarget} stroke="var(--good)" strokeDasharray="2 3" />
      )}
      <Line
        type="monotone"
        dataKey="marginDb"
        stroke="var(--chart-line)"
        strokeWidth={2.25}
        dot={false}
        isAnimationActive={false}
      />
      <ReferenceDot
        x={elevationDeg}
        y={currentMarginDb}
        r={5}
        fill="var(--chart-line)"
        stroke="var(--surface)"
        strokeWidth={2}
      />
    </LineChart>
  );
}
