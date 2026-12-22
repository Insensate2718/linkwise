import { DEFAULT_INPUTS, type LinkInputs } from "./types";

export interface Preset {
  id: string;
  name: string;
  description: string;
  /** Example presets must be labelled "example values" in the UI. */
  example: boolean;
  inputs: LinkInputs;
}

/** Test Case A (spec §4.6). */
const UHF_DOWNLINK: LinkInputs = { ...DEFAULT_INPUTS };

/** Test Case B (spec §4.6). */
const SBAND_DOWNLINK: LinkInputs = {
  ...DEFAULT_INPUTS,
  freqMHz: 2245,
  txPowerW: 2,
  txLineLossDb: 1.0,
  txAntennaGainDbi: 6,
  atmLossDb: 0.5,
  polLossDb: 0.5,
  pointingLossDb: 1.0,
  rxAntennaGainDbi: 30,
  rxLineLossDb: 1.0,
  systemNoiseTempK: 300,
  dataRateBps: 1_000_000,
  modulation: "bpsk_conv_r12",
  requiredEbN0Db: 4.4,
};

/** Ground → satellite command link; other losses and geometry as in Case A. */
const UHF_UPLINK: LinkInputs = {
  ...DEFAULT_INPUTS,
  direction: "uplink",
  txPowerW: 25,
  txLineLossDb: 2,
  txAntennaGainDbi: 14,
  rxAntennaGainDbi: 0,
  rxLineLossDb: 1,
  systemNoiseTempK: 1000,
  dataRateBps: 1200,
  modulation: "bfsk_noncoherent",
  requiredEbN0Db: 13.4,
};

export const PRESETS: Preset[] = [
  {
    id: "uhf-downlink",
    name: "UHF telemetry downlink",
    description: "1 W, 437 MHz, 9600 bps BPSK to a 14 dBi Yagi.",
    example: true,
    inputs: UHF_DOWNLINK,
  },
  {
    id: "sband-downlink",
    name: "S-band payload downlink",
    description: "2 W, 2245 MHz, 1 Mbps with K=7 convolutional coding to a 30 dBi dish.",
    example: true,
    inputs: SBAND_DOWNLINK,
  },
  {
    id: "uhf-uplink",
    name: "UHF command uplink",
    description: "25 W ground station, 1200 bps non-coherent FSK to a 0 dBi satellite antenna.",
    example: true,
    inputs: UHF_UPLINK,
  },
  {
    id: "my-mission",
    name: "My mission",
    description: "Enter your team's real values. Starts from the UHF downlink example.",
    example: false,
    inputs: { ...DEFAULT_INPUTS },
  },
];

export function getPreset(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}
