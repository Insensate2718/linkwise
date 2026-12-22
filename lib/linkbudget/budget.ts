import { FSPL_CONST_DB, K_DB } from "./constants";
import { slantRangeKm } from "./geometry";
import type { BudgetLine, LinkInputs, LinkResult, LinkStatus } from "./types";

const log10 = Math.log10;

/** Free-space path loss, d in km, f in MHz. */
export function fsplDb(distanceKm: number, freqMHz: number): number {
  return 20 * log10(distanceKm) + 20 * log10(freqMHz) + FSPL_CONST_DB;
}

export function linkStatus(marginDb: number, targetMarginDb: number): LinkStatus {
  if (marginDb >= targetMarginDb) return "closes";
  if (marginDb >= 0) return "marginal";
  return "fails";
}

/** Full link budget (spec §4.3). Inputs are assumed valid; parse them at the boundary. */
export function computeLink(i: LinkInputs): LinkResult {
  const d = slantRangeKm(i.altitudeKm, i.elevationDeg);
  const fspl = fsplDb(d, i.freqMHz);
  const pt = 10 * log10(i.txPowerW);
  const eirp = pt - i.txLineLossDb + i.txAntennaGainDbi;
  const totalLoss = fspl + i.atmLossDb + i.polLossDb + i.pointingLossDb;
  const pIso = eirp - totalLoss;
  const tsysDb = 10 * log10(i.systemNoiseTempK);
  const gOverT = i.rxAntennaGainDbi - i.rxLineLossDb - tsysDb;
  const cn0 = eirp - totalLoss + gOverT - K_DB;
  const rxPowerDbw = pIso + i.rxAntennaGainDbi - i.rxLineLossDb;
  const rateDb = 10 * log10(i.dataRateBps);
  const ebN0 = cn0 - rateDb;
  const margin = ebN0 - i.requiredEbN0Db - i.implementationLossDb;

  const lines: BudgetLine[] = [
    { label: "Transmit power", value: pt, unit: "dBW", sign: "+" },
    { label: "Transmit line loss", value: i.txLineLossDb, unit: "dB", sign: "-" },
    { label: "Transmit antenna gain", value: i.txAntennaGainDbi, unit: "dBi", sign: "+" },
    { label: "EIRP", value: eirp, unit: "dBW", sign: "=" },
    { label: "Free-space path loss", value: fspl, unit: "dB", sign: "-" },
    { label: "Atmospheric + ionospheric loss", value: i.atmLossDb, unit: "dB", sign: "-" },
    { label: "Polarisation loss", value: i.polLossDb, unit: "dB", sign: "-" },
    { label: "Pointing loss", value: i.pointingLossDb, unit: "dB", sign: "-" },
    { label: "Received isotropic power", value: pIso, unit: "dBW", sign: "=" },
    { label: "Receive antenna gain", value: i.rxAntennaGainDbi, unit: "dBi", sign: "+" },
    { label: "Receive line loss", value: i.rxLineLossDb, unit: "dB", sign: "-" },
    { label: "System noise temperature", value: tsysDb, unit: "dBK", sign: "-" },
    { label: "Receive G/T", value: gOverT, unit: "dB/K", sign: "=" },
    { label: "Boltzmann constant (−k)", value: -K_DB, unit: "dBW/K/Hz", sign: "+" },
    { label: "C/N0", value: cn0, unit: "dB-Hz", sign: "=" },
    { label: "Data rate", value: rateDb, unit: "dB-bit/s", sign: "-" },
    { label: "Eb/N0", value: ebN0, unit: "dB", sign: "=" },
    { label: "Required Eb/N0", value: i.requiredEbN0Db, unit: "dB", sign: "-" },
    { label: "Implementation loss", value: i.implementationLossDb, unit: "dB", sign: "-" },
    { label: "Link margin", value: margin, unit: "dB", sign: "=" },
  ];

  return {
    slantRangeKm: d,
    fsplDb: fspl,
    txPowerDbw: pt,
    eirpDbw: eirp,
    totalLossDb: totalLoss,
    pIsoDbw: pIso,
    gOverTDbK: gOverT,
    cn0DbHz: cn0,
    rxPowerDbw,
    rxPowerDbm: rxPowerDbw + 30,
    ebN0Db: ebN0,
    marginDb: margin,
    status: linkStatus(margin, i.targetMarginDb),
    lines,
  };
}

export interface SweepPoint {
  elevationDeg: number;
  marginDb: number;
  slantRangeKm: number;
}

/** Margin across elevation 0–90° (90 always included). */
export function sweepElevation(inputs: LinkInputs, step = 1): SweepPoint[] {
  if (!(step > 0)) throw new RangeError("step must be > 0");
  const points: SweepPoint[] = [];
  const n = Math.floor(90 / step + 1e-9);
  for (let k = 0; k <= n; k++) points.push(pointAt(inputs, Math.min(90, k * step)));
  if (points[points.length - 1].elevationDeg < 90) points.push(pointAt(inputs, 90));
  return points;
}

function pointAt(inputs: LinkInputs, elevationDeg: number): SweepPoint {
  const r = computeLink({ ...inputs, elevationDeg });
  return { elevationDeg, marginDb: r.marginDb, slantRangeKm: r.slantRangeKm };
}

function marginAt(inputs: LinkInputs, elevationDeg: number): number {
  return computeLink({ ...inputs, elevationDeg }).marginDb;
}

/**
 * Lowest elevation (0.1° resolution, rounded up) where margin ≥ marginDb,
 * or null if it is not reached even at 90°.
 */
export function minElevationForMargin(inputs: LinkInputs, marginDb: number): number | null {
  if (marginAt(inputs, 0) >= marginDb) return 0;
  if (marginAt(inputs, 90) < marginDb) return null;
  let lo = 0;
  let hi = 90;
  for (let e = 1; e <= 90; e++) {
    if (marginAt(inputs, e) >= marginDb) {
      lo = e - 1;
      hi = e;
      break;
    }
  }
  while (hi - lo > 1e-6) {
    const mid = (lo + hi) / 2;
    if (marginAt(inputs, mid) >= marginDb) hi = mid;
    else lo = mid;
  }
  // Smallest 0.1° grid point that still meets the margin.
  let e = Math.min(90, Math.ceil(hi * 10 - 1e-9) / 10);
  const lower = Math.round((e - 0.1) * 10) / 10;
  if (lower >= 0 && marginAt(inputs, lower) >= marginDb) e = lower;
  if (marginAt(inputs, e) < marginDb) e = Math.min(90, Math.round((e + 0.1) * 10) / 10);
  return e;
}

export type SensitivityLever =
  | "txPower"
  | "txGain"
  | "rxGain"
  | "dataRate"
  | "noiseTemp"
  | "txLineLoss"
  | "rxLineLoss"
  | "pointingLoss";

export interface SensitivityItem {
  lever: SensitivityLever;
  label: string;
  change: Partial<LinkInputs>;
  newMarginDb: number;
  deltaDb: number;
}

/** Margin gained by each realistic single change (spec §4.5). */
export function sensitivity(inputs: LinkInputs): SensitivityItem[] {
  const base = computeLink(inputs).marginDb;
  const levers: { lever: SensitivityLever; label: string; change: Partial<LinkInputs> }[] = [
    { lever: "txPower", label: "Transmit power ×2", change: { txPowerW: inputs.txPowerW * 2 } },
    { lever: "txGain", label: "Tx antenna gain +3 dB", change: { txAntennaGainDbi: inputs.txAntennaGainDbi + 3 } },
    { lever: "rxGain", label: "Rx antenna gain +3 dB", change: { rxAntennaGainDbi: inputs.rxAntennaGainDbi + 3 } },
    { lever: "dataRate", label: "Data rate ÷2", change: { dataRateBps: inputs.dataRateBps / 2 } },
    { lever: "noiseTemp", label: "System noise temp ÷2", change: { systemNoiseTempK: inputs.systemNoiseTempK / 2 } },
    { lever: "txLineLoss", label: "Tx line loss −1 dB", change: { txLineLossDb: Math.max(0, inputs.txLineLossDb - 1) } },
    { lever: "rxLineLoss", label: "Rx line loss −1 dB", change: { rxLineLossDb: Math.max(0, inputs.rxLineLossDb - 1) } },
    { lever: "pointingLoss", label: "Pointing loss −1 dB", change: { pointingLossDb: Math.max(0, inputs.pointingLossDb - 1) } },
  ];
  return levers.map(({ lever, label, change }) => {
    const m = computeLink({ ...inputs, ...change }).marginDb;
    return { lever, label, change, newMarginDb: m, deltaDb: m - base };
  });
}
