# Decisions

Kept by the orchestrator.

## Sessions

- Orchestrator: bluff-d3 [eeaf9b] since the restart on 2026-11-07 (was bluff-50 [1fabd4])
- Builder: bluff-80 [4f9158] since the restart on 2026-11-07 (was bluff-3d [568055])

## Lewis's decisions

- 2026-11-07: bluff-50 is the orchestrator and bluff-3d is the builder.
- 2026-11-07: HANDOFF.md and WORKFLOW.md are saved verbatim to the repo root by the orchestrator, as Lewis pasted them.
- 2026-11-07: the repo root is `Desktop/bluff`, with the HANDOFF.md layout inside it, instead of a `fallacy-detector/` folder. Project-scoped tools only load from the folder a session starts in.
- 2026-11-07: the Azure plugin is disabled in this project until Phase 3, because the Mac is already signed in to Azure and the plugin's server cannot run read-only. How to get read-only is decided in `docs/PHASE3_PLAN.md`. Lewis's Azure login is left as it is.
- 2026-11-07: Phase 0 gate passed and Phase 1 approved, to start once Lewis confirms the shadcn server is approved. The GitHub token and Stripe sign-in are deferred until needed.
