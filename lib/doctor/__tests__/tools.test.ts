import { describe, expect, it } from "vitest";
import { DOCTOR_TOOLS, ToolInputError, runDoctorTool } from "@/lib/doctor/tools";
import { DEFAULT_INPUTS, getPreset } from "@/lib/linkbudget";
import { rateLimit } from "@/lib/rateLimit";

const caseA = DEFAULT_INPUTS;

describe("Link Doctor tools", () => {
  it("compute_link with no arguments reproduces the user's margin (Case A 7.35 dB)", () => {
    const out = runDoctorTool("compute_link", {}, caseA) as { marginDb: number; lines: string[] };
    expect(out.marginDb).toBeCloseTo(7.35, 2);
    expect(out.lines.at(-1)).toMatch(/Link margin: 7\.35 dB/);
  });

  it("compute_link applies overrides on top of the user's link", () => {
    const out = runDoctorTool("compute_link", { inputs: { elevationDeg: 90 } }, caseA) as { marginDb: number; elevationDeg: number };
    expect(out.elevationDeg).toBe(90);
    expect(out.marginDb).toBeGreaterThan(7.35);
  });

  it("try_change halving the data rate gains 3.01 dB", () => {
    const out = runDoctorTool("try_change", { changes: { dataRateBps: 4800 } }, caseA) as {
      marginBeforeDb: number;
      marginAfterDb: number;
      deltaDb: number;
    };
    expect(out.marginBeforeDb).toBeCloseTo(7.35, 2);
    expect(out.deltaDb).toBeCloseTo(3.01, 2);
    expect(out.marginAfterDb).toBeCloseTo(10.36, 2);
  });

  it("try_change switching modulation takes Eb/N0 from the table", () => {
    const out = runDoctorTool("try_change", { changes: { modulation: "bpsk_conv_r12" } }, caseA) as { deltaDb: number };
    expect(out.deltaDb).toBeCloseTo(9.6 - 4.4, 2);
  });

  it("sweep_elevation reports thresholds for the S-band preset", () => {
    const sband = getPreset("sband-downlink")!.inputs;
    const out = runDoctorTool("sweep_elevation", {}, sband) as {
      minElevationForZeroMarginDeg: number | null;
      marginAt: Record<string, number>;
    };
    expect(out.marginAt["10deg"]).toBeCloseTo(8.38, 2);
    expect(out.minElevationForZeroMarginDeg).toBe(0);
  });

  it("rejects out-of-range, unknown and malformed arguments with ToolInputError", () => {
    expect(() => runDoctorTool("try_change", { changes: { elevationDeg: 120 } }, caseA)).toThrow(ToolInputError);
    expect(() => runDoctorTool("try_change", { changes: { bogus: 1 } }, caseA)).not.toThrow();
    expect(() => runDoctorTool("try_change", {}, caseA)).toThrow(ToolInputError);
    expect(() => runDoctorTool("compute_link", { inputs: { txPowerW: "lots" } }, caseA)).toThrow(ToolInputError);
    expect(() => runDoctorTool("delete_everything", {}, caseA)).toThrow(ToolInputError);
  });

  it("tool schemas expose the link input fields with their ranges", () => {
    const compute = DOCTOR_TOOLS.find((t) => t.name === "compute_link")!;
    const inputs = (compute.input_schema.properties as unknown as Record<string, { properties: Record<string, { minimum?: number; maximum?: number }> }>).inputs;
    expect(inputs.properties.elevationDeg).toMatchObject({ minimum: 0, maximum: 90 });
    expect(inputs.properties.txPowerW).toMatchObject({ minimum: 0.001, maximum: 1000 });
  });
});

describe("rateLimit", () => {
  it("allows 10 requests per window and then blocks with a retry time", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 10; i++) expect(rateLimit("ip-a", 10, 600_000, t0 + i).ok).toBe(true);
    const blocked = rateLimit("ip-a", 10, 600_000, t0 + 10);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.retryAfterSec).toBe(600);
    expect(rateLimit("ip-b", 10, 600_000, t0 + 10).ok).toBe(true);
    expect(rateLimit("ip-a", 10, 600_000, t0 + 600_001).ok).toBe(true);
  });
});
