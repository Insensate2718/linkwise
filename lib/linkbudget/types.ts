import { z } from "zod";
import { MODULATION_KEYS, requiredEbN0For } from "./modulation";

const num = (min: number, max: number, unit: string) =>
  z
    .number()
    .finite()
    .min(min, `must be at least ${min} ${unit}`.trim())
    .max(max, `must be at most ${max} ${unit}`.trim());

/** Full, validated link inputs (spec §4.2). */
export const LinkInputsSchema = z.object({
  direction: z.enum(["downlink", "uplink"]),
  altitudeKm: num(160, 2000, "km"),
  elevationDeg: num(0, 90, "deg"),
  freqMHz: num(30, 40000, "MHz"),
  txPowerW: num(0.001, 1000, "W"),
  txLineLossDb: num(0, 20, "dB"),
  txAntennaGainDbi: num(-10, 60, "dBi"),
  atmLossDb: num(0, 30, "dB"),
  polLossDb: num(0, 30, "dB"),
  pointingLossDb: num(0, 20, "dB"),
  rxAntennaGainDbi: num(-10, 70, "dBi"),
  rxLineLossDb: num(0, 20, "dB"),
  systemNoiseTempK: num(10, 10000, "K"),
  dataRateBps: num(1, 1e9, "bit/s"),
  modulation: z.enum(MODULATION_KEYS),
  requiredEbN0Db: num(-2, 30, "dB"),
  implementationLossDb: num(0, 10, "dB"),
  targetMarginDb: num(0, 20, "dB"),
});

export type LinkInputs = z.infer<typeof LinkInputsSchema>;

/** Same fields, all optional, for tool callers that send only what they want to change. */
export const PartialLinkInputsSchema = LinkInputsSchema.partial();
export type PartialLinkInputs = z.infer<typeof PartialLinkInputsSchema>;

/** Spec §4.2 defaults = test Case A (UHF telemetry downlink). */
export const DEFAULT_INPUTS: LinkInputs = {
  direction: "downlink",
  altitudeKm: 500,
  elevationDeg: 10,
  freqMHz: 437,
  txPowerW: 1.0,
  txLineLossDb: 1.0,
  txAntennaGainDbi: 0.0,
  atmLossDb: 1.0,
  polLossDb: 3.0,
  pointingLossDb: 0.5,
  rxAntennaGainDbi: 14.0,
  rxLineLossDb: 1.5,
  systemNoiseTempK: 500,
  dataRateBps: 9600,
  modulation: "bpsk_uncoded",
  requiredEbN0Db: 9.6,
  implementationLossDb: 2.0,
  targetMarginDb: 3.0,
};

/**
 * Fill missing fields from `base` (Case A by default), then validate.
 * If the caller sets a modulation but no requiredEbN0Db, the table value is used.
 */
export function resolveInputs(
  partial: PartialLinkInputs,
  base: LinkInputs = DEFAULT_INPUTS,
): LinkInputs {
  const merged: LinkInputs = { ...base, ...stripUndefined(partial) };
  if (partial.modulation !== undefined && partial.requiredEbN0Db === undefined) {
    const table = requiredEbN0For(partial.modulation);
    if (table !== null) merged.requiredEbN0Db = table;
  }
  return LinkInputsSchema.parse(merged);
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

export type LinkStatus = "closes" | "marginal" | "fails";

export const STATUS_LABEL: Record<LinkStatus, string> = {
  closes: "Closes with margin",
  marginal: "Marginal",
  fails: "Does not close",
};

export interface BudgetLine {
  label: string;
  value: number;
  unit: string;
  /** "+" adds to the budget, "−" subtracts, "=" is a subtotal. */
  sign: "+" | "-" | "=";
}

export interface LinkResult {
  slantRangeKm: number;
  fsplDb: number;
  txPowerDbw: number;
  eirpDbw: number;
  totalLossDb: number;
  pIsoDbw: number;
  gOverTDbK: number;
  cn0DbHz: number;
  rxPowerDbw: number;
  rxPowerDbm: number;
  ebN0Db: number;
  marginDb: number;
  status: LinkStatus;
  lines: BudgetLine[];
}
