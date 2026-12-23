# LinkWise — context for Claude Code

CubeSat RF link-budget calculator. Full spec: `LINKWISE_BUILD_SPEC.md`. Deadline: deployed and submitted by **25 Dec 2026**.

## Stack
Next.js 16 (App Router, TS strict) · Tailwind 4 · Recharts 3 · Vitest · zod 4 · `@anthropic-ai/sdk` (Link Doctor route) · `@modelcontextprotocol/sdk` (stdio MCP server) · `@anthropic-ai/claude-agent-sdk` (CLI agent) · tsx · Vercel.

Next.js 16 differs from older versions: read `node_modules/next/dist/docs/` before writing pages or routes (see `AGENTS.md`).

## Commands
- `npm test`: Vitest on the calculation core (must pass before any UI change)
- `npm run dev` / `npm run build`
- `npm run mcp`: linkwise MCP server (stdio)
- `npm run doctor -- --preset uhf-uplink --target-margin 6 --at-elevation 10`: Agent SDK optimiser

## Rules
- `lib/linkbudget/` is pure (no I/O) and is shared by the web app, the API route, the MCP server and the agent. Its results must match the test vectors in spec §4.6 within ±0.05 dB. Never change an equation without the tests passing.
- Model IDs come only from `lib/config.ts` (env `ANTHROPIC_MODEL`). `ANTHROPIC_API_KEY` is server-only: never put it in client code, logs or git.
- Append to `CLAUDE_USAGE.md` only for Claude features that were actually used, with evidence.
- Presets are example values; never invent a real team's parameters.

## Decisions made after the spec
- `direction` is a label only; the same equations apply both ways.
- Choosing a modulation sets `requiredEbN0Db` from the table; editing it by hand switches modulation to `custom`.
- `sensitivity()` levers: tx power ×2, G_tx +3 dB, G_rx +3 dB, data rate ÷2, T_sys ÷2, plus −1 dB on tx line loss, rx line loss and pointing loss.
- UHF uplink preset (`uhf-uplink`) keeps 500 km, 10°, 437 MHz and impl 2.0 from Case A; required Eb/N0 13.4 (non-coherent BFSK).
- "Min usable elevation" in the MCP tool means the elevation where margin reaches the input's `targetMarginDb`; 0 dB is reported too.
- The agent has no cost model: it prefers the fewest, most realistic changes within its CLI constraints.
- `/api/doctor` streams newline-delimited JSON events (`text`, `tool`, `done`, `error`).
- `.mcp.json` runs the server with `node --import tsx mcp/server.ts` rather than `npx tsx`, so it works on Windows without a `cmd /c` wrapper. MCP tool logic lives in `mcp/tools.ts` (pure, tested); `mcp/server.ts` only registers it.
- The `link-doctor` agent may not change the scenario (`direction`, `altitudeKm`, `elevationDeg`, `freqMHz`, `targetMarginDb`); its tools refuse such changes and `--max-power-w`. After the agent finishes, the CLI recomputes its proposal with `computeLink` and only prints that margin. It reads `ANTHROPIC_API_KEY` from the environment or `.env.local`, has no built-in tools, and caps spend with `maxBudgetUsd: 1`.
- The agent sets `strictMcpConfig: true` and `ENABLE_CLAUDEAI_MCP_SERVERS=false`. Without them, the Agent SDK's Claude Code process loaded the user's claude.ai connectors partway through a run, and their tool definitions pushed one request to about 515k cached tokens (around $2). Set `LINK_DOCTOR_DEBUG=1` to log each message's size and usage to `reports/debug.jsonl`.
