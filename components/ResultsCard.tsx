import { STATUS_LABEL, type LinkResult, type LinkStatus } from "@/lib/linkbudget";
import { fmt } from "./format";

const STATUS_STYLE: Record<LinkStatus, string> = {
  closes: "bg-good/15 text-good border-good/40",
  marginal: "bg-warn/15 text-warn border-warn/40",
  fails: "bg-bad/15 text-bad border-bad/40",
};

const MARGIN_COLOR: Record<LinkStatus, string> = {
  closes: "text-good",
  marginal: "text-warn",
  fails: "text-bad",
};

interface Props {
  result: LinkResult;
  targetMarginDb: number;
  elevationDeg: number;
  stale: boolean;
}

export default function ResultsCard({ result: r, targetMarginDb, elevationDeg, stale }: Props) {
  const stats: [string, string, string][] = [
    ["C/N0", fmt(r.cn0DbHz), "dB-Hz"],
    ["Eb/N0", fmt(r.ebN0Db), "dB"],
    ["Received power", fmt(r.rxPowerDbm), "dBm"],
    ["Slant range", fmt(r.slantRangeKm, 1), "km"],
    ["Path loss", fmt(r.fsplDb), "dB"],
    ["G/T", fmt(r.gOverTDbK), "dB/K"],
  ];

  return (
    <section aria-labelledby="results-title" className="rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-end justify-between gap-4 p-4 sm:p-5">
        <div>
          <h2 id="results-title" className="text-sm font-semibold text-muted">
            Link margin at {fmt(elevationDeg, 0)}° elevation
          </h2>
          <p className={`num mt-1 text-5xl font-semibold tracking-tight ${MARGIN_COLOR[r.status]}`}>
            {fmt(r.marginDb)}
            <span className="ml-1.5 text-2xl font-medium text-muted">dB</span>
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <span
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold ${STATUS_STYLE[r.status]}`}
          >
            <span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" />
            {STATUS_LABEL[r.status]}
          </span>
          <span className="num text-xs text-muted">target {fmt(targetMarginDb, 1)} dB</span>
        </div>
      </div>

      {stale && (
        <p role="status" className="mx-4 mb-3 rounded-md border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn sm:mx-5">
          Some inputs are invalid. Showing the last valid result.
        </p>
      )}

      <dl className="grid grid-cols-2 gap-px border-y border-line bg-line sm:grid-cols-3">
        {stats.map(([label, value, unit]) => (
          <div key={label} className="bg-surface px-4 py-3 sm:px-5">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="num mt-0.5 text-lg font-semibold">
              {value} <span className="text-xs font-normal text-muted">{unit}</span>
            </dd>
          </div>
        ))}
      </dl>

      <details open className="group">
        <summary className="flex cursor-pointer items-center justify-between px-4 py-3 text-sm font-semibold select-none sm:px-5">
          Line-by-line budget
          <span className="text-xs font-normal text-muted group-open:hidden">Show</span>
          <span className="hidden text-xs font-normal text-muted group-open:inline">Hide</span>
        </summary>
        <div className="overflow-x-auto border-t border-line">
          <table className="num w-full text-sm">
            <caption className="sr-only">Link budget, line by line</caption>
            <thead>
              <tr className="text-xs text-muted">
                <th scope="col" className="w-8 py-2 pl-4 text-left font-medium sm:pl-5">
                  <span className="sr-only">Sign</span>
                </th>
                <th scope="col" className="py-2 text-left font-medium">Term</th>
                <th scope="col" className="py-2 text-right font-medium">Value</th>
                <th scope="col" className="py-2 pr-4 pl-2 text-left font-medium sm:pr-5">Unit</th>
              </tr>
            </thead>
            <tbody>
              {r.lines.map((l) => {
                const total = l.sign === "=";
                return (
                  <tr
                    key={l.label}
                    className={total ? "border-y border-line bg-surface-2 font-semibold" : "text-fg"}
                  >
                    <td className={`py-1.5 pl-4 sm:pl-5 ${l.sign === "-" ? "text-bad" : l.sign === "+" ? "text-good" : "text-muted"}`}>
                      {l.sign === "-" ? "−" : l.sign}
                    </td>
                    <td className="py-1.5 pr-2">{l.label}</td>
                    <td className="py-1.5 text-right">{fmt(l.value)}</td>
                    <td className="py-1.5 pr-4 pl-2 text-xs text-muted sm:pr-5">{l.unit}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
