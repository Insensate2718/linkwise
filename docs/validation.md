# Validation

LinkWise's calculation core (`lib/linkbudget/`) is checked against hand-calculated test vectors before any feature that uses it is built. The same core runs the web app, the Link Doctor API route, the MCP server and the agent CLI, so these results hold for all of them.

Run the checks yourself with `npm test` (71 tests: core, Link Doctor tools, MCP tools, agent checks).

## 1. Geometry and free-space path loss

Orbit altitude 500 km, frequency 437 MHz, spherical Earth (R = 6371 km). Tolerance: ±0.5 km and ±0.05 dB.

| Elevation | Slant range: expected | LinkWise | FSPL: expected | LinkWise |
|---|---|---|---|---|
| 0° | 2573.1 km | 2573.13 km | 153.47 dB | 153.469 dB |
| 10° | 1694.6 km | 1694.57 km | 149.84 dB | 149.841 dB |
| 90° | 500.0 km | 500.00 km | 139.24 dB | 139.239 dB |

## 2. Case A: UHF downlink (default inputs)

1 W, Tx line loss 1.0 dB, Tx gain 0 dBi, 10° elevation, atmospheric 1.0 dB, polarisation 3.0 dB, pointing 0.5 dB, Rx gain 14 dBi, Rx line loss 1.5 dB, T_sys 500 K, 9600 bps, required Eb/N0 9.6 dB, implementation loss 2.0 dB.

| Quantity | Expected | LinkWise | Difference |
|---|---|---|---|
| EIRP | −1.00 dBW | −1.000 dBW | 0.000 |
| G/T | −14.49 dB/K | −14.490 dB/K | 0.000 |
| C/N0 | 58.77 dB-Hz | 58.769 dB-Hz | 0.001 |
| Eb/N0 | 18.95 dB | 18.947 dB | 0.003 |
| **Margin** | **7.35 dB** | **7.347 dB** | 0.003 |

## 3. Case B: S-band downlink

2245 MHz, 2 W, Tx line loss 1.0 dB, Tx gain 6 dBi, 10° elevation, 500 km, atmospheric 0.5 dB, polarisation 0.5 dB, pointing 1.0 dB, Rx gain 30 dBi, Rx line loss 1.0 dB, T_sys 300 K, 1 Mbps, required Eb/N0 4.4 dB, implementation loss 2.0 dB.

| Quantity | Expected | LinkWise | Difference |
|---|---|---|---|
| FSPL | 164.06 dB | 164.056 dB | 0.004 |
| EIRP | 8.01 dBW | 8.010 dBW | 0.000 |
| G/T | 4.23 dB/K | 4.229 dB/K | 0.001 |
| C/N0 | 74.78 dB-Hz | 74.784 dB-Hz | 0.004 |
| Eb/N0 | 14.78 dB | 14.784 dB | 0.004 |
| **Margin** | **8.38 dB** | **8.384 dB** | 0.004 |

Largest difference across all vectors: **0.004 dB** (limit 0.05 dB) and **0.03 km** (limit 0.5 km).

## 4. Other checks in the test suite

- Inputs outside their allowed ranges are rejected.
- Margin falls steadily as elevation drops from 90° to 0°.
- `minElevationForMargin` returns `null` when even 90° is not enough, and the 0.1° grid answer is the lowest that meets the margin.
- The uncoded entries of the required Eb/N0 table match the theoretical BER formulas at 1e-5 (BPSK 9.6 dB, coherent BFSK 12.6 dB, non-coherent BFSK 13.4 dB).
- Share links round-trip the inputs exactly.

## 5. The AI features quote only computed numbers

- **Link Doctor (live, 23 Dec 2026):** a real diagnosis on https://linkwise-mu.vercel.app made 6 calculator calls. Every margin it quoted (7.35, 10.36, 10.36, 10.35, 12.45 and 8.59 dB) matched `computeLink` exactly. Raw stream: [`docs/evidence/doctor-live-2026-12-23.ndjson`](evidence/doctor-live-2026-12-23.ndjson).
- **MCP server:** called over stdio, `compute_link_budget` with the Case B preset returns 8.38 dB.
- **Agent CLI:** the CLI recomputes the agent's final proposal with `computeLink` and prints only that margin. The model's own figures are never shown as the result. In the 23 Dec runs, the UHF downlink at 5° went from 5.58 dB to 12.68 dB with RS + convolutional coding, and the UHF uplink was already at 21.28 dB. Both match a separate `computeLink` run. Reports: [`docs/evidence/`](evidence/).

## 6. Independent spreadsheet check

Validation sheet (Claude Sheets, Case A and Case B by hand): _link to be added_.

## 7. Lighthouse (live site, 23 Dec 2026)

Three runs each, from a Windows laptop with headless Edge:

| Profile | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| Desktop | 96–98 | 100 | 100 | 100 |
| Mobile (simulated slow 4G, 4× CPU slowdown) | 79–93 (median 82) | 100 | 100 | 100 |

The chart library loads only when the chart scrolls near the viewport. Before that change, mobile performance was 70 with 3.2 s of total blocking time. The remaining mobile cost is mainly React hydrating the calculator.
