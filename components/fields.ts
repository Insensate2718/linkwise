import { LinkInputsSchema, type LinkInputs } from "@/lib/linkbudget";

export type NumericField = {
  [K in keyof LinkInputs]: LinkInputs[K] extends number ? K : never;
}[keyof LinkInputs];

export interface FieldMeta {
  key: NumericField;
  label: string;
  unit: string;
  help: string;
  step: number;
  min: number;
  max: number;
}

function meta(key: NumericField, label: string, unit: string, help: string, step: number): FieldMeta {
  const s = LinkInputsSchema.shape[key];
  return { key, label, unit, help, step, min: s.minValue ?? -Infinity, max: s.maxValue ?? Infinity };
}

export interface Section {
  id: string;
  title: string;
  fields: FieldMeta[];
}

export const SECTIONS: Section[] = [
  {
    id: "geometry",
    title: "Orbit & geometry",
    fields: [
      meta("altitudeKm", "Orbit altitude", "km", "Height of the satellite above mean sea level (circular orbit).", 10),
      meta("elevationDeg", "Elevation angle", "deg", "Angle of the satellite above the ground station's horizon. Low elevation means a longer path.", 1),
    ],
  },
  {
    id: "transmitter",
    title: "Transmitter",
    fields: [
      meta("txPowerW", "Transmit power", "W", "RF power at the transmitter output (not DC power drawn).", 0.1),
      meta("txLineLossDb", "Tx line loss", "dB", "Cable, connector, switch and filter losses between transmitter and antenna.", 0.1),
      meta("txAntennaGainDbi", "Tx antenna gain", "dBi", "Transmit antenna gain toward the receiver, relative to an isotropic antenna.", 0.5),
    ],
  },
  {
    id: "path",
    title: "Path losses",
    fields: [
      meta("atmLossDb", "Atmospheric + ionospheric", "dB", "Gaseous absorption, scintillation and ionospheric loss you expect on this path.", 0.1),
      meta("polLossDb", "Polarisation loss", "dB", "Mismatch between antenna polarisations. Linear to circular is about 3 dB.", 0.1),
      meta("pointingLossDb", "Pointing loss", "dB", "Loss from antennas not pointing exactly at each other.", 0.1),
    ],
  },
  {
    id: "receiver",
    title: "Receiver",
    fields: [
      meta("rxAntennaGainDbi", "Rx antenna gain", "dBi", "Receive antenna gain toward the transmitter, relative to isotropic.", 0.5),
      meta("rxLineLossDb", "Rx line loss", "dB", "Cable and connector loss between receive antenna and LNA/receiver.", 0.1),
      meta("systemNoiseTempK", "System noise temp", "K", "Total receive system noise temperature (antenna + line + receiver). UHF ground stations are often 500–1000 K.", 10),
    ],
  },
  {
    id: "signal",
    title: "Signal",
    fields: [
      meta("freqMHz", "Frequency", "MHz", "Carrier frequency.", 1),
      meta("dataRateBps", "Data rate", "bit/s", "Information bit rate (before coding), not the symbol rate.", 100),
      meta("requiredEbN0Db", "Required Eb/N0", "dB", "Eb/N0 needed for your target bit error rate with this modulation and coding.", 0.1),
      meta("implementationLossDb", "Implementation loss", "dB", "Real demodulator performance versus theory (sync, filtering, non-ideal hardware).", 0.1),
      meta("targetMarginDb", "Target margin", "dB", "Margin you want on top of the requirement before you call the link safe.", 0.5),
    ],
  },
];

export const ALL_FIELDS: FieldMeta[] = SECTIONS.flatMap((s) => s.fields);
