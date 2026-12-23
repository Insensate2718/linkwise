import { describe, expect, it } from "vitest";
import { computeLink, getPreset } from "../../lib/linkbudget";
import { changedFields, constraintViolation, formatChangeTable, scenarioInputs, verifyProposal } from "../core";

const downlink = getPreset("uhf-downlink")!.inputs;
const uplink = getPreset("uhf-uplink")!.inputs;

describe("link-doctor core", () => {
  it("scenario applies the target margin and elevation to the preset", () => {
    const s = scenarioInputs(downlink, 10, 5);
    expect(s.targetMarginDb).toBe(10);
    expect(s.elevationDeg).toBe(5);
    expect(s.txPowerW).toBe(downlink.txPowerW);
  });

  it("rejects changes to locked scenario fields and power above the limit", () => {
    const s = scenarioInputs(downlink, 10, 5);
    expect(constraintViolation({ elevationDeg: 30 }, s, {})).toMatch(/elevationDeg/);
    expect(constraintViolation({ freqMHz: 145.8 }, s, {})).toMatch(/freqMHz/);
    expect(constraintViolation({ txPowerW: 5 }, s, { maxPowerW: 2 })).toMatch(/max-power-w/);
    expect(constraintViolation({ txPowerW: 2, dataRateBps: 4800 }, s, { maxPowerW: 2 })).toBeNull();
    // Restating a locked field at its scenario value is fine.
    expect(constraintViolation({ elevationDeg: 5 }, s, {})).toBeNull();
  });

  it("verifies a proposal with the real calculator", () => {
    const s = scenarioInputs(downlink, 10, 5);
    const v = verifyProposal(s, { txPowerW: 2, modulation: "bpsk_conv_r12" }, { maxPowerW: 2 });
    const expected = computeLink({ ...s, txPowerW: 2, modulation: "bpsk_conv_r12", requiredEbN0Db: 4.4 }).marginDb;
    expect(v.marginAfterDb).toBeCloseTo(expected, 9);
    expect(v.ok).toBe(true);
    expect(changedFields(s, v.inputs!).map((r) => r.field)).toEqual(
      expect.arrayContaining(["txPowerW", "modulation", "requiredEbN0Db"]),
    );
  });

  it("flags a proposal that misses the target or breaks a constraint", () => {
    const s = scenarioInputs(downlink, 10, 5);
    const short = verifyProposal(s, { txPowerW: 2 }, {});
    expect(short.marginAfterDb).toBeCloseTo(8.59, 1);
    expect(short.ok).toBe(false);
    expect(short.meetsTarget).toBe(false);
    const cheat = verifyProposal(s, { elevationDeg: 90 }, {});
    expect(cheat.ok).toBe(false);
    expect(cheat.violation).toMatch(/elevationDeg/);
    expect(verifyProposal(s, { txPowerW: -1 }, {}).ok).toBe(false);
  });

  it("the spec acceptance scenario (uplink, 10 dB at 5°) is already met with no changes", () => {
    const s = scenarioInputs(uplink, 10, 5);
    const v = verifyProposal(s, {}, {});
    expect(v.ok).toBe(true);
    expect(v.marginBeforeDb).toBeGreaterThan(10);
  });

  it("formats an empty and a non-empty change table", () => {
    expect(formatChangeTable([])).toBe("(no changes)");
    expect(formatChangeTable([{ field: "txPowerW", before: 1, after: 2 }])).toContain("txPowerW");
  });
});
