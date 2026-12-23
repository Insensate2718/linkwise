import { z } from "zod";
import {
  PartialLinkInputsSchema,
  computeLink,
  resolveInputs,
  type LinkInputs,
  type PartialLinkInputs,
} from "../lib/linkbudget";

/**
 * Pure parts of the link-doctor agent: the scenario it optimises, the constraints its
 * tools enforce, and the independent check of its final proposal. No I/O here.
 */

/** The scenario, not the design: the agent may not change these. */
export const LOCKED_FIELDS = ["direction", "altitudeKm", "elevationDeg", "freqMHz", "targetMarginDb"] as const;

export interface Constraints {
  maxPowerW?: number;
}

/** The preset's inputs, evaluated at the requested elevation with the requested target margin. */
export function scenarioInputs(preset: LinkInputs, targetMarginDb: number, atElevationDeg: number): LinkInputs {
  return resolveInputs({ targetMarginDb, elevationDeg: atElevationDeg }, preset);
}

/** Returns a reason if `changes` break a constraint or touch a locked field, otherwise null. */
export function constraintViolation(
  changes: PartialLinkInputs | undefined,
  scenario: LinkInputs,
  c: Constraints,
): string | null {
  if (!changes) return null;
  for (const f of LOCKED_FIELDS) {
    if (changes[f] !== undefined && changes[f] !== scenario[f]) {
      return `${f} is fixed by the scenario (${scenario[f]}) and cannot be changed.`;
    }
  }
  if (c.maxPowerW !== undefined && changes.txPowerW !== undefined && changes.txPowerW > c.maxPowerW) {
    return `txPowerW ${changes.txPowerW} W exceeds the --max-power-w limit of ${c.maxPowerW} W.`;
  }
  return null;
}

export interface Verification {
  ok: boolean;
  violation: string | null;
  inputs: LinkInputs | null;
  marginBeforeDb: number;
  marginAfterDb: number | null;
  meetsTarget: boolean;
}

/** Recompute the agent's proposal with the real calculator. Never trusts the agent's numbers. */
export function verifyProposal(scenario: LinkInputs, rawChanges: unknown, c: Constraints): Verification {
  const marginBeforeDb = computeLink(scenario).marginDb;
  const parsed = PartialLinkInputsSchema.safeParse(rawChanges ?? {});
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    return { ok: false, violation: `Invalid changes: ${msg}`, inputs: null, marginBeforeDb, marginAfterDb: null, meetsTarget: false };
  }
  const violation = constraintViolation(parsed.data, scenario, c);
  let inputs: LinkInputs;
  try {
    inputs = resolveInputs(parsed.data, scenario);
  } catch (e) {
    if (!(e instanceof z.ZodError)) throw e;
    return { ok: false, violation: `Invalid changes: ${e.issues[0]?.message}`, inputs: null, marginBeforeDb, marginAfterDb: null, meetsTarget: false };
  }
  const marginAfterDb = computeLink(inputs).marginDb;
  const meetsTarget = marginAfterDb >= scenario.targetMarginDb;
  return { ok: violation === null && meetsTarget, violation, inputs, marginBeforeDb, marginAfterDb, meetsTarget };
}

export interface ChangeRow {
  field: keyof LinkInputs;
  before: LinkInputs[keyof LinkInputs];
  after: LinkInputs[keyof LinkInputs];
}

/** Fields whose value differs between the scenario and the final inputs. */
export function changedFields(before: LinkInputs, after: LinkInputs): ChangeRow[] {
  return (Object.keys(after) as (keyof LinkInputs)[])
    .filter((k) => before[k] !== after[k])
    .map((k) => ({ field: k, before: before[k], after: after[k] }));
}

/** Plain-text before/after table. */
export function formatChangeTable(rows: ChangeRow[]): string {
  if (rows.length === 0) return "(no changes)";
  const w = Math.max(5, ...rows.map((r) => r.field.length));
  const b = Math.max(6, ...rows.map((r) => String(r.before).length));
  return [
    `${"Field".padEnd(w)}  ${"Before".padEnd(b)}  After`,
    ...rows.map((r) => `${r.field.padEnd(w)}  ${String(r.before).padEnd(b)}  ${r.after}`),
  ].join("\n");
}
