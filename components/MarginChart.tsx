"use client";

import { Suspense, use } from "react";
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

interface Props {
  sweep: SweepPoint[];
  elevationDeg: number;
  currentMarginDb: number;
  targetMarginDb: number;
  minElevTarget: number | null;
  minElevZero: number | null;
}

export default function MarginChart({
  sweep,
  elevationDeg,
  currentMarginDb,
  targetMarginDb,
  minElevTarget,
  minElevZero,
}: Props) {
  const summary =
    minElevTarget === null
      ? `Never reaches the ${fmt(targetMarginDb, 1)} dB target, even overhead`
      : minElevTarget === 0
        ? `Meets the ${fmt(targetMarginDb, 1)} dB target from the horizon up`
        : `Closes above ${fmt(minElevTarget, 1)}°`;

  return (
    <section aria-labelledby="chart-title" className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="chart-title" className="text-sm font-semibold">
          Margin across the pass
        </h2>
        <p className="num text-sm">
          <span className={minElevTarget === null ? "text-bad" : "text-good"}>{summary}</span>
          {minElevZero !== null && minElevZero !== minElevTarget && minElevZero > 0 && (
            <span className="text-muted"> · 0 dB at {fmt(minElevZero, 1)}°</span>
          )}
        </p>
      </div>
      <div role="img" aria-label={`Line chart of link margin from 0 to 90 degrees elevation. ${summary}.`}>
        <Suspense fallback={<div style={{ height: 260 }} className="rounded-md bg-surface-2/60" />}>
          <ChartBody
            sweep={sweep}
            elevationDeg={elevationDeg}
            currentMarginDb={currentMarginDb}
            targetMarginDb={targetMarginDb}
            minElevTarget={minElevTarget}
          />
        </Suspense>
      </div>
      <p className="mt-1 text-xs text-muted">
        Dot: current elevation ({fmt(elevationDeg, 0)}°). Same orbit and radios, spherical Earth.
      </p>
    </section>
  );
}

type BodyProps = Omit<Props, "minElevZero">;

/** Recharts measures its container and generates random ids, so it renders in the browser only. */
function ChartBody({ sweep, elevationDeg, currentMarginDb, targetMarginDb, minElevTarget }: BodyProps) {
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
