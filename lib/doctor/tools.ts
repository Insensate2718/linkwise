import { z } from "zod";
import {
  PartialLinkInputsSchema,
  STATUS_LABEL,
  computeLink,
  minElevationForMargin,
  resolveInputs,
  type LinkInputs,
} from "@/lib/linkbudget";

/**
 * The Link Doctor's tools. Each takes optional overrides that are applied on top of the
 * user's own inputs on the server, so Claude never has to resend the full link, and
 * every number it reports comes from the same calculator as the page.
 */

const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

/** JSON Schema for the overrides object, generated from the same zod schema the app uses. */
const overridesJsonSchema = z.toJSONSchema(PartialLinkInputsSchema, { target: "draft-7" }) as Record<
  string,
  unknown
>;
delete overridesJsonSchema.$schema;

export const TOOL_NAMES = ["compute_link", "sweep_elevation", "try_change"] as const;
export type DoctorToolName = (typeof TOOL_NAMES)[number];

export const DOCTOR_TOOLS = [
  {
    name: "compute_link",
    description:
      "Run the link-budget calculator. With no arguments it computes the user's link exactly as entered. " +
      "Optional `inputs` overrides individual fields (e.g. {\"elevationDeg\": 30}); every other field keeps the user's value. " +
      "Returns margin, status, Eb/N0, C/N0, EIRP, path loss, G/T, slant range and the full line-by-line budget.",
    input_schema: {
      type: "object" as const,
      properties: { inputs: { ...overridesJsonSchema, description: "Fields to override; omit to use the user's link." } },
      additionalProperties: false,
    },
  },
  {
    name: "sweep_elevation",
    description:
      "Sweep elevation 0–90° for the user's link (with optional `inputs` overrides) and return the lowest elevation " +
      "where margin ≥ 0 dB and where margin ≥ the target margin (null if never reached), plus margin at 5°, 10°, 30° and 90°.",
    input_schema: {
      type: "object" as const,
      properties: { inputs: { ...overridesJsonSchema, description: "Fields to override; omit to use the user's link." } },
      additionalProperties: false,
    },
  },
  {
    name: "try_change",
    description:
      "Test a fix: apply `changes` to the user's link (optionally on top of `base_changes`) and return the margin before " +
      "and after, the delta in dB and the new status. Use one realistic change per call so each fix has its own number; " +
      "combine changes in one call to test a package of fixes. To switch modulation or coding, set only `modulation`: " +
      "the tool then uses LinkWise's tabulated required Eb/N0 for it. Set `requiredEbN0Db` only for a custom value.",
    input_schema: {
      type: "object" as const,
      properties: {
        changes: { ...overridesJsonSchema, description: "Fields to change, e.g. {\"dataRateBps\": 4800}." },
        base_changes: { ...overridesJsonSchema, description: "Optional fields to apply before measuring the baseline." },
      },
      required: ["changes"],
      additionalProperties: false,
    },
  },
];

const ComputeArgs = z.object({ inputs: PartialLinkInputsSchema.optional() }).strict();
const TryArgs = z
  .object({ changes: PartialLinkInputsSchema, base_changes: PartialLinkInputsSchema.optional() })
  .strict();

export class ToolInputError extends Error {}

function summarise(inputs: LinkInputs) {
  const r = computeLink(inputs);
  return {
    marginDb: round(r.marginDb),
    status: STATUS_LABEL[r.status],
    targetMarginDb: inputs.targetMarginDb,
    elevationDeg: inputs.elevationDeg,
    ebN0Db: round(r.ebN0Db),
    requiredEbN0Db: inputs.requiredEbN0Db,
    implementationLossDb: inputs.implementationLossDb,
    cn0DbHz: round(r.cn0DbHz),
    eirpDbw: round(r.eirpDbw),
    fsplDb: round(r.fsplDb),
    totalPathLossDb: round(r.totalLossDb),
    gOverTDbK: round(r.gOverTDbK),
    slantRangeKm: round(r.slantRangeKm, 1),
    rxPowerDbm: round(r.rxPowerDbm),
  };
}

function resolve(base: LinkInputs, overrides: unknown): LinkInputs {
  const parsed = resolveInputsSafe(base, overrides);
  if (!parsed.ok) throw new ToolInputError(parsed.error);
  return parsed.inputs;
}

function resolveInputsSafe(
  base: LinkInputs,
  overrides: unknown,
): { ok: true; inputs: LinkInputs } | { ok: false; error: string } {
  try {
    const partial = overrides === undefined ? {} : PartialLinkInputsSchema.parse(overrides);
    return { ok: true, inputs: resolveInputs(partial, base) };
  } catch (e) {
    if (e instanceof z.ZodError) {
      return { ok: false, error: e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") };
    }
    throw e;
  }
}

/** Run one tool against the user's link. Throws ToolInputError for invalid arguments. */
export function runDoctorTool(name: string, rawInput: unknown, userInputs: LinkInputs): unknown {
  switch (name) {
    case "compute_link": {
      const args = parseArgs(ComputeArgs, rawInput);
      const inputs = resolve(userInputs, args.inputs);
      const r = computeLink(inputs);
      return {
        ...summarise(inputs),
        lines: r.lines.map((l) => `${l.sign} ${l.label}: ${round(l.value)} ${l.unit}`),
      };
    }
    case "sweep_elevation": {
      const args = parseArgs(ComputeArgs, rawInput);
      const inputs = resolve(userInputs, args.inputs);
      const at = (e: number) => round(computeLink({ ...inputs, elevationDeg: e }).marginDb);
      return {
        minElevationForZeroMarginDeg: minElevationForMargin(inputs, 0),
        minElevationForTargetMarginDeg: minElevationForMargin(inputs, inputs.targetMarginDb),
        targetMarginDb: inputs.targetMarginDb,
        marginAt: { "5deg": at(5), "10deg": at(10), "30deg": at(30), "90deg": at(90) },
      };
    }
    case "try_change": {
      const args = parseArgs(TryArgs, rawInput);
      const base = resolve(userInputs, args.base_changes);
      const changed = resolve(base, args.changes);
      const before = computeLink(base);
      const after = computeLink(changed);
      return {
        applied: args.changes,
        marginBeforeDb: round(before.marginDb),
        marginAfterDb: round(after.marginDb),
        deltaDb: round(after.marginDb - before.marginDb),
        statusAfter: STATUS_LABEL[after.status],
        elevationDeg: changed.elevationDeg,
      };
    }
    default:
      throw new ToolInputError(`Unknown tool: ${name}`);
  }
}

function parseArgs<T extends z.ZodType>(schema: T, raw: unknown): z.infer<T> {
  const r = schema.safeParse(raw ?? {});
  if (!r.success) {
    throw new ToolInputError(r.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "));
  }
  return r.data;
}
