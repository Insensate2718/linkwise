import { z } from "zod";
import {
  DEFAULT_INPUTS,
  MODULATIONS,
  MODULATION_KEYS,
  MODULATION_NOTE,
  PRESETS,
  PartialLinkInputsSchema,
  STATUS_LABEL,
  computeLink,
  minElevationForMargin,
  resolveInputs,
  sweepElevation,
  type LinkInputs,
  type LinkResult,
} from "../lib/linkbudget";

/**
 * Tool logic for the linkwise MCP server, kept free of any transport so it can be
 * unit-tested. Every number comes from lib/linkbudget, the same core as the web app.
 */

export interface ToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

/** Input shapes (zod raw shapes, as McpServer.registerTool expects). */
export const LINK_INPUT_SHAPE = PartialLinkInputsSchema.shape;
export const SWEEP_INPUT_SHAPE = {
  ...PartialLinkInputsSchema.shape,
  step: z.number().min(0.5).max(10).optional().describe("Elevation step in degrees (default 1)"),
};
export const EBN0_INPUT_SHAPE = {
  modulation: z.enum(MODULATION_KEYS).describe("Modulation and coding key"),
};

const SweepArgs = z.object(SWEEP_INPUT_SHAPE);
const EbN0Args = z.object(EBN0_INPUT_SHAPE);

const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
const text = (...parts: string[]): ToolResult => ({ content: parts.map((t) => ({ type: "text" as const, text: t })) });
const error = (message: string): ToolResult => ({ ...text(message), isError: true });

function zodMessage(e: z.ZodError): string {
  return "Invalid input: " + e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ");
}

/** Parse the overrides and fill the rest from Case A. */
function resolveOrError(raw: unknown): { inputs: LinkInputs } | { error: ToolResult } {
  try {
    const partial = PartialLinkInputsSchema.parse(raw ?? {});
    return { inputs: resolveInputs(partial, DEFAULT_INPUTS) };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: error(zodMessage(e)) };
    throw e;
  }
}

/** Plain-text budget table, one line per term. */
export function formatBudget(inputs: LinkInputs, r: LinkResult): string {
  const width = Math.max(...r.lines.map((l) => l.label.length));
  const rows = r.lines.map(
    (l) => `${l.sign} ${l.label.padEnd(width)}  ${l.value.toFixed(2).padStart(9)} ${l.unit}`,
  );
  return [
    `Link budget (${inputs.direction}, ${inputs.freqMHz} MHz, ${inputs.altitudeKm} km, ${inputs.elevationDeg}° elevation)`,
    ...rows,
    `Margin: ${r.marginDb.toFixed(2)} dB, ${STATUS_LABEL[r.status]} (target ${inputs.targetMarginDb} dB)`,
  ].join("\n");
}

export function computeLinkBudgetTool(raw: unknown): ToolResult {
  const res = resolveOrError(raw);
  if ("error" in res) return res.error;
  const r = computeLink(res.inputs);
  return text(formatBudget(res.inputs, r), JSON.stringify({ inputs: res.inputs, result: r }, null, 2));
}

export function sweepElevationTool(raw: unknown): ToolResult {
  const parsed = SweepArgs.safeParse(raw ?? {});
  if (!parsed.success) return error(zodMessage(parsed.error));
  const { step = 1, ...overrides } = parsed.data;
  const res = resolveOrError(overrides);
  if ("error" in res) return res.error;
  const inputs = res.inputs;
  const points = sweepElevation(inputs, step).map((p) => ({
    elevationDeg: round(p.elevationDeg, 1),
    marginDb: round(p.marginDb),
  }));
  const minTarget = minElevationForMargin(inputs, inputs.targetMarginDb);
  const minZero = minElevationForMargin(inputs, 0);
  const describe = (e: number | null, what: string) =>
    e === null ? `${what}: not reached even at 90°` : `${what}: ${e.toFixed(1)}°`;
  const summary = [
    `Elevation sweep, step ${step}°`,
    describe(minTarget, `Min usable elevation (margin ≥ target ${inputs.targetMarginDb} dB)`),
    describe(minZero, "Min elevation where margin ≥ 0 dB"),
  ].join("\n");
  return text(
    summary,
    JSON.stringify(
      {
        targetMarginDb: inputs.targetMarginDb,
        minUsableElevationDeg: minTarget,
        minElevationForZeroMarginDeg: minZero,
        points,
      },
      null,
      2,
    ),
  );
}

export function listPresetsTool(): ToolResult {
  const list = PRESETS.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    exampleValues: p.example,
    inputs: p.inputs,
  }));
  const summary = PRESETS.map(
    (p) => `${p.id}: ${p.name}${p.example ? " (example values)" : ""}, margin ${computeLink(p.inputs).marginDb.toFixed(2)} dB`,
  ).join("\n");
  return text(summary, JSON.stringify(list, null, 2));
}

export function requiredEbN0Tool(raw: unknown): ToolResult {
  const parsed = EbN0Args.safeParse(raw ?? {});
  if (!parsed.success) return error(zodMessage(parsed.error));
  const m = MODULATIONS[parsed.data.modulation];
  if (m.requiredEbN0Db === null) {
    return text(`${m.label}: no table value. Set requiredEbN0Db yourself.`, MODULATION_NOTE);
  }
  return text(
    `${m.label}: required Eb/N0 ${m.requiredEbN0Db} dB at BER 1e-5`,
    JSON.stringify({ modulation: parsed.data.modulation, label: m.label, requiredEbN0Db: m.requiredEbN0Db }),
    MODULATION_NOTE,
  );
}
