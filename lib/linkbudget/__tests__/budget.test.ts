import { describe, expect, it } from "vitest";
import {
  DEFAULT_INPUTS,
  LinkInputsSchema,
  MODULATIONS,
  PRESETS,
  computeLink,
  decodeInputs,
  encodeInputs,
  fromShareHash,
  fsplDb,
  getPreset,
  minElevationForMargin,
  resolveInputs,
  sensitivity,
  slantRangeKm,
  sweepElevation,
  toShareHash,
  type LinkInputs,
} from "@/lib/linkbudget";

const DB_TOL = 0.05;
const KM_TOL = 0.5;

function near(actual: number, expected: number, tol: number) {
  expect(Math.abs(actual - expected), `${actual} vs ${expected}`).toBeLessThanOrEqual(tol);
}

describe("§4.6 geometry and FSPL (h = 500 km, f = 437 MHz)", () => {
  it.each([
    [0, 2573.1, 153.47],
    [10, 1694.6, 149.84],
    [90, 500.0, 139.24],
  ])("elevation %i°: slant range %f km, FSPL %f dB", (elev, range, fspl) => {
    const d = slantRangeKm(500, elev);
    near(d, range, KM_TOL);
    near(fsplDb(d, 437), fspl, DB_TOL);
  });
});

const CASE_A: LinkInputs = { ...DEFAULT_INPUTS };

const CASE_B: LinkInputs = {
  ...DEFAULT_INPUTS,
  freqMHz: 2245,
  txPowerW: 2,
  txLineLossDb: 1.0,
  txAntennaGainDbi: 6,
  elevationDeg: 10,
  altitudeKm: 500,
  atmLossDb: 0.5,
  polLossDb: 0.5,
  pointingLossDb: 1.0,
  rxAntennaGainDbi: 30,
  rxLineLossDb: 1.0,
  systemNoiseTempK: 300,
  dataRateBps: 1_000_000,
  modulation: "bpsk_conv_r12",
  requiredEbN0Db: 4.4,
  implementationLossDb: 2.0,
};

describe("§4.6 Case A — UHF downlink", () => {
  const r = computeLink(CASE_A);
  it("EIRP −1.00 dBW", () => near(r.eirpDbw, -1.0, DB_TOL));
  it("G/T −14.49 dB/K", () => near(r.gOverTDbK, -14.49, DB_TOL));
  it("C/N0 58.77 dB-Hz", () => near(r.cn0DbHz, 58.77, DB_TOL));
  it("Eb/N0 18.95 dB", () => near(r.ebN0Db, 18.95, DB_TOL));
  it("margin 7.35 dB", () => near(r.marginDb, 7.35, DB_TOL));
  it("status closes (target 3 dB)", () => expect(r.status).toBe("closes"));
  it("received power in dBm = dBW + 30", () => near(r.rxPowerDbm, r.rxPowerDbw + 30, 1e-9));
  it("budget table ends with the margin", () => {
    const last = r.lines[r.lines.length - 1];
    expect(last.label).toBe("Link margin");
    near(last.value, r.marginDb, 1e-9);
  });
});

describe("§4.6 Case B — S-band downlink", () => {
  const r = computeLink(CASE_B);
  it("FSPL 164.06 dB", () => near(r.fsplDb, 164.06, DB_TOL));
  it("EIRP 8.01 dBW", () => near(r.eirpDbw, 8.01, DB_TOL));
  it("G/T 4.23 dB/K", () => near(r.gOverTDbK, 4.23, DB_TOL));
  it("C/N0 74.78 dB-Hz", () => near(r.cn0DbHz, 74.78, DB_TOL));
  it("Eb/N0 14.78 dB", () => near(r.ebN0Db, 14.78, DB_TOL));
  it("margin 8.38 dB", () => near(r.marginDb, 8.38, DB_TOL));
});

describe("status thresholds", () => {
  it("marginal between 0 and target", () => {
    const r = computeLink({ ...CASE_A, targetMarginDb: 10 });
    expect(r.status).toBe("marginal");
  });
  it("fails below 0", () => {
    const r = computeLink({ ...CASE_A, dataRateBps: 1e6 });
    expect(r.marginDb).toBeLessThan(0);
    expect(r.status).toBe("fails");
  });
});

describe("validation", () => {
  it("accepts the defaults", () => {
    expect(LinkInputsSchema.safeParse(DEFAULT_INPUTS).success).toBe(true);
  });
  it.each([
    ["altitudeKm", 100],
    ["altitudeKm", 2500],
    ["elevationDeg", -1],
    ["elevationDeg", 91],
    ["freqMHz", 10],
    ["txPowerW", 0],
    ["systemNoiseTempK", 5],
    ["dataRateBps", 0],
    ["requiredEbN0Db", 31],
    ["targetMarginDb", -1],
  ] as const)("rejects %s = %f", (field, value) => {
    expect(LinkInputsSchema.safeParse({ ...DEFAULT_INPUTS, [field]: value }).success).toBe(false);
  });
  it("rejects non-numbers and unknown modulation", () => {
    expect(LinkInputsSchema.safeParse({ ...DEFAULT_INPUTS, freqMHz: "437" }).success).toBe(false);
    expect(LinkInputsSchema.safeParse({ ...DEFAULT_INPUTS, freqMHz: NaN }).success).toBe(false);
    expect(LinkInputsSchema.safeParse({ ...DEFAULT_INPUTS, modulation: "qam1024" }).success).toBe(false);
  });
  it("resolveInputs fills defaults and takes Eb/N0 from the modulation table", () => {
    const r = resolveInputs({ freqMHz: 2245, modulation: "bpsk_conv_r12" });
    expect(r.freqMHz).toBe(2245);
    expect(r.txPowerW).toBe(1);
    expect(r.requiredEbN0Db).toBe(4.4);
    expect(resolveInputs({ modulation: "bpsk_conv_r12", requiredEbN0Db: 5 }).requiredEbN0Db).toBe(5);
    expect(() => resolveInputs({ elevationDeg: 120 })).toThrow();
  });
});

describe("elevation sweep", () => {
  it("covers 0–90° inclusive at the given step", () => {
    const s = sweepElevation(CASE_A);
    expect(s).toHaveLength(91);
    expect(s[0].elevationDeg).toBe(0);
    expect(s[90].elevationDeg).toBe(90);
    expect(sweepElevation(CASE_A, 7).at(-1)!.elevationDeg).toBe(90);
  });
  it("margin falls monotonically from 90° to 0°", () => {
    for (const cfg of [CASE_A, CASE_B]) {
      const s = sweepElevation(cfg, 0.5);
      for (let k = 1; k < s.length; k++) expect(s[k].marginDb).toBeGreaterThan(s[k - 1].marginDb);
    }
  });
});

describe("minElevationForMargin", () => {
  it("returns null when even 90° fails", () => {
    const hopeless = { ...CASE_A, dataRateBps: 1e8 };
    expect(computeLink({ ...hopeless, elevationDeg: 90 }).marginDb).toBeLessThan(0);
    expect(minElevationForMargin(hopeless, 0)).toBeNull();
  });
  it("returns 0 when the link already closes at the horizon", () => {
    expect(minElevationForMargin(CASE_A, 0)).toBe(0);
  });
  it("finds the threshold to 0.1° and the margin holds there", () => {
    const cfg = { ...CASE_A, dataRateBps: 38400 };
    const e = minElevationForMargin(cfg, 3)!;
    expect(e).toBeGreaterThan(0);
    expect(computeLink({ ...cfg, elevationDeg: e }).marginDb).toBeGreaterThanOrEqual(3);
    expect(computeLink({ ...cfg, elevationDeg: Math.max(0, e - 0.1) }).marginDb).toBeLessThan(3);
    expect(Math.round(e * 10)).toBeCloseTo(e * 10, 9);
  });
});

describe("sensitivity", () => {
  const items = sensitivity(CASE_A);
  const get = (lever: string) => items.find((i) => i.lever === lever)!;
  it("×2 power, ÷2 rate and ÷2 Tsys each give ≈ +3.01 dB", () => {
    for (const l of ["txPower", "dataRate", "noiseTemp"]) near(get(l).deltaDb, 3.0103, 1e-6);
  });
  it("+3 dB antenna gains give +3 dB", () => {
    near(get("txGain").deltaDb, 3, 1e-9);
    near(get("rxGain").deltaDb, 3, 1e-9);
  });
  it("loss reductions are clamped at 0 dB", () => {
    near(get("pointingLoss").deltaDb, 0.5, 1e-9);
    near(get("txLineLoss").deltaDb, 1, 1e-9);
  });
});

describe("presets", () => {
  it("all presets are valid inputs", () => {
    for (const p of PRESETS) expect(LinkInputsSchema.safeParse(p.inputs).success, p.id).toBe(true);
  });
  it("UHF downlink = Case A, S-band = Case B", () => {
    near(computeLink(getPreset("uhf-downlink")!.inputs).marginDb, 7.35, DB_TOL);
    near(computeLink(getPreset("sband-downlink")!.inputs).marginDb, 8.38, DB_TOL);
  });
  it("UHF uplink uses non-coherent BFSK at 1200 bps", () => {
    const u = getPreset("uhf-uplink")!.inputs;
    expect(u.direction).toBe("uplink");
    expect(u.requiredEbN0Db).toBe(MODULATIONS.bfsk_noncoherent.requiredEbN0Db);
    expect(u.dataRateBps).toBe(1200);
  });
  it("only My mission is not marked as an example", () => {
    expect(PRESETS.filter((p) => !p.example).map((p) => p.id)).toEqual(["my-mission"]);
  });
});

describe("share links", () => {
  it("round-trips inputs", () => {
    expect(decodeInputs(encodeInputs(CASE_B))).toEqual(CASE_B);
    expect(fromShareHash(toShareHash(CASE_A))).toEqual(CASE_A);
  });
  it("is base64url (no +, /, =)", () => {
    expect(encodeInputs(CASE_B)).toMatch(/^[A-Za-z0-9_-]+$/);
  });
  it("rejects garbage and out-of-range values", () => {
    expect(decodeInputs("not-base64!!")).toBeNull();
    expect(fromShareHash("#x=1")).toBeNull();
    expect(decodeInputs(encodeInputs({ ...CASE_A, elevationDeg: 200 }))).toBeNull();
  });
});

/**
 * Checks the uncoded entries of the Eb/N0 table against the theoretical BER formulas at 1e-5.
 * erfc: Numerical Recipes Chebyshev fit, fractional error < 1.2e-7.
 */
describe("Eb/N0 table vs theory at BER = 1e-5", () => {
  const erfc = (x: number) => {
    const z = Math.abs(x);
    const t = 1 / (1 + 0.5 * z);
    const r =
      t *
      Math.exp(
        -z * z - 1.26551223 +
          t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 +
          t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
      );
    return x >= 0 ? r : 2 - r;
  };
  const Q = (x: number) => 0.5 * erfc(x / Math.SQRT2);
  const solveDb = (ber: (ebn0: number) => number) => {
    let lo = 0.1, hi = 100;
    for (let k = 0; k < 200; k++) {
      const mid = (lo + hi) / 2;
      if (ber(mid) > 1e-5) lo = mid; else hi = mid;
    }
    return 10 * Math.log10(hi);
  };
  it("BPSK: Q(√(2Eb/N0)) → 9.6 dB", () => {
    near(solveDb((x) => Q(Math.sqrt(2 * x))), MODULATIONS.bpsk_uncoded.requiredEbN0Db, DB_TOL);
  });
  it("coherent BFSK: Q(√(Eb/N0)) → 12.6 dB", () => {
    near(solveDb((x) => Q(Math.sqrt(x))), MODULATIONS.bfsk_coherent.requiredEbN0Db, DB_TOL);
  });
  it("non-coherent BFSK: ½·exp(−Eb/2N0) → 13.4 dB", () => {
    near(solveDb((x) => 0.5 * Math.exp(-x / 2)), MODULATIONS.bfsk_noncoherent.requiredEbN0Db, DB_TOL);
  });
});
