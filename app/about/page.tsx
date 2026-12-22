import type { Metadata } from "next";
import Link from "next/link";
import { MODULATIONS, MODULATION_KEYS, MODULATION_NOTE } from "@/lib/linkbudget";

export const metadata: Metadata = {
  title: "Method & references · LinkWise",
  description: "The equations, assumptions and references behind LinkWise's link budget.",
};

const EQUATIONS: [string, string, string][] = [
  ["Slant range", "d = √((R_E + h)² − (R_E·cos ε)²) − R_E·sin ε", "km; R_E = 6371 km, h = altitude, ε = elevation"],
  ["Free-space path loss", "FSPL = 20·log₁₀(d_km) + 20·log₁₀(f_MHz) + 32.45", "dB"],
  ["Transmit power", "P_t = 10·log₁₀(P_W)", "dBW"],
  ["EIRP", "EIRP = P_t − L_txline + G_tx", "dBW"],
  ["Total propagation loss", "L_total = FSPL + L_atm + L_pol + L_point", "dB"],
  ["Received isotropic power", "P_iso = EIRP − L_total", "dBW"],
  ["Receive figure of merit", "G/T = G_rx − L_rxline − 10·log₁₀(T_sys)", "dB/K"],
  ["Carrier-to-noise density", "C/N0 = EIRP − L_total + G/T − k   (k = −228.6 dBW/K/Hz)", "dB-Hz"],
  ["Received carrier power", "C = P_iso + G_rx − L_rxline   (+30 for dBm)", "dBW"],
  ["Energy per bit to noise density", "Eb/N0 = C/N0 − 10·log₁₀(R_b)", "dB"],
  ["Link margin", "Margin = Eb/N0 − (Eb/N0)_req − L_impl", "dB"],
];

export default function About() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <p className="text-sm">
        <Link href="/" className="text-accent hover:underline">
          ← Back to the calculator
        </Link>
      </p>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">Method, assumptions and references</h1>
      <p className="mt-3 leading-relaxed text-muted">
        LinkWise computes a classic RF link budget for a satellite in a circular low Earth orbit talking to one
        ground station. Every number on the calculator comes from the equations below, and the same code runs in
        the web app, the Link Doctor, the MCP server and the command-line agent.
      </p>

      <h2 className="mt-8 text-lg font-semibold">Equations</h2>
      <p className="mt-1 text-sm text-muted">All quantities in dB units unless stated otherwise.</p>
      <ol className="mt-4 flex flex-col gap-3">
        {EQUATIONS.map(([name, eq, unit]) => (
          <li key={name} className="rounded-lg border border-line bg-surface p-3">
            <p className="text-sm font-medium">{name}</p>
            <p className="num mt-1 font-mono text-sm break-words">{eq}</p>
            <p className="mt-1 text-xs text-muted">{unit}</p>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm leading-relaxed">
        <strong>Status:</strong> margin ≥ target is <span className="text-good">closes with margin</span>; 0 dB ≤ margin
        &lt; target is <span className="text-warn">marginal</span>; margin &lt; 0 dB{" "}
        <span className="text-bad">does not close</span>.
      </p>

      <h2 className="mt-8 text-lg font-semibold">Assumptions</h2>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
        <li>Spherical Earth (radius 6371 km) and a circular orbit. No terrain, no Earth oblateness.</li>
        <li>
          Free-space propagation plus lumped losses that you enter: atmospheric and ionospheric, polarisation, and
          pointing. There is no rain-fade or gaseous-absorption model, which matters mostly at X-band and above.
        </li>
        <li>System noise temperature is one number you enter. It already includes antenna, line and receiver noise.</li>
        <li>The data rate is the information bit rate. Coding gain is in the required Eb/N0, not in the rate.</li>
        <li>The elevation sweep keeps everything fixed except geometry. It does not model antenna patterns versus angle.</li>
      </ul>

      <h2 className="mt-8 text-lg font-semibold">Required Eb/N0 (BER = 10⁻⁵)</h2>
      <div className="mt-3 overflow-x-auto rounded-lg border border-line">
        <table className="num w-full text-sm">
          <thead className="bg-surface-2 text-xs text-muted">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium">Modulation &amp; coding</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Eb/N0 (dB)</th>
            </tr>
          </thead>
          <tbody>
            {MODULATION_KEYS.filter((k) => MODULATIONS[k].requiredEbN0Db !== null).map((k) => (
              <tr key={k} className="border-t border-line">
                <td className="px-3 py-2">{MODULATIONS[k].label}</td>
                <td className="px-3 py-2 text-right">{MODULATIONS[k].requiredEbN0Db}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        {MODULATION_NOTE} The uncoded values match the theoretical BER formulas; the coded values are typical
        published figures for K=7 convolutional and CCSDS concatenated coding.
      </p>

      <h2 className="mt-8 text-lg font-semibold">Validation</h2>
      <p className="mt-2 text-sm leading-relaxed">
        The calculation core is tested against hand-computed reference cases to ±0.05 dB: a UHF downlink (1 W, 9600
        bit/s, margin 7.35 dB at 10°) and an S-band downlink (2 W, 1 Mbit/s, margin 8.38 dB at 10°).
      </p>

      <h2 className="mt-8 text-lg font-semibold">References</h2>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
        <li>B. Sklar, <em>Digital Communications: Fundamentals and Applications</em>, 2nd ed., Prentice Hall.</li>
        <li>J. R. Wertz and W. J. Larson (eds.), <em>Space Mission Analysis and Design</em>, 3rd ed., Microcosm.</li>
        <li>AMSAT / IARU link budget spreadsheet (J. A. King), the de-facto amateur satellite link budget tool.</li>
      </ul>
    </main>
  );
}
