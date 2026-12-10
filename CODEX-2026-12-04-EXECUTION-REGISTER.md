# Codex execution register — 2026-12-04

## Freshly implemented

- Integrated the existing `bm-requirements/3.0` advanced-preferences form into the customer Home Requirements workflow.
- Added the authenticated V3 requirements-revision list contract and client method.
- Saved advanced preferences now reload from the latest immutable backend revision after a browser refresh, including conflict status and revision number.
- The form continues to submit only the documented V3 payload and room inputs; it does not invent catalogue fields or modify the separate catalogue-governed requirements revision.

## Fresh verification

- `npm run typecheck`: passed.
- Production build: completed; `dist/buildmind-frontend` regenerated at 2026-12-04 22:25 Asia/Colombo.
- Focused direct `vitest` invocation was not accepted as product evidence: it bypasses the Angular-configured test environment (`TestBed.initTestEnvironment` / compiler unavailable). No application assertion failure was observed from that runner.

## Remaining / evidence limits

- Browser acceptance across all 24 reference screens, E2E journey evidence, privileged-role live workflows, and final archive assembly remain unverified in this Codex session.
- The local WSL backend worktree already has unrelated user changes. None were modified.
- V3 advanced requirements are consumed only when the backend V3 generation context is enabled; the legacy catalogue-driven generation path remains unchanged.

## Continuation checkpoint

| Item | Status | Evidence / next boundary |
| --- | --- | --- |
| P01 Residential catalogue | VERIFIED (runtime configuration) | The isolated `bm-v3-int-api-1` now uses `/app/samples/requirement-catalogue.residential-v2.json`; health is OK and MySQL/Python checks are healthy. The whitelist accepts only synthetic or residential-v2 files. |
| P02 Requirements to generation | IN_PROGRESS | Existing disposable live planning journey was launched against :5382; final result capture and multi-storey coverage remain required. |
| P03 / P05–P14 | PENDING | Not represented as complete by this checkpoint. |
| P04 Mapbox | BLOCKED (token) | `config.local.json` is already the git-ignored token override. No public token was found or printed; manual coordinates remain available. |

## Latest fresh checks

- P10: `npm run check:tokens` passed (0 raw colours outside tokens across 701 files); `npm run check:contrast` passed (56/56); `npm run lint` and `npm run typecheck` passed.
- P02: the disposable live journey successfully reached the real catalogue and requirement-save requests, but browser acceptance is blocked by the local Playwright/static-server lifecycle. The runner log is retained under `evidence/` and must not be represented as a passing journey.
