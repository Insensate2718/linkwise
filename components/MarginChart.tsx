"use client";

import { Suspense, lazy, useEffect, useRef, useState } from "react";
import type { SweepPoint } from "@/lib/linkbudget";
import { fmt } from "./format";

// Recharts is the largest dependency. Load it only when the chart is about to scroll into view,
// so it doesn't compete with the first render of the calculator.
const ChartBody = lazy(() => import("./MarginChartBody"));
const CHART_HEIGHT = 260;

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

  const holder = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = holder.current;
    if (near || !el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  const placeholder = <div style={{ height: CHART_HEIGHT }} className="rounded-md bg-surface-2/60" />;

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
      <div ref={holder} role="img" aria-label={`Line chart of link margin from 0 to 90 degrees elevation. ${summary}.`}>
        {near ? (
          <Suspense fallback={placeholder}>
            <ChartBody
              sweep={sweep}
              elevationDeg={elevationDeg}
              currentMarginDb={currentMarginDb}
              targetMarginDb={targetMarginDb}
              minElevTarget={minElevTarget}
            />
          </Suspense>
        ) : (
          placeholder
        )}
      </div>
      <p className="mt-1 text-xs text-muted">
        Dot: current elevation ({fmt(elevationDeg, 0)}°). Same orbit and radios, spherical Earth.
      </p>
    </section>
  );
}
