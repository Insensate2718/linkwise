/**
 * Required Eb/N0 at BER = 1e-5, typical textbook values (Sklar, Digital Communications, 2nd ed.).
 * The uncoded entries are checked against the theoretical BER formulas in __tests__/budget.test.ts.
 * The coded entries are typical published values. The real value depends on the radio, the
 * demodulator and the coding, so the user can always override it.
 */
export const MODULATIONS = {
  bpsk_uncoded: { label: "BPSK / QPSK, uncoded", requiredEbN0Db: 9.6 },
  bfsk_coherent: { label: "BFSK, coherent", requiredEbN0Db: 12.6 },
  bfsk_noncoherent: { label: "BFSK / GFSK, non-coherent", requiredEbN0Db: 13.4 },
  bpsk_conv_r12: { label: "BPSK + convolutional r=1/2, K=7, soft decision", requiredEbN0Db: 4.4 },
  bpsk_rs_conv: { label: "BPSK + RS(255,223) + conv r=1/2 (concatenated)", requiredEbN0Db: 2.5 },
  custom: { label: "Custom", requiredEbN0Db: null },
} as const satisfies Record<string, { label: string; requiredEbN0Db: number | null }>;

export type ModulationKey = keyof typeof MODULATIONS;

export const MODULATION_KEYS = Object.keys(MODULATIONS) as [ModulationKey, ...ModulationKey[]];

export const MODULATION_NOTE =
  "Typical textbook values at BER = 1e-5 (Sklar). The real requirement depends on your radio, " +
  "demodulator and coding. Use your radio's datasheet value where you have it. GFSK radios are " +
  "often several dB worse than ideal non-coherent BFSK.";

/** Table value for a modulation, or null for `custom`. */
export function requiredEbN0For(key: ModulationKey): number | null {
  return MODULATIONS[key].requiredEbN0Db;
}
