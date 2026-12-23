# Claude features used to build LinkWise

Tick a feature on the submission form only if this file has a real entry for it. Rows marked "unconfirmed" need the user to confirm the use and add evidence.

| Feature | Used? | What for | Evidence (file / link / screenshot) |
|---|---|---|---|
| Claude.ai chat | unconfirmed | Ideation: picked this project from the Claude Showcase review | (chat link) |
| Claude in Chrome | unconfirmed | Read the Claude Showcase gallery while choosing the project; end-to-end test of the deployed site (H5) | |
| Claude Code | yes | Built the repo from LINKWISE_BUILD_SPEC.md in the VS Code extension | git history |
| Claude API | yes | Link Doctor route (/api/doctor): streaming tool-use loop | app/api/doctor/route.ts, docs/evidence/doctor-live-2026-12-23.ndjson |
| Claude Agent SDK | yes | link-doctor CLI optimiser | agent/link-doctor.ts, docs/evidence/agent-*.json |
| MCP or connectors | yes (Vercel connector) | Vercel connector in Claude Code: found and fixed the Link Doctor 503; linkwise-mcp server (P6) to come | log 2026-12-23; mcp/server.ts, .mcp.json |
| Skills | | link-budget-review skill | .claude/skills/ |
| Claude Design | | UI mockup before build (H2) | |
| Artifacts / Claude Pages | | Published project explainer page (H6) | |
| Claude Sheets | | Validation sheet comparing hand calcs vs app (H3) | |
| Claude Docs | | User guide (H7) | |
| Claude Slides | | 5-slide demo deck (H8) | |
| Claude Whiteboard | | Architecture diagram (H4) | |
| Projects | | claude.ai Project holding this spec + notes (H1) | |
| Claude Science | | (optional) validation plots vs reference (H9) | |
| Voice mode | | only if genuinely used | |

## Log

- 2026-12-22 · Claude Code (VS Code extension): read the spec, installed Node.js, scaffolded Next.js 16 + Tailwind + Vitest (P1).
- 2026-12-22 · Claude Code: wrote the calculation core `lib/linkbudget/` and 50 Vitest tests (§4.6 vectors, validation, sweep, share links, theoretical checks of the uncoded Eb/N0 table). It found and fixed a 0.1° rounding bug in `minElevationForMargin` (P2). Evidence: `npm test`.
- 2026-12-22 · Claude Code: created the public GitHub repo with `gh` and pushed.
- 2026-12-22 · Claude Code: built the web UI (P3): calculator, presets, collapsible inputs with tooltips, results card, Recharts margin chart, sensitivity bars, share links, localStorage, About page. There was no Claude Design mockup and no frontend-design skill in the session, so Claude Code did the design itself. It checked the page in headless Edge via the DevTools protocol (360 px mobile and desktop, light and dark), which caught a share-link restore bug that it then fixed.
- 2026-12-22 · Claude Code: wrote the Link Doctor (P5): `app/api/doctor/route.ts` runs a streaming Claude API tool-use loop (Messages API via `@anthropic-ai/sdk`, model from `ANTHROPIC_MODEL`, default `claude-sonnet-5-5`, server-side refusal fallback) over three calculator tools, plus `components/DoctorPanel.tsx`. Tested without a real key: 503, 400, 413 and 429 guards, a clean auth-error stream, and no secrets in the logs. **A diagnosis against the real API has not been run yet.**
- 2026-12-23 · Claude Code + Vercel connector: the live Link Doctor returned 503. Through the claude.ai Vercel connector, Claude Code listed the project's env vars and deployments and found that `ANTHROPIC_API_KEY` (Production) had been saved about 37 minutes after the current production build. Env vars only reach a build made after they are saved, so it triggered a production redeploy of the same commit. The route then stopped returning 503.
- 2026-12-23 · Claude API: first real diagnosis on https://linkwise-mu.vercel.app (UHF downlink preset; question: "smallest set of changes for a 10 dB margin at 10°"). The model was `claude-sonnet-5-5`. It made 6 tool calls (compute_link ×1, try_change ×4, sweep_elevation ×1). Every margin it quoted (7.35, 10.36, 10.36, 10.35, 12.45, 8.59 dB) matches `computeLink` exactly. Raw stream: `docs/evidence/doctor-live-2026-12-23.ndjson`. Two fixes followed: a paragraph break between tool rounds, and the `try_change` description now tells the model to use the tabulated Eb/N0 when it switches coding (it had assumed 4.5 dB rather than the table's 4.4).
- 2026-12-23 · Claude Code: wrote the `linkwise` MCP server (P6): `mcp/tools.ts` and `mcp/server.ts` (`@modelcontextprotocol/sdk`, stdio), and `.mcp.json`. Checked with an MCP SDK stdio client: it lists 4 tools, `compute_link_budget` on the Case B preset returns 8.38 dB, and invalid input is rejected. **The Claude Code acceptance prompt has not been run yet** (it needs a new session that loads `.mcp.json`).
- 2026-12-23 · Claude Code: wrote the `link-budget-review` skill (P7) in `.claude/skills/`. Its fallback command was tested (Case A without polarisation loss gives 10.35 dB, 3 dB too optimistic). **The trigger test has not been run yet** (it needs a new session).
- 2026-12-23 · Claude Code: wrote the `link-doctor` agent CLI (P8) on `@anthropic-ai/claude-agent-sdk` (in-process MCP tools, no built-in tools, structured output, $1 budget cap). The CLI recomputes the final proposal with `computeLink`. Argument and key guards were tested. **A run against the real API has not happened yet.**
- 2026-12-23 · Claude Code: README, `docs/validation.md`, and a Lighthouse pass. Live mobile performance went from 70 to a median of 82 by lazy-loading the chart. Desktop scores 96–98, and accessibility is 100 on both.
- 2026-12-23 · Claude Agent SDK: first real runs of `link-doctor` (model `claude-sonnet-5-5`).
  - Spec acceptance (`--preset uhf-uplink --target-margin 10 --at-elevation 5`): the agent measured 21.28 dB and proposed no change. Target met.
  - Real optimisation (`--preset uhf-downlink --target-margin 10 --at-elevation 5 --max-power-w 2`): baseline 5.58 dB. The agent tested halving the data rate (8.59 dB, not enough) and RS + convolutional coding, then proposed the coding change. The CLI recomputed it at 12.68 dB.
  - A separate `computeLink` run gives the same values (21.28 and 12.68 dB). Reports: `docs/evidence/agent-uhf-uplink-2026-12-23.json` and `agent-uhf-downlink-2026-12-23.json`.
  - Problem found along the way: two earlier runs hit the budget cap (estimated about $1 and $2.07). The Agent SDK's Claude Code process had loaded the user's claude.ai connectors mid-run, and their tool definitions pushed one request to about 515k cached tokens. Fixed with `strictMcpConfig: true` and `ENABLE_CLAUDEAI_MCP_SERVERS=false`; the same run then cost about $0.02.
