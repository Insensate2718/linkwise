# LinkWise

**CubeSat RF link budgets that explain themselves.** LinkWise computes the radio link budget of a CubeSat downlink or uplink and plots the margin across a ground-station pass. Its Claude-powered **Link Doctor** finds what limits the link and tests fixes by rerunning the real calculator, so every number it quotes is computed, not guessed. The same calculator also ships as an **MCP server** for Claude Code and Claude Desktop, and as an **Agent SDK optimiser** on the command line. It is built for student satellite teams.

**Live app:** https://linkwise-mu.vercel.app · **Method and equations:** https://linkwise-mu.vercel.app/about

![LinkWise calculator showing a 7.35 dB margin for the UHF downlink example](docs/screenshot.png)

## Features

- **Live link budget:** slant range, free-space path loss, EIRP, G/T, C/N0, Eb/N0 and margin. They update as you type, with a line-by-line budget table.
- **Margin across the pass:** a chart from 0° to 90° elevation, plus the lowest elevation that meets your target margin.
- **What each change buys you:** the margin gained by doubling power, halving the data rate, adding 3 dB of antenna gain and similar single changes.
- **Presets and share links:** UHF downlink, S-band downlink and UHF uplink examples (example values, not any real team's), plus "My mission". Copy a link that restores your exact inputs.
- **Link Doctor (Claude API):** explains the limiting factor and tests fixes through calculator tools.
- **`linkwise` MCP server:** `compute_link_budget`, `sweep_elevation`, `list_presets` and `required_ebn0` for Claude Code and Claude Desktop.
- **`link-doctor` agent (Claude Agent SDK):** finds the fewest realistic changes that reach a target margin, and checks its own answer with the calculator.
- **`link-budget-review` skill:** lets Claude Code review a link budget you paste and flag common mistakes.

## Run it locally

Requires Node.js 20.12 or later.

```bash
npm install
npm test          # 71 tests, including the hand-calculated vectors
npm run dev       # http://localhost:3000
```

The calculator works without any API key. For the Link Doctor and the agent, copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY`. `ANTHROPIC_MODEL` is optional and defaults to `claude-sonnet-5-5`. The key is only read on the server and by the CLI.

## MCP server

**Claude Code:** the repo's `.mcp.json` registers the server. Open Claude Code in this folder, approve the `linkwise` server, then ask:

> Use the linkwise tools to compute Case B and tell me the margin.

**Claude Desktop:** add this to `claude_desktop_config.json`, replacing the path with your clone's absolute path:

```json
{
  "mcpServers": {
    "linkwise": {
      "command": "node",
      "args": [
        "/absolute/path/to/linkwise/node_modules/tsx/dist/cli.mjs",
        "/absolute/path/to/linkwise/mcp/server.ts"
      ]
    }
  }
}
```

On Windows, use forward slashes, for example `C:/Users/you/linkwise/mcp/server.ts`. You can also run the server directly with `npm run mcp`. It speaks MCP over stdio.

## Agent CLI

```bash
npm run doctor -- --preset uhf-downlink --target-margin 10 --at-elevation 5 --max-power-w 2 --json
```

The agent's only tools are the LinkWise calculator, with no file or shell access. It may not change the scenario (elevation, frequency, altitude, target), and it respects `--max-power-w`. When it finishes, the CLI recomputes the proposal itself and prints a before/after table and the final margin. `--json` also writes `reports/doctor-<timestamp>.json`. Each run is capped at $1 of API spend by default (`--max-budget-usd` changes it); a typical run costs about $0.02.

## Validation

All results match the hand-calculated test vectors to within 0.004 dB (the tolerance is 0.05 dB). Case A gives a 7.35 dB margin and Case B gives 8.38 dB. In its first live run, every margin the Link Doctor quoted matched the calculator exactly. Details are in [docs/validation.md](docs/validation.md).

## How it is built

- Next.js 16 (App Router), TypeScript, Tailwind CSS 4 and Recharts, deployed on Vercel.
- `lib/linkbudget/` is a pure calculation core with zod-validated inputs. The web app, the API route, the MCP server and the agent all use it.
- `app/api/doctor/route.ts` runs a streaming Claude API tool-use loop. It is rate-limited and size-limited, and the key stays on the server.
- `mcp/` holds the MCP server (`@modelcontextprotocol/sdk`, stdio).
- `agent/` holds the optimiser (`@anthropic-ai/claude-agent-sdk`, in-process tools).

## Built with Claude

| Claude feature | What it was used for |
|---|---|
| Claude Code | Built the whole repo from the build spec: calculator, tests, UI, API route, MCP server, agent and skill |
| Claude API | The Link Doctor (`/api/doctor`): a streaming tool-use loop over the calculator |
| MCP and connectors | The `linkwise` MCP server. Claude Code also used the Vercel connector to find and fix a missing-environment-variable deployment problem |
| Claude Agent SDK | The `link-doctor` optimiser CLI |
| Skills | The `link-budget-review` skill in `.claude/skills/` |

[CLAUDE_USAGE.md](CLAUDE_USAGE.md) is the dated log of each use, with evidence.

## Limits

LinkWise uses a free-space model with lumped losses (atmospheric, polarisation, pointing) and textbook required Eb/N0 values. It does not model rain fade, gaseous absorption, antenna patterns, Doppler or interference. Check critical links against your radio's datasheet.
