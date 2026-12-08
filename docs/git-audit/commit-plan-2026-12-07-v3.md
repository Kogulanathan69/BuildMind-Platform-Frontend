# Scoped commit plan v3 — 2026-12-07

**Executed locally on 2026-12-07 under the owner approval of the limited checkpoint: C1 `010ecff`, C2 `2f1ffe3`, C3 `4e32f90`, C4 `6018f39`, C5 `0f0484d`, C6 (this file's commit, 64 files: the 60 text docs plus this plan, the readiness report, the handover and the backend B1/B2 audit). Backend B3 `5d9c137`, B4 `935bd72`. Nothing pushed. B1/B2 not authorized.**

Rule: `git add -- <explicit paths>` only. Never `git add .` or `-A`. Exact path lists per commit: `commit-plan-v3-files.csv` (columns `commit,status,path`; generated from `git status` after the last edit, 3,0xx rows including the excluded and undecided sets). Review `git diff --cached --stat` before each commit.

## What changed since v2

v2 proposed splitting the customer work into six commits. A **clean-checkout validation** (HEAD exported with `git archive`, then each commit's files overlaid, `node_modules` shared by junction) showed that cannot work:

| Observation (clean checkout)                                                                      | Meaning                                                                     |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| requirements (inventory group 2) alone: `tsc` fails — `Capacity` missing from `customer-api`      | needs the customer API client (group 6)                                     |
| groups 2+4+5+6 together: `tsc` fails — `review-page.ts` uses `V3Api.drawingPackages` and `planId` | needs `plans/v3/v3-api.ts` (group 3)                                        |
| groups 2+3+4+5+6 together: `tsc` app + spec **0 errors**, production build **OK**                 | closed set                                                                  |
| same set: 2 unit tests fail in `layouts/layouts.spec.ts` (nav labels, admin list 20 vs 16)        | the spec is changed together with `nav.model.ts`; it moves into this commit |
| same set with `layouts.spec.ts`: **123 files / 1,195 tests pass**                                 | validated                                                                   |

The requirements, GIS/runtime-config, survey, customer API/pages and plans groups form one dependency cycle (customer pages ⇄ V3 API ⇄ requirements locking), so they are proposed as **one atomic commit** instead of forcing an invalid sequence. No application code was changed to make the commits smaller.

## Frontend repository — recommended order

|     # | Commit (suggested message)                                                                                                                        | Files | Depends on                   | Clean-checkout evidence                                                                                                                                                                                                                  |
| ----: | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----: | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|    C1 | `chore: formatting config, ignore local config files, e2e project settings`                                                                       |     5 | none                         | `tsc` 0 errors; 99 files / 986 tests pass                                                                                                                                                                                                |
|    C2 | `feat(customer): land capacity locking, GIS and runtime config, survey intelligence, generation/review/projects, plan studio and editor` (atomic) |   194 | C1                           | `tsc` app+spec 0 errors; production build OK; 123 files; the full chain C1+C2+C4+C5 passes 1,195 of 1,195 tests (C2 alone ran 1,194 tests, 2 failures fixed by moving `layouts.spec.ts` into C2; C2-alone was not re-run after the move) |
|    C3 | `style(e2e): align the folder table in the e2e README`                                                                                            |     1 | none                         | no code                                                                                                                                                                                                                                  |
|    C4 | `test(e2e): live suites and fixtures (429-aware auth helpers)`                                                                                    |    16 | C2                           | `tsc` 0 errors; unit suite unchanged                                                                                                                                                                                                     |
|    C5 | `fix(drawings): one DXF TEXT entity per room-label line`                                                                                          |     2 | none (HEAD has `roomLabels`) | `tsc` 0 errors; production build OK                                                                                                                                                                                                      |
|    C6 | `docs: status, limitations, audit and quality-gate verification`                                                                                  |    64 | none                         | no code                                                                                                                                                                                                                                  |
| later | portals: admin, architect, staff, auth, layouts (`admin-layout`, `account-menu`, `brand-logo`), mock auth (77 files, inventory group 7)           |    77 | C2                           | not validated this round — not part of this checkpoint                                                                                                                                                                                   |

C1 files: `.gitignore`, `.prettierrc`, `angular.json`, `playwright.config.ts`, `tools/set-map-provider.ps1`.
C3 file: `e2e/README.md`. C5 files: `src/app/shared/plan/drawing-export.ts`, `src/app/shared/plan/drawing-export.spec.ts`.
C4 files: `e2e/accessibility.spec.ts`, `customer-live.spec.ts`, `golden-rules.spec.ts`, `google-maps-live.spec.ts`, `integration-repair-live.spec.ts`, `mapbox-live.spec.ts`, `planning-journey-live.spec.ts`, `privileged-customer-review-live.spec.ts`, `privileged-customer-screens-live.spec.ts`, `privileged-fixture.ts`, `privileged-live.spec.ts`, `privileged-recovery-live.spec.ts`, `privileged-security-live.spec.ts`, `privileged-workflows-live.spec.ts`, `reset-link-live.spec.ts`, `screenshots/v3-demo-screens.spec.ts` (all under `e2e/`).
C2 and C6: the full lists are in `commit-plan-v3-files.csv` (194 and 60 rows); C2 includes `src/app/layouts/layouts.spec.ts` and `src/app/layouts/parts/nav.model.ts` and the three `customer-layout` files, and excludes the rest of `src/app/layouts/**`.

## Excluded from the checkpoint

| Set                                                                                                                                 | Rows | Why                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------- | ---: | ------------------------------------------------------------------------------------------------------------------- |
| `public/config.json`                                                                                                                |    1 | HOLD: points the shipped config at `http://127.0.0.1:5382`, longer timeout, `upperFloors: true` (local environment) |
| caches, archives, backups (`.angular/`, `.impeccable/`, `*.zip`, `*.tar.gz`, `test-results/`, `public/media/`, stray root file `0`) |  762 | generated or environment-specific; the file `0` holds names/lengths of two environment variables, no values         |
| evidence screenshots/logs under `docs/**/evidence` and images, plus binaries in `docs/verification/...`                             |  777 | DECIDE: owner chooses whether binary evidence is versioned (includes the 10 PNG/PDF/log files moved out of C6 by owner decision) |
| portals (inventory group 7)                                                                                                         |   77 | unrelated earlier work, not validated here                                                                          |

No credentials, tokens or `.env` files are in any proposed commit (checked by name; the 429-aware auth helper only reads environment variables).

## Backend repository (`~/bm-v3-int/backend`, separate repo) — files changed this round

That repository also holds many earlier uncommitted changes (about 60 modified files). Only this round's files are listed; split them with the same rule (explicit paths).

| Area                                 | Files                                                                                                                                                                                                                                                                                               |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Envelope edge roles by geometry (P0) | `src/BuildMind.Application/Features/Generation/Contracts/GenerationV3Contracts.cs`, `src/BuildMind.Infrastructure/CaptainIntegration/V3/PlanV3Infrastructure.cs`, `.../V3/V3GenerationContextProvider.cs`; tests `tests/BuildMind.Application.UnitTests/Generation/EnvelopeEdgeRolesTests.cs` (new) |
| Capacity setbacks in ring order      | `GenerationV3Contracts.cs` (`RingOrderedSetbacks`), `src/BuildMind.Infrastructure/CaptainIntegration/PublishedRegulatoryConstraintResolver.cs`; test `.../Generation/RingOrderedSetbacksTests.cs` (new)                                                                                             |
| Migration expectations               | `tests/BuildMind.Infrastructure.Tests/Persistence/PersistenceRegistrationTests.cs`, `tests/BuildMind.Persistence.IntegrationTests/BuildMindMigrationTests.cs`                                                                                                                                       |
| Approved notice wording (earlier)    | `src/BuildMind.API/Endpoints/Planning/PlanningEndpointModule.cs`, `src/BuildMind.Infrastructure/CaptainIntegration/DeliverableAdapters.cs`                                                                                                                                                          |
| Drawings                             | `python-services/app/drawings/views.py`; test `python-services/tests/v3/test_drawings_phase3.py` (new)                                                                                                                                                                                              |
| Opening-offset convention            | `python-services/app/geometry/opening_span.py` (new), `app/geometry/contract_v3.py`, `app/geometry/furniture_v3.py`, `app/architecture/normalize.py`; tests `tests/v3/test_opening_offset_convention.py`, `test_opening_span.py`, `test_normalize_reversed_walls.py` (all new)                      |

Suggested backend commits: (B1) `fix(envelope): match reviewed edge roles to ring edges by geometry; ring-ordered capacity setbacks`; (B2) `test(persistence): expect the land measurement basis migration`; (B3) `fix(drawings): section glazing, collision-aware dimensions, grid-north label`; (B4) `fix(geometry): measure opening offsets from wall.start`. B1–B4 are independent except B4's normalize change, which shares `opening_span.py` within B4. Backend validation this round: Application.UnitTests 436, Requirements 648, Reports 204 (1 skipped), Infrastructure 1,855, ContractTests 519, Python 1,820 passed. A clean checkout of the backend was **not** built this round (its working tree is shared with unrelated work); the backend commits are validated by the full-tree runs only.

## Remaining genuine checkpoint blockers

None for the frontend chain C1–C6. Owner decisions pending: the `public/config.json` hold, whether binary evidence is versioned, and the portals commit.
