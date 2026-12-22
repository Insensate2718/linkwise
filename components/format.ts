/** Fixed-decimal dB with a real minus sign. */
export function fmt(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  const s = Math.abs(value).toFixed(digits);
  return value < 0 && Number(s) !== 0 ? `−${s}` : s;
}

/** Signed, for deltas: "+3.01". */
export function fmtSigned(value: number, digits = 2): string {
  const s = fmt(value, digits);
  return value > 0 && Number(Math.abs(value).toFixed(digits)) !== 0 ? `+${s}` : s;
}

/** 9600 → "9.6 kbit/s". */
export function fmtRate(bps: number): string {
  if (bps >= 1e9) return `${trim(bps / 1e9)} Gbit/s`;
  if (bps >= 1e6) return `${trim(bps / 1e6)} Mbit/s`;
  if (bps >= 1e3) return `${trim(bps / 1e3)} kbit/s`;
  return `${trim(bps)} bit/s`;
}

function trim(n: number): string {
  return Number(n.toPrecision(4)).toString();
}
