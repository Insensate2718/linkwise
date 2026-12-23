import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { createSdkMcpServer, query, tool } from "@anthropic-ai/claude-agent-sdk";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { claudeModel } from "../lib/config";
import { ToolInputError, runDoctorTool } from "../lib/doctor/tools";
import { PRESETS, PartialLinkInputsSchema, getPreset, type LinkInputs } from "../lib/linkbudget";
import {
  LOCKED_FIELDS,
  changedFields,
  constraintViolation,
  formatChangeTable,
  scenarioInputs,
  verifyProposal,
  type Constraints,
} from "./core";

/**
 * link-doctor: a Claude Agent SDK agent that finds the fewest realistic changes that bring a
 * preset link to a target margin at a given elevation. Its only tools are the LinkWise
 * calculator (in-process MCP); it has no file or shell access. The CLI re-checks the final
 * proposal with the calculator itself, so the reported margin never comes from the model.
 *
 *   npm run doctor -- --preset uhf-uplink --target-margin 6 --at-elevation 10 [--max-power-w 2] [--json]
 */

const USAGE =
  "Usage: npm run doctor -- --preset <id> --target-margin <dB> --at-elevation <deg> [--max-power-w <W>] [--max-budget-usd <USD>] [--json]\n" +
  `Presets: ${PRESETS.map((p) => p.id).join(", ")}`;

function fail(message: string, code = 2): never {
  console.error(message);
  process.exit(code);
}

const { values: flags } = parseArgs({
  options: {
    preset: { type: "string" },
    "target-margin": { type: "string" },
    "at-elevation": { type: "string" },
    "max-power-w": { type: "string" },
    "max-budget-usd": { type: "string" },
    json: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});
if (flags.help) fail(USAGE, 0);

const num = (name: string, v: string | undefined, required: boolean): number | undefined => {
  if (v === undefined) return required ? fail(`Missing --${name}.\n${USAGE}`) : undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) fail(`--${name} must be a number, got "${v}".`);
  return n;
};

const preset = getPreset(flags.preset ?? "") ?? fail(`Unknown or missing --preset.\n${USAGE}`);
const targetMarginDb = num("target-margin", flags["target-margin"], true)!;
const atElevationDeg = num("at-elevation", flags["at-elevation"], true)!;
const constraints: Constraints = { maxPowerW: num("max-power-w", flags["max-power-w"], false) };
const maxBudgetUsd = num("max-budget-usd", flags["max-budget-usd"], false) ?? 1;

function buildScenario(): LinkInputs {
  try {
    return scenarioInputs(preset.inputs, targetMarginDb, atElevationDeg);
  } catch {
    return fail("--target-margin or --at-elevation is out of range (elevation 0–90°).");
  }
}
const scenario = buildScenario();
if (constraints.maxPowerW !== undefined && scenario.txPowerW > constraints.maxPowerW) {
  fail(`The preset already uses ${scenario.txPowerW} W, above --max-power-w ${constraints.maxPowerW}.`);
}

// The agent runs on the Claude API. The key comes from the environment or .env.local; it is never printed.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
if (!process.env.ANTHROPIC_API_KEY?.trim()) {
  fail("ANTHROPIC_API_KEY is not set. Add it to .env.local (gitignored) or your shell environment.");
}

// ---- Tools: the calculator, constrained to this scenario ----------------------------------

const toolCalls: { name: string; input: unknown }[] = [];

function run(name: string, input: Record<string, unknown>, toCheck: (unknown | undefined)[]): CallToolResult {
  toolCalls.push({ name, input });
  for (const changes of toCheck) {
    const parsed = PartialLinkInputsSchema.safeParse(changes ?? {});
    const violation = parsed.success ? constraintViolation(parsed.data, scenario, constraints) : null;
    if (violation) return { content: [{ type: "text", text: `Not allowed: ${violation}` }], isError: true };
  }
  try {
    const result = runDoctorTool(name, input, scenario);
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  } catch (e) {
    if (e instanceof ToolInputError) return { content: [{ type: "text", text: e.message }], isError: true };
    throw e;
  }
}

const overrides = PartialLinkInputsSchema;
const calculator = createSdkMcpServer({
  name: "linkwise",
  version: "1.0.0",
  tools: [
    tool(
      "compute_link",
      "Compute the full link budget for the scenario, with optional field overrides applied on top.",
      { inputs: overrides.optional() },
      async (args) => run("compute_link", args, [args.inputs]),
    ),
    tool(
      "sweep_elevation",
      "Margin across elevation and the minimum elevations for 0 dB and for the target margin, with optional overrides.",
      { inputs: overrides.optional() },
      async (args) => run("sweep_elevation", args, [args.inputs]),
    ),
    tool(
      "try_change",
      "Apply `changes` (optionally on top of `base_changes`) and return the margin before and after. To switch " +
        "modulation or coding, set only `modulation`: the tabulated required Eb/N0 is then used.",
      { changes: overrides, base_changes: overrides.optional() },
      async (args) => run("try_change", args, [args.changes, args.base_changes]),
    ),
  ],
});

// ---- The agent -----------------------------------------------------------------------------

const proposalSchema = z.toJSONSchema(
  z.object({
    changes: PartialLinkInputsSchema.describe("All changes relative to the scenario, combined"),
    reasoning: z.array(z.string()).max(5).describe("At most 5 short bullets"),
  }),
  { target: "draft-7" },
) as Record<string, unknown>;
delete proposalSchema.$schema;

const limits = [
  `Fixed by the scenario (do not change): ${LOCKED_FIELDS.join(", ")}.`,
  constraints.maxPowerW !== undefined ? `Transmit power must not exceed ${constraints.maxPowerW} W.` : null,
].filter(Boolean);

const systemPrompt = [
  "You are an RF engineer optimising a CubeSat radio link with the LinkWise calculator tools.",
  "Goal: reach the target margin at the given elevation with the fewest, most realistic changes for a student CubeSat team.",
  "Rules:",
  "- Every number you rely on must come from a tool call. Never calculate margins yourself.",
  "- Measure the scenario first, then test candidate changes with try_change, then confirm the final combined set with compute_link.",
  "- Prefer one change if it is enough. Prefer changes a student team can make: coding, data rate, ground antenna gain, losses, then power.",
  "- There is no cost model; judge realism from typical CubeSat hardware.",
  ...limits.map((l) => `- ${l}`),
  "Finish with the structured output: `changes` holds every changed field relative to the scenario (combined), and `reasoning` at most 5 short bullets.",
].join("\n");

const prompt =
  `Preset: ${preset.id} (${preset.name}${preset.example ? ", example values" : ""}).\n` +
  `Target: ${targetMarginDb} dB margin at ${atElevationDeg}° elevation.\n` +
  `Find the changes that reach it.`;

const model = claudeModel();
console.error(`link-doctor · ${preset.id} · target ${targetMarginDb} dB at ${atElevationDeg}° · model ${model}`);

async function main() {
  let structured: unknown;
  let summary: { turns: number; costUsd: number } | undefined;

  for await (const message of query({
    prompt,
    options: {
      model,
      systemPrompt,
      mcpServers: { linkwise: calculator },
      // Only the calculator: no project/user MCP servers and no claude.ai connectors, whose tool
      // definitions would otherwise be added to every request (one run grew to ~500k cached tokens).
      strictMcpConfig: true,
      env: { ...process.env, ENABLE_CLAUDEAI_MCP_SERVERS: "false" },
      tools: [],
      allowedTools: ["mcp__linkwise__compute_link", "mcp__linkwise__sweep_elevation", "mcp__linkwise__try_change"],
      permissionMode: "dontAsk",
      settingSources: [],
      persistSession: false,
      maxTurns: 20,
      maxBudgetUsd,
      outputFormat: { type: "json_schema", schema: proposalSchema },
    },
  })) {
    if (process.env.LINK_DOCTOR_DEBUG) {
      mkdirSync("reports", { recursive: true });
      const m = message as { type: string; subtype?: string; message?: { usage?: unknown; content?: unknown } };
      const line = { type: m.type, subtype: m.subtype, bytes: JSON.stringify(message).length, usage: m.message?.usage, head: JSON.stringify(m.message?.content ?? message).slice(0, 300) };
      writeFileSync(join("reports", "debug.jsonl"), JSON.stringify(line) + "\n", { flag: "a" });
    }
    if (message.type === "assistant") {
      for (const block of message.message.content) {
        if (block.type === "tool_use") console.error(`  → ${block.name.replace("mcp__linkwise__", "")} ${JSON.stringify(block.input)}`);
      }
    } else if (message.type === "result") {
      summary = { turns: message.num_turns, costUsd: message.total_cost_usd };
      for (const [m, u] of Object.entries(message.modelUsage)) {
        console.error(
          `  usage ${m}: in ${u.inputTokens}, cache write ${u.cacheCreationInputTokens}, cache read ${u.cacheReadInputTokens}, out ${u.outputTokens}, ~$${u.costUSD.toFixed(3)}`,
        );
      }
      if (message.subtype !== "success") fail(`Agent stopped: ${message.subtype}. ${message.errors.join("; ")}`, 1);
      structured = message.structured_output;
    }
  }

  // ---- Independent check and report ----------------------------------------------------------

  const proposal = (structured ?? {}) as { changes?: unknown; reasoning?: string[] };
  const check = verifyProposal(scenario, proposal.changes, constraints);
  const rows = check.inputs ? changedFields(scenario, check.inputs) : [];

  console.log(`\nBefore: ${check.marginBeforeDb.toFixed(2)} dB at ${atElevationDeg}° (target ${targetMarginDb} dB)\n`);
  console.log(formatChangeTable(rows));
  if (check.marginAfterDb !== null) {
    console.log(`\nFinal margin (recomputed by LinkWise, not the model): ${check.marginAfterDb.toFixed(2)} dB`);
  }
  console.log(check.ok ? "Target met." : `Target NOT met${check.violation ? `: ${check.violation}` : "."}`);
  if (proposal.reasoning?.length) console.log("\nReasoning:\n" + proposal.reasoning.map((r) => `- ${r}`).join("\n"));
  console.error(`\n${toolCalls.length} tool calls · ${summary?.turns ?? "?"} turns · ~$${summary?.costUsd.toFixed(3) ?? "?"}`);

  if (flags.json) {
    mkdirSync("reports", { recursive: true });
    const file = join("reports", `doctor-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    const report = {
      preset: preset.id,
      target: { marginDb: targetMarginDb, elevationDeg: atElevationDeg },
      constraints,
      model,
      marginBeforeDb: check.marginBeforeDb,
      changes: rows,
      finalInputs: check.inputs,
      finalMarginDb: check.marginAfterDb,
      targetMet: check.ok,
      violation: check.violation,
      reasoning: proposal.reasoning ?? [],
      toolCalls,
      turns: summary?.turns,
      estimatedCostUsd: summary?.costUsd,
    };
    writeFileSync(file, JSON.stringify(report, null, 2));
    console.error(`Report written to ${file}`);
  }

  process.exit(check.ok ? 0 : 1);
}

main().catch((err) => {
  console.error("link-doctor failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
