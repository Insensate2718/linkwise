# LinkWise — CubeSat Link Budget Copilot
## Complete build spec for Claude Code (Opus 5.6)

> **How to use this file:** put it in an empty folder, run `claude` in that folder, and say:
> *"Read LINKWISE_BUILD_SPEC.md and build the project end to end, phase by phase. Run the tests after every phase. Stop and tell me only at the points marked 🧑 HUMAN STEP."*

---

## 0. Instructions to Claude Code (read first)

1. **Hard deadline: the project must be deployed and submitted by 25 Dec 2026.** Build in the phase order in §12. Each phase has to leave the app in a working, deployable state. If time runs short, cut from the bottom of the phase list, never from the core.
2. **Correctness beats features.** The RF calculations must match the test vectors in §4.6 to within ±0.05 dB. Don't build any UI until `npm test` passes on the calculation core.
3. **Don't guess APIs from memory.** Before writing code for the Anthropic TypeScript SDK, the Claude Agent SDK, the MCP TypeScript SDK, Next.js or Recharts, check the current docs or the installed package's type definitions. These libraries change often. Model IDs live in an env var (§7.1) and are never hardcoded in more than one place.
4. **The API key stays on the server.** `ANTHROPIC_API_KEY` must never appear in client code, the git history or logs.
5. **Keep `CLAUDE_USAGE.md` (§11) up to date.** Every time a Claude product or feature is actually used, append a line saying what it was used for and where the evidence is. The submission form is filled from this file. Don't log anything that didn't happen.
6. Create a `CLAUDE.md` in the repo root with a short summary of this spec (stack, commands, the rule about the calculation core, the test command) so later sessions get the context.
7. Use small, frequent git commits with clear messages.

---

## 1. Product summary

**LinkWise** is a web app that computes the **RF link budget** of a CubeSat downlink and uplink. It shows how the margin changes across a ground-station pass, and a Claude-powered **"Link Doctor"** explains what limits the link and tests fixes by actually rerunning the calculator.

**Users:** student satellite teams (university CubeSat teams such as BITS Pilani's Team Anant), amateur radio operators, and RF students.

**The problem it solves:** link budgets usually live in fragile spreadsheets (the AMSAT/IARU sheet is the common one). They're hard to share, hard to sweep, and they don't tell a student *why* a link fails or *what to change*.

**The same calculation core powers four surfaces:**
| Surface | What it is | Claude feature it demonstrates |
|---|---|---|
| Web app (Next.js on Vercel) | Calculator, elevation sweep chart, presets, share link | Claude Code (built with it) |
| Link Doctor panel | A server route that runs a Claude tool-use loop over the calculator | **Claude API** |
| `linkwise-mcp` | An MCP server exposing the calculator as tools to Claude Code and Claude Desktop | **MCP** |
| `link-doctor` CLI agent | An autonomous agent that optimises a link to a target margin | **Claude Agent SDK** |
| `.claude/skills/link-budget-review` | A Claude Code skill for reviewing link budgets | **Skills** |

---

## 2. Tech stack

- **Next.js (App Router, latest stable) + TypeScript (strict)**
- **Tailwind CSS** for styling
- **Recharts** for the elevation-sweep chart
- **Vitest** for unit tests
- **zod** for input validation, shared by the API route, the MCP server and the agent
- **@anthropic-ai/sdk** for the Link Doctor API route
- **@modelcontextprotocol/sdk** for the MCP server (stdio transport)
- **@anthropic-ai/claude-agent-sdk** for the CLI agent
- **tsx** to run the TypeScript scripts
- Deployed on **Vercel**

---

## 3. Repository layout

```
linkwise/
├── CLAUDE.md
├── CLAUDE_USAGE.md               # feature-usage evidence log (§11)
├── README.md
├── LINKWISE_BUILD_SPEC.md        # this file
├── package.json
├── .env.example                  # ANTHROPIC_API_KEY=, ANTHROPIC_MODEL=
├── lib/
│   └── linkbudget/
│       ├── constants.ts          # Earth radius, Boltzmann, etc.
│       ├── types.ts              # LinkInputs, LinkResult, zod schemas
│       ├── geometry.ts           # slant range
│       ├── budget.ts             # computeLink(), sweepElevation(), minElevationForMargin()
│       ├── modulation.ts         # required Eb/N0 table
│       ├── presets.ts            # example presets
│       ├── share.ts              # encode/decode inputs to URL
│       └── __tests__/budget.test.ts
├── app/
│   ├── layout.tsx
│   ├── page.tsx                  # main calculator
│   ├── about/page.tsx            # method, equations, references
│   └── api/doctor/route.ts       # Link Doctor (Claude API tool-use loop)
├── components/
│   ├── InputPanel.tsx
│   ├── ResultsCard.tsx           # line-by-line budget table
│   ├── MarginChart.tsx           # margin vs elevation
│   ├── PresetPicker.tsx
│   └── DoctorPanel.tsx
├── mcp/
│   └── server.ts                 # linkwise-mcp (stdio)
├── agent/
│   └── link-doctor.ts            # Claude Agent SDK CLI
├── .claude/
│   └── skills/
│       └── link-budget-review/
│           └── SKILL.md
└── docs/
    └── validation.md             # test vectors and hand checks
```

---

## 4. RF calculation core (`lib/linkbudget/`) — most important part

Everything is in **dB units** unless stated otherwise. All functions are **pure** (no I/O) so the web app, the MCP server and the agent can share them.

### 4.1 Constants
```
R_E          = 6371.0 km        (mean Earth radius)
k_dB         = -228.6 dBW/K/Hz  (Boltzmann constant, 10·log10(1.380649e-23))
C            = 299792.458 km/s
```

### 4.2 Inputs (`LinkInputs`, validated with zod)
| Field | Unit | Default (downlink UHF example) | Valid range |
|---|---|---|---|
| `direction` | `"downlink"` / `"uplink"` | downlink | — |
| `altitudeKm` | km | 500 | 160–2000 |
| `elevationDeg` | deg | 10 | 0–90 |
| `freqMHz` | MHz | 437 | 30–40000 |
| `txPowerW` | W | 1.0 | 0.001–1000 |
| `txLineLossDb` | dB | 1.0 | 0–20 |
| `txAntennaGainDbi` | dBi | 0.0 | −10–60 |
| `atmLossDb` | dB | 1.0 | 0–30 (atmospheric + ionospheric, user-entered) |
| `polLossDb` | dB | 3.0 | 0–30 (3 dB is typical for linear↔circular) |
| `pointingLossDb` | dB | 0.5 | 0–20 |
| `rxAntennaGainDbi` | dBi | 14.0 | −10–70 |
| `rxLineLossDb` | dB | 1.5 | 0–20 |
| `systemNoiseTempK` | K | 500 | 10–10000 |
| `dataRateBps` | bit/s | 9600 | 1–1e9 |
| `modulation` | enum key from §4.4 | `bpsk_uncoded` | — |
| `requiredEbN0Db` | dB | from the modulation table, user-overridable | −2–30 |
| `implementationLossDb` | dB | 2.0 | 0–10 |
| `targetMarginDb` | dB | 3.0 | 0–20 |

### 4.3 Equations (implement exactly these)

**Slant range** (spherical Earth, ε = elevation):
```
d = sqrt( (R_E + h)^2 − (R_E·cos ε)^2 ) − R_E·sin ε        [km]
```

**Free-space path loss:**
```
FSPL = 20·log10(d_km) + 20·log10(f_MHz) + 32.45             [dB]
```

**Transmit power:** `P_t(dBW) = 10·log10(P_W)`

**EIRP:** `EIRP = P_t − L_txline + G_tx`                         [dBW]

**Total propagation loss:** `L_total = FSPL + L_atm + L_pol + L_point` [dB]

**Received isotropic power:** `P_iso = EIRP − L_total`           [dBW]

**Receive figure of merit:** `G/T = G_rx − L_rxline − 10·log10(T_sys)`  [dB/K]

**Carrier-to-noise density:** `C/N0 = EIRP − L_total + G/T − k_dB` (that is, `+ 228.6`) [dB-Hz]

**Received carrier power** (for display): `C = P_iso + G_rx − L_rxline` [dBW]; also show it in dBm (`+30`).

**Eb/N0:** `Eb/N0 = C/N0 − 10·log10(R_b)`                       [dB]

**Link margin:** `Margin = Eb/N0 − (Eb/N0)_req − L_impl`        [dB]

**Status:** `margin ≥ targetMargin` → "Closes with margin" (green); `0 ≤ margin < target` → "Marginal" (amber); `margin < 0` → "Does not close" (red).

### 4.4 Required Eb/N0 table (`modulation.ts`)
Typical textbook values at **BER = 1e-5** (Sklar, *Digital Communications*). Show them as **defaults the user can override**, with a visible note that the real value depends on the radio and the coding. **Check each value against a reference while building, and update the table and the note if any differs.**

| key | Label | Required Eb/N0 (dB) |
|---|---|---|
| `bpsk_uncoded` | BPSK / QPSK, uncoded | 9.6 |
| `bfsk_coherent` | BFSK, coherent | 12.6 |
| `bfsk_noncoherent` | BFSK / GFSK, non-coherent | 13.4 |
| `bpsk_conv_r12` | BPSK + convolutional r=1/2, K=7, soft decision | 4.4 |
| `bpsk_rs_conv` | BPSK + RS(255,223) + conv r=1/2 (concatenated) | 2.5 |
| `custom` | Custom | user value |

### 4.5 Derived functions
- `computeLink(inputs): LinkResult` returns every intermediate value: `slantRangeKm, fsplDb, txPowerDbw, eirpDbw, totalLossDb, pIsoDbw, gOverTDbK, cn0DbHz, rxPowerDbm, ebN0Db, marginDb, status`, plus an ordered `lines[]` array (`{label, value, unit, sign}`) for the budget table.
- `sweepElevation(inputs, step=1): {elevationDeg, marginDb, slantRangeKm}[]` covers 0–90°.
- `minElevationForMargin(inputs, marginDb): number | null` gives the lowest elevation where margin ≥ marginDb (by sweep plus bisection to 0.1°), or `null` if it never closes.
- `sensitivity(inputs)`: the margin change for +1 dB / ×2 changes to each adjustable parameter (tx power ×2, G_tx +3 dB, G_rx +3 dB, data rate ÷2, T_sys ÷2). The Link Doctor uses this.

### 4.6 Test vectors (must pass, tolerance ±0.05 dB / ±0.5 km)

**Geometry and FSPL, h = 500 km, f = 437 MHz**
| Elevation | Slant range (km) | FSPL (dB) |
|---|---|---|
| 0° | 2573.1 | 153.47 |
| 10° | 1694.6 | 149.84 |
| 90° | 500.0 | 139.24 |

**Case A — UHF downlink (the default inputs in §4.2)**
1 W, L_tx 1.0, G_tx 0 dBi, ε = 10°, L_atm 1.0, L_pol 3.0, L_point 0.5, G_rx 14 dBi, L_rx 1.5, T_sys 500 K, 9600 bps, required 9.6, impl 2.0
| Quantity | Expected |
|---|---|
| EIRP | −1.00 dBW |
| G/T | −14.49 dB/K |
| C/N0 | 58.77 dB-Hz |
| Eb/N0 | 18.95 dB |
| Margin | **7.35 dB** |

**Case B — S-band downlink**
f = 2245 MHz, 2 W, L_tx 1.0, G_tx 6 dBi, ε = 10°, h = 500 km, L_atm 0.5, L_pol 0.5, L_point 1.0, G_rx 30 dBi, L_rx 1.0, T_sys 300 K, 1 Mbps, required 4.4, impl 2.0
| Quantity | Expected |
|---|---|
| FSPL | 164.06 dB |
| EIRP | 8.01 dBW |
| G/T | 4.23 dB/K |
| C/N0 | 74.78 dB-Hz |
| Eb/N0 | 14.78 dB |
| Margin | **8.38 dB** |

Also test: validation rejects out-of-range inputs; `minElevationForMargin` returns `null` when even 90° fails; margin falls monotonically as elevation goes from 90° to 0° for a fixed config.

### 4.7 Presets (`presets.ts`)
1. **UHF telemetry downlink (example)** = Case A
2. **S-band payload downlink (example)** = Case B
3. **UHF command uplink (example):** ground 25 W, L_tx 2 dB, G_tx 14 dBi; satellite G_rx 0 dBi, L_rx 1 dB, T_sys 1000 K; 1200 bps, `bfsk_noncoherent`; other losses as in Case A
4. **My mission (blank):** every field editable, with the note "Enter your team's real values". **Never invent a real team's parameters.**

Label every example preset in the UI as *example values*.

### 4.8 Share links (`share.ts`)
Encode `LinkInputs` as compact base64url JSON in the URL hash (`#s=...`). Loading a URL with `#s=` restores the inputs. Add a "Copy share link" button.

---

## 5. Web UI

### 5.1 Layout (`app/page.tsx`)
- **Header:** "LinkWise" wordmark, the tagline "Link budgets that explain themselves", and links to About and GitHub.
- **Left column (on desktop, stacked on mobile):** `PresetPicker`, then `InputPanel`, grouped into collapsible sections: *Orbit & geometry*, *Transmitter*, *Path losses*, *Receiver*, *Signal*. Every input has its unit beside it and a tooltip with a one-line definition.
- **Right column:**
  1. **ResultsCard:** a large margin figure with a status colour chip, then the full line-by-line budget table (each row with sign + / −, value and unit), C/N0, Eb/N0, received power in dBm, slant range.
  2. **MarginChart:** margin (dB) against elevation 0–90°, with horizontal lines at 0 dB and at the target margin, a marker at the current elevation, and an annotation "Closes above X°" from `minElevationForMargin`.
  3. **Sensitivity bars:** a horizontal bar for each lever showing the dB gained.
  4. **DoctorPanel** (§6).
- Recompute live on every input change (debounced at about 150 ms). Save inputs to `localStorage` (inside try/catch).
- **Design:** clean and technical, high contrast, works in dark and light mode. Use Inter or a similar font, and give numbers tabular figures. Fully responsive down to 360 px. Use the `frontend-design` skill if one is available in the session; if you do, log it in `CLAUDE_USAGE.md`. If a **Claude Design** mockup exists (🧑 HUMAN STEP H2), match its layout and palette.

### 5.2 About page
Shows every equation from §4.3 (rendered with KaTeX from a CDN, or as plain monospace), the assumptions (spherical Earth, free-space plus lumped losses, no rain fade modelling), the Eb/N0 table with its source, and references: Sklar *Digital Communications*; Wertz & Larson *Space Mission Analysis and Design*; the AMSAT/IARU link budget spreadsheet.

---

## 6. Link Doctor — Claude API (`app/api/doctor/route.ts`)

**Purpose:** the user clicks **"Diagnose my link"**. Claude gets the inputs and results, can call the real calculator as tools to try changes, and returns a short plain-English diagnosis with concrete fixes, each fix backed by a computed number.

### 6.1 Route contract
- `POST /api/doctor`, body `{ inputs: LinkInputs, question?: string }` (validated with zod; reject anything over 4 KB).
- The server runs a **tool-use loop** with the Anthropic Messages API (max 6 tool rounds), then **streams** the final text back to the client.
- Tools (executed on the server with the §4 core):
  - `compute_link(inputs)` → LinkResult (summary fields)
  - `sweep_elevation(inputs)` → min elevation for 0 dB and for the target margin
  - `try_change(base_inputs, changes: Partial<LinkInputs>)` → new margin and delta
- **Rate limit:** a simple in-memory limit per IP of 10 requests per 10 minutes (best effort on serverless; that's acceptable). Return 429 with a friendly message.
- If `ANTHROPIC_API_KEY` is missing, return 503 and have the UI show "Link Doctor is not configured". The rest of the app must work without the key.

### 6.2 System prompt (use verbatim, adjust only if needed)
```
You are Link Doctor, an RF communications engineer who reviews CubeSat link budgets for students.
You have tools that run the exact link-budget calculator the user sees. Never compute dB values in your head — call a tool.
Process: (1) call compute_link on the user's inputs; (2) identify the 1–2 terms that dominate the budget or limit the margin; (3) use try_change to test 2–4 realistic fixes (e.g. lower data rate, higher-gain ground antenna, better coding, more TX power, reduced line loss) respecting CubeSat constraints (a 3U CubeSat rarely exceeds ~2–5 W RF output; deployable antennas are low gain); (4) call sweep_elevation to report the minimum usable elevation.
Answer in under 180 words: one-line verdict, the limiting factor, then a ranked list of fixes with the computed margin each gives, and one caution about assumptions (e.g. the user-entered Eb/N0 or loss values). Use plain language a second-year student understands. Do not invent hardware part numbers.
```

### 6.3 DoctorPanel UI
A "Diagnose my link" button and an optional free-text question box ("Why does my uplink fail below 15°?"). The answer streams into a card. Show a small "Tools used: compute_link ×1, try_change ×3…" line. Disable the button while running, and handle errors and 429 gracefully.

---

## 7. Configuration

### 7.1 Environment (`.env.example`)
```
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-sonnet-5-6   # verify the current model ID in the Anthropic docs
```
One `lib/config.ts` reads these. Nothing else references model IDs.

---

## 8. `linkwise-mcp` — MCP server (`mcp/server.ts`)

A stdio MCP server built with `@modelcontextprotocol/sdk`, reusing the §4 core and its zod schemas.

**Tools:**
| Tool | Input | Output |
|---|---|---|
| `compute_link_budget` | LinkInputs (all optional; missing fields fall back to Case A defaults) | Full LinkResult as JSON plus a formatted text table |
| `sweep_elevation` | LinkInputs + `step` | Array of {elevation, margin} plus min usable elevation |
| `list_presets` | — | Preset names and values |
| `required_ebn0` | modulation key | dB value and label |

**Scripts and registration:**
- `npm run mcp` → `tsx mcp/server.ts`
- Add a `.mcp.json` in the repo root so Claude Code picks it up in this project:
  ```json
  { "mcpServers": { "linkwise": { "command": "npx", "args": ["tsx", "mcp/server.ts"] } } }
  ```
- In the README, document how to add it to Claude Desktop's config as well.
- **Acceptance test:** in a Claude Code session in this repo, ask "Use the linkwise tools to compute Case B and tell me the margin" and confirm it returns 8.38 dB. Log this in `CLAUDE_USAGE.md`.

---

## 9. `link-doctor` CLI — Claude Agent SDK (`agent/link-doctor.ts`)

An autonomous agent that **optimises a link to hit a target margin at a target elevation** with the fewest or cheapest changes.

- Built with `@anthropic-ai/claude-agent-sdk`. Expose the calculator as **in-process custom tools** (check the current SDK docs for the custom-tool or in-process MCP server API; at the time of writing that is `tool()` + `createSdkMcpServer()` passed to `query()`). Restrict the agent to these tools only (no file writes, no shell).
- Usage:
  ```
  npm run doctor -- --preset uhf-uplink --target-margin 6 --at-elevation 10 [--max-power-w 2] [--json]
  ```
- The agent's job: find a set of parameter changes within the given constraints that reaches the target. It reports a table of before and after, the final margin (taken from a tool call, never estimated), and its reasoning in 5 bullets or fewer.
- `--json` writes a machine-readable report to `reports/doctor-<timestamp>.json`.
- **Acceptance test:** running it on the UHF uplink preset with `--target-margin 10 --at-elevation 5` finishes and its final margin matches what `computeLink` gives for the proposed inputs.

---

## 10. Claude Code skill (`.claude/skills/link-budget-review/SKILL.md`)

Create this skill so any Claude Code session in the repo can review a link budget properly:

```markdown
---
name: link-budget-review
description: Review or sanity-check an RF link budget (CubeSat/LEO, UHF/VHF/S/X-band). Use when the user shares link budget numbers, a spreadsheet, or asks whether a link closes.
---
# Link budget review
1. Extract every term: Pt, line losses, antenna gains, FSPL inputs (altitude, elevation, frequency), atmospheric/polarisation/pointing losses, Tsys, data rate, modulation/coding, required Eb/N0, implementation loss.
2. Recompute with the linkwise MCP tools (`compute_link_budget`) — never in your head. If the MCP server is unavailable, run `npx tsx -e` against lib/linkbudget.
3. Flag common mistakes: FSPL at zenith instead of low elevation; missing polarisation loss (linear↔circular ≈ 3 dB); Tsys too optimistic for UHF in urban noise; mixing dBm and dBW; forgetting coding gain or double-counting it; data rate vs symbol rate confusion.
4. Report: verdict, margin at 10° and at 30°, minimum usable elevation, top 3 risks, top 3 fixes with computed margins.
```

**Acceptance:** in Claude Code, ask "review this link budget: …" with Case A numbers plus a deliberate mistake (no polarisation loss). The skill should trigger and flag it. Log this.

---

## 11. `CLAUDE_USAGE.md` — evidence log for the submission form

Create it with this template and keep it updated. **Tick a feature on the form only if this file has a real entry for it.**

```markdown
# Claude features used to build LinkWise

| Feature | Used? | What for | Evidence (file / link / screenshot) |
|---|---|---|---|
| Claude.ai chat | yes | Ideation: picked this project from the Claude Showcase review | (chat link) |
| Claude in Chrome | yes | Read the Claude Showcase gallery while choosing the project; end-to-end test of the deployed site (H5) | |
| Claude Code | | Built the entire repo from this spec | git history |
| Claude API | | Link Doctor route (/api/doctor) | app/api/doctor/route.ts |
| Claude Agent SDK | | link-doctor CLI optimiser | agent/link-doctor.ts |
| MCP or connectors | | linkwise-mcp server | mcp/server.ts, .mcp.json |
| Skills | | link-budget-review skill (+ frontend-design if used) | .claude/skills/ |
| Claude Design | | UI mockup before build (H2) | |
| Artifacts / Claude Pages | | Published project explainer page (H6) | |
| Claude Sheets | | Validation sheet comparing hand calcs vs app (H3) | |
| Claude Docs | | User guide (H7) | |
| Claude Slides | | 5-slide demo deck (H8) | |
| Claude Whiteboard | | Architecture diagram (H4) | |
| Projects | | claude.ai Project holding this spec + notes (H1) | |
| Claude Science | | (optional) validation plots vs reference (H9) | |
| Voice mode | | only if genuinely used | |
```

---

## 12. Build phases (do them in order; commit at the end of each)

| # | Phase | Done when |
|---|---|---|
| P1 | Scaffold Next.js + TS + Tailwind + Vitest; create CLAUDE.md, CLAUDE_USAGE.md, .env.example | `npm run dev` and `npm test` both run |
| P2 | Calculation core §4 + tests §4.6 | All test vectors pass |
| P3 | Web UI §5 (inputs, results, chart, presets, share link, About) | Case A preset shows 7.35 dB; chart renders; mobile layout OK |
| P4 | 🧑 **H-DEPLOY**: user runs `vercel` / connects the GitHub repo | Live URL works |
| P5 | Link Doctor §6 | Diagnosis streams and uses tools; app works without the key |
| P6 | MCP server §8 + `.mcp.json` | Acceptance test passes |
| P7 | Skill §10 | Acceptance test passes |
| P8 | Agent SDK CLI §9 | Acceptance test passes |
| P9 | README, docs/validation.md, polish, Lighthouse ≥ 90 for performance and accessibility | — |
| P10 | Final deploy + submission checklist §14 | — |

**Cut order if behind schedule:** P8 → P7 → sensitivity bars → About page polish. P1–P5 are non-negotiable.

---

## 13. 🧑 HUMAN STEPS (done by the user in claude.ai or in the browser; Claude Code should remind the user at the right phase)

- **H1 — Projects:** create a claude.ai Project called "LinkWise", upload this spec, and use it for any planning chats.
- **H2 — Claude Design (before P3):** in claude.ai, ask for a desktop and mobile mockup of the LinkWise calculator (input panel, margin card, elevation chart, Doctor panel). Export or screenshot it into `docs/design/` so Claude Code can match it.
- **H3 — Claude Sheets (during P2):** ask Claude to make a validation sheet with the Case A and Case B inputs and formulas, and compare it against the app's output. Paste the link into `docs/validation.md`.
- **H4 — Claude Whiteboard:** have Claude draw the architecture (calc core → web, API route, MCP server, Agent CLI). Export the image into `docs/architecture.png` and embed it in the README.
- **H5 — Claude in Chrome (after P4):** ask Claude in Chrome to open the live URL, load each preset, check the margins against §4.6, try the share link and the Doctor, and report bugs.
- **H6 — Artifacts / Claude Pages:** have Claude publish a one-page project explainer (what it is, a screenshot, the equations, links). Use it as the showcase "View Website" link if the Vercel URL isn't ready.
- **H7 — Claude Docs:** a short user guide ("How to do your team's link budget with LinkWise").
- **H8 — Claude Slides:** a 5-slide demo deck (problem, demo, how Claude is used, validation, next steps).
- **H9 — Claude Science (optional, only if genuinely useful):** generate validation plots of FSPL and margin against elevation from an independent calculation and compare them with the app's chart.
- **Secrets:** add `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` in the Vercel project's environment variables yourself. Never paste the key into a chat.

---

## 14. Submission checklist (P10)

- [ ] Live Vercel URL loads; all presets give the §4.6 values
- [ ] GitHub repo public, with a README containing: one-paragraph pitch, screenshot/GIF, live link, features, equations link, how to run the MCP server and agent, validation summary, "Built with Claude" section copied from `CLAUDE_USAGE.md`
- [ ] 60–90 s demo video (screen recording: preset → chart → Diagnose → MCP in Claude Code)
- [ ] Showcase form: category **tool** + **data analysis**; description in 2 sentences or fewer: *"LinkWise computes CubeSat RF link budgets, plots margin across a pass, and its Claude-powered Link Doctor tests fixes by rerunning the real calculator. Also ships as an MCP server and an Agent SDK optimiser for student satellite teams."*
- [ ] Feature checkboxes ticked **only** where `CLAUDE_USAGE.md` has evidence
- [ ] Submitted before 25 Dec 2026

---

## 15. Stretch goals (only after submission)
- Doppler shift and Doppler rate against time over a pass (circular orbit, overhead pass)
- Pass duration and daily data volume estimate (bits per day) for a given ground-station latitude
- ITU-R P.676 gaseous attenuation and P.618 rain fade for X-band and above
- Export the budget as CSV or PDF
