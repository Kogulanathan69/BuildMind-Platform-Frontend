# Scoped commit plan v2 — 2026-12-07 (proposal only; nothing staged or committed)

Rule: `git add -- <explicit paths>` only. Never `git add .`/`-A`. Review `git diff --cached --stat` before each commit. Per-file classification is in
`working-tree-inventory-2026-12-07.csv` (column `commit_group`), refreshed this round (1,854 rows).

## What changed since the first plan

A clean-HEAD experiment (export of `HEAD` into a scratch folder, working-tree files overlaid, `tsc` for the app and spec projects) showed that
**Group 1 does not compile on its own**. Its pages import code that exists only in other uncommitted groups:

| Group 1 file imports / calls                                                                                      | Lives in (uncommitted)                                                                                                      | Inventory group       |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `shared/format/area.pipe`                                                                                         | `src/app/shared/format/**`                                                                                                  | 6                     |
| `studio/studio-hero-header`, `assistant/ai-agent-button` (+ `AssistantStore.toggle`)                              | `features/customer/studio/**`, `features/customer/assistant/**`                                                             | 6                     |
| `CustomerApi.listGenerationJobs`, `GenerationJobSummary`, contract keys `v3DrawingPackages`, `v3RequirementsList` | `customer-api.ts`, `customer.contracts.ts`                                                                                  | 6                     |
| `edgeGeometryKey`, `edgeSideOfPlot` (from `land-page`)                                                            | `features/customer/land/land-page.ts` and its survey helpers (`project-pin-drafts`, `survey-source`, `survey/survey-facts`) | 4, 5                  |
| `CUSTOMER_PROJECT_TOOLS_NAV` (used by `customer-layout.ts`)                                                       | `src/app/layouts/parts/nav.model.ts`                                                                                        | was 7, **moved to 6** |

Result of the overlay check: with groups **1, 2, 4, 5, 6 and `nav.model.ts`** present, adding Group 1 gives `tsc -p tsconfig.app.json` and
`tsc -p tsconfig.spec.json` with **0 errors**. This proves the type-level closure only; the unit tests were not run on the subset, so treat the order below as
"type-checked", not "fully tested per commit". The full tree passes 127 files / 1,208 tests.

## Recommended order

| Order | Commit (suggested message)                                                                                   | Depends on |
| ----: | ------------------------------------------------------------------------------------------------------------ | ---------- |
|     1 | `chore: formatting config, ignore local config files, e2e project settings` (inventory group 1)              | none       |
|     2 | `feat(requirements): lock requirements to land capacity` (group 2)                                           | 1          |
|     3 | `feat(land): provider-independent GIS and runtime config` (group 4)                                          | 1          |
|     4 | `feat(survey): survey intelligence and boundary editor` (group 5)                                            | 3          |
|     5 | `feat(customer): generation, review, projects, API client` (group 6, now incl. `layouts/parts/nav.model.ts`) | 2, 3, 4    |
|     6 | **Group 1** `fix(plans): open generated layout in manual editor, floor tabs, export road edge`               | 1–5        |
|     7 | **Group 2** `style(e2e): prettier formatting of the e2e README` (see below)                                  | none       |
|     8 | `test(e2e): live suites and fixtures` (group 8, incl. the 429-aware auth helper)                             | 5, 6       |
|     9 | `docs: status, limitations, audit and quality-gate notes` (group 9)                                          | none       |
| later | portals (group 7: admin, architect, staff, auth, layouts except `nav.model.ts`, mock auth)                   | 5          |

## Group 1 — exact paths (33)

Modified (24):

```
src/app/features/customer/plans/manual-plan-messages.ts
src/app/features/customer/plans/manual-plan-page.html
src/app/features/customer/plans/manual-plan-page.ts
src/app/features/customer/plans/manual-plan.ts
src/app/features/customer/plans/plan-canvas.html
src/app/features/customer/plans/plan-canvas.ts
src/app/features/customer/plans/plan-edit-messages.ts
src/app/features/customer/plans/plan-exports.ts
src/app/features/customer/plans/plan-page.html
src/app/features/customer/plans/plan-page.ts
src/app/features/customer/plans/plans-credits-page.html
src/app/features/customer/plans/plans-credits-page.ts
src/app/features/customer/plans/v3/svg-sheet.spec.ts
src/app/features/customer/plans/v3/svg-sheet.ts
src/app/features/customer/plans/v3/v3-api.spec.ts
src/app/features/customer/plans/v3/v3-api.ts
src/app/features/customer/plans/v3/v3-studio.css
src/app/features/customer/plans/v3/v3-studio.html
src/app/features/customer/plans/v3/v3-studio.spec.ts
src/app/features/customer/plans/v3/v3-studio.ts
src/app/shared/plan/architectural-drawing.spec.ts
src/app/shared/plan/architectural-drawing.ts
src/app/shared/plan/fixtures/architectural-engine-sample.json
src/app/shared/plan/plan-command-fixtures.json
```

New (9):

```
src/app/features/customer/plans/export-edge-roles.spec.ts
src/app/features/customer/plans/export-edge-roles.ts
src/app/features/customer/plans/manual-plan-2d.spec.ts
src/app/features/customer/plans/manual-plan-seed.spec.ts
src/app/features/customer/plans/manual-plan-seed.ts
src/app/features/customer/plans/manual-plan-seeded.spec.ts
src/app/features/customer/plans/plan-page-floors.spec.ts
src/app/features/customer/plans/v3/drawing-preview.ts
src/app/shared/plan/zip-builder.ts
```

Message body (draft): _Seed the manual editor from the generated layout (all floors), add floor tabs to the plan page so edits target the selected floor, and
give the PDF/DXF export the reviewed road edge. Tests: seed (11), selected-floor edits (5), edge roles (2)._

## Group 2 — exact paths and what it really contains

The earlier description "lint/format-only edits" holds for one file only. Checked with `git diff --ignore-cr-at-eol`:

| File                                          | Real content                                                                                                        | Standalone-safe?       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `e2e/README.md`                               | Prettier table re-alignment only (6/6 lines)                                                                        | **yes**                |
| `e2e/customer-live.spec.ts`                   | Type-style lint fix **plus** assertion updates tied to other groups' UI (password length 8-15, button/heading copy) | no: ships with order 8 |
| `src/app/features/staff/staff-pages.spec.ts`  | Lint fix **plus** copy updates for the staff pages (group 7)                                                        | no: ships with group 7 |
| `e2e/planning-journey-live.spec.ts`           | Large feature test (977 added lines); one `console.log` → `console.warn`                                            | no: order 8            |
| `e2e/integration-repair-live.spec.ts`         | Feature test changes **plus** this round's `postAuth` helper that waits out a 429 (the limit is not touched)        | no: order 8            |
| `e2e/privileged-workflows-live.spec.ts` (new) | Unused `request` removed                                                                                            | no: order 8            |

Proposed Group 2 = `e2e/README.md` alone. Draft message: `style(e2e): align the folder table in the e2e README`.

## Must stay untouched (do not stage with any group above)

- **Hold:** `public/config.json` (points the shipped config at `http://127.0.0.1:5382`, longer timeout, `upperFloors: true`).
- **Unrelated earlier work:** inventory group 7 (66 production + 13 test files: admin, architect, staff, auth, layouts, mock auth) apart from `nav.model.ts`.
- **Exclude:** `.angular/`, `.impeccable/`, `*.zip`, `*.tar.gz`, `public/media/`, the stray root file `0` (names and lengths of two environment variables, no values), `test-results/`.
- **Decide:** 715 evidence screenshots/logs under `docs/**/evidence` and images, plus the binary files of `docs/verification/architectural-quality-gate-2026-12-07/` (about 8.6 MB: screenshots, PDF/DXF/SVG, sheet PNGs). The README, checkers, captured JSON and logs of that folder are group 9.

## Backend (separate repository, WSL `~/bm-v3-int/backend`) — not part of this repo's commits

Authorised and applied this round (uncommitted there as well):

| File                                                                     | Change                                                                                    |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `src/BuildMind.API/Endpoints/Planning/PlanningEndpointModule.cs`         | `PreliminaryNotice` constant and class comment: approved wording                          |
| `src/BuildMind.Infrastructure/CaptainIntegration/DeliverableAdapters.cs` | `DisclaimerText` replaced with the same wording; `DisclaimerVersion` raised `…/1` → `…/2` |

The version bump is mine: the text changed, and a stored report keeps verifying against the text it was stamped with (`row.DisclaimerText`), so the new
version only labels newly captured snapshots. Say so if you want it reverted to `/1`.
