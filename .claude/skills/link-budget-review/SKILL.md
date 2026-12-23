---
name: link-budget-review
description: Review or sanity-check an RF link budget (CubeSat/LEO, UHF/VHF/S/X-band). Use when the user shares link budget numbers, a spreadsheet, or asks whether a link closes.
---
# Link budget review
1. Extract every term: Pt, line losses, antenna gains, FSPL inputs (altitude, elevation, frequency), atmospheric/polarisation/pointing losses, Tsys, data rate, modulation/coding, required Eb/N0, implementation loss.
2. Recompute with the linkwise MCP tools (`compute_link_budget`) — never in your head. If the MCP server is unavailable, run `npx tsx -e` against lib/linkbudget, for example:
   `npx tsx -e 'import { computeLink, resolveInputs } from "./lib/linkbudget"; console.log(computeLink(resolveInputs({ elevationDeg: 10 })))'`
   (`resolveInputs` fills any field you leave out from Case A, so pass every term you extracted.)
3. Flag common mistakes: FSPL at zenith instead of low elevation; missing polarisation loss (linear↔circular ≈ 3 dB); Tsys too optimistic for UHF in urban noise; mixing dBm and dBW; forgetting coding gain or double-counting it; data rate vs symbol rate confusion.
4. Report: verdict, margin at 10° and at 30°, minimum usable elevation, top 3 risks, top 3 fixes with computed margins.
