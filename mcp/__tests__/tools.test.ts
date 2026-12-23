import { describe, expect, it } from "vitest";
import { getPreset } from "../../lib/linkbudget";
import {
  computeLinkBudgetTool,
  listPresetsTool,
  requiredEbN0Tool,
  sweepElevationTool,
  type ToolResult,
} from "../tools";

const json = (r: ToolResult, i = 1) => JSON.parse(r.content[i].text);

describe("linkwise MCP tools", () => {
  it("compute_link_budget with no inputs gives Case A (7.35 dB)", () => {
    const r = computeLinkBudgetTool({});
    expect(r.isError).toBeUndefined();
    expect(json(r).result.marginDb).toBeCloseTo(7.35, 1);
    expect(r.content[0].text).toContain("Margin: 7.35 dB");
  });

  it("compute_link_budget with Case B inputs gives 8.38 dB", () => {
    const caseB = getPreset("sband-downlink")!.inputs;
    const r = computeLinkBudgetTool(caseB);
    expect(json(r).result.marginDb).toBeCloseTo(8.38, 1);
    expect(json(r).result.fsplDb).toBeCloseTo(164.06, 1);
  });

  it("partial inputs fall back to Case A for the rest", () => {
    const r = computeLinkBudgetTool({ txPowerW: 2 });
    expect(json(r).result.marginDb).toBeCloseTo(10.36, 1);
  });

  it("sweep_elevation reports min elevations and points", () => {
    const r = sweepElevationTool({ step: 5, targetMarginDb: 6 });
    const data = json(r);
    expect(data.points[0].elevationDeg).toBe(0);
    expect(data.points.at(-1).elevationDeg).toBe(90);
    // Case A has about 3.7 dB at 0° and 7.35 dB at 10°, so a 6 dB target is met in between.
    expect(data.minElevationForZeroMarginDeg).toBe(0);
    expect(data.minUsableElevationDeg).toBeGreaterThan(0);
    expect(data.minUsableElevationDeg).toBeLessThan(10);
  });

  it("required_ebn0 returns the table value", () => {
    const r = requiredEbN0Tool({ modulation: "bfsk_noncoherent" });
    expect(json(r).requiredEbN0Db).toBe(13.4);
    expect(requiredEbN0Tool({ modulation: "custom" }).content[0].text).toContain("no table value");
  });

  it("list_presets lists every preset", () => {
    const data = json(listPresetsTool());
    expect(data.map((p: { id: string }) => p.id)).toEqual(
      expect.arrayContaining(["uhf-downlink", "sband-downlink", "uhf-uplink"]),
    );
  });

  it("invalid inputs return isError with a readable message", () => {
    const r = computeLinkBudgetTool({ elevationDeg: 120 });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/elevationDeg/);
    expect(requiredEbN0Tool({ modulation: "qam1024" }).isError).toBe(true);
    expect(sweepElevationTool({ step: 0 }).isError).toBe(true);
  });
});
