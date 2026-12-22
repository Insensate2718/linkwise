import type { SensitivityItem } from "@/lib/linkbudget";
import { fmt, fmtSigned } from "./format";

export default function SensitivityBars({ items }: { items: SensitivityItem[] }) {
  const sorted = [...items].sort((a, b) => b.deltaDb - a.deltaDb);
  const max = Math.max(0.01, ...sorted.map((i) => Math.abs(i.deltaDb)));
  return (
    <section aria-labelledby="sens-title" className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <h2 id="sens-title" className="text-sm font-semibold">
        What each change buys you
      </h2>
      <p className="mt-0.5 mb-3 text-xs text-muted">Margin gained by one change at a time, from the current inputs.</p>
      <ul className="flex flex-col gap-2">
        {sorted.map((i) => (
          <li
            key={i.lever}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[minmax(0,10rem)_1fr_auto]"
          >
            <span className="truncate" title={i.label}>
              {i.label}
            </span>
            <span className="order-last col-span-2 h-2.5 rounded-full bg-surface-2 sm:order-none sm:col-span-1" aria-hidden="true">
              <span
                className={`block h-full rounded-full ${i.deltaDb > 0 ? "bg-accent" : "bg-line"}`}
                style={{ width: `${(Math.abs(i.deltaDb) / max) * 100}%` }}
              />
            </span>
            <span className="num w-28 text-right text-xs">
              <span className="font-semibold">{fmtSigned(i.deltaDb)} dB</span>
              <span className="text-muted"> → {fmt(i.newMarginDb, 1)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
