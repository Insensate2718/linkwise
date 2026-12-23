import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  EBN0_INPUT_SHAPE,
  LINK_INPUT_SHAPE,
  SWEEP_INPUT_SHAPE,
  computeLinkBudgetTool,
  listPresetsTool,
  requiredEbN0Tool,
  sweepElevationTool,
} from "./tools";

/**
 * linkwise MCP server (stdio). Exposes the LinkWise calculator to Claude Code and
 * Claude Desktop. stdout carries the MCP protocol, so diagnostics go to stderr only.
 */

const server = new McpServer(
  { name: "linkwise", version: "1.0.0" },
  {
    instructions:
      "CubeSat RF link-budget calculator. Use these tools for every link-budget number instead of " +
      "calculating by hand. Missing inputs fall back to LinkWise Case A (UHF downlink, 500 km, 10°, 437 MHz).",
  },
);

const readOnly = { readOnlyHint: true, openWorldHint: false } as const;

server.registerTool(
  "compute_link_budget",
  {
    title: "Compute link budget",
    description:
      "Compute a CubeSat RF link budget: slant range, FSPL, EIRP, G/T, C/N0, Eb/N0 and margin. All inputs " +
      "are optional; missing fields fall back to Case A. Setting `modulation` without `requiredEbN0Db` uses " +
      "the tabulated value. Returns a text budget table and the full result as JSON.",
    inputSchema: LINK_INPUT_SHAPE,
    annotations: readOnly,
  },
  async (args) => computeLinkBudgetTool(args),
);

server.registerTool(
  "sweep_elevation",
  {
    title: "Sweep elevation",
    description:
      "Margin from 0° to 90° elevation for a link (same inputs as compute_link_budget, plus `step` in degrees). " +
      "Reports the minimum usable elevation (margin ≥ targetMarginDb) and where margin reaches 0 dB.",
    inputSchema: SWEEP_INPUT_SHAPE,
    annotations: readOnly,
  },
  async (args) => sweepElevationTool(args),
);

server.registerTool(
  "list_presets",
  {
    title: "List presets",
    description: "List LinkWise's presets (example values, not any real team's parameters) with their inputs.",
    annotations: readOnly,
  },
  async () => listPresetsTool(),
);

server.registerTool(
  "required_ebn0",
  {
    title: "Required Eb/N0",
    description: "Tabulated required Eb/N0 (dB, BER 1e-5) for a modulation and coding key.",
    inputSchema: EBN0_INPUT_SHAPE,
    annotations: readOnly,
  },
  async (args) => requiredEbN0Tool(args),
);

async function main() {
  await server.connect(new StdioServerTransport());
  console.error("linkwise MCP server running on stdio");
}

main().catch((err) => {
  console.error("linkwise MCP server failed:", err);
  process.exit(1);
});
