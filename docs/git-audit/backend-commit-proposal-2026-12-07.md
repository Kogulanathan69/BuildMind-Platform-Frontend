# Backend final commit proposal (hunk-level, validated in scratch) — 2026-12-07

Nothing was staged or committed for the backend remainder. Existing commits are untouched: frontend `010ecff`, `2f1ffe3`, `4e32f90`, `6018f39`, `0f0484d`, `53f3d14`; backend `5d9c137`, `935bd72`. All experiments ran in scratch copies of `git archive HEAD` (`~/bn-seq`, `~/bn-diag`, `~/bn-diag2`, `~/bp-seq`); the original working trees were not modified. No database was used by any test (see section 6).

Files: `backend-inventory-94-2026-12-07.csv` (every one of the 94 entries: status, line counts, hunks, mixed flag, group and hunk selection, feature). The allocation was machine-checked: **94 of 94 entries allocated; every hunk of every modified file belongs to exactly one group; the union of all groups reproduces the working tree byte for byte.** No secret-like pattern was found in any of the 94 files.

## 1. Inventory summary (94 = 60 modified + 34 untracked)

| Feature | Entries | Notes |
| --- | ---: | --- |
| HEAD compile repair | 1 hunk | `PlanningComputeClient.cs` |
| B1 envelope roles | 6 | Application 3 files; Infrastructure 3 files (+4 hunks of a mixed file) |
| Notice wording | 2 | `PlanningEndpointModule.cs` 2 of 5 hunks; `DeliverableAdapters.cs` |
| Architect directory | 4 | |
| Drawing-package listing | 4 | |
| Plan-editor rejection | 2 | |
| V2 body v3 strip | 1 hunk | |
| Persistence, migrations, model snapshot | 17 | four migrations, three Designers, snapshot, three test files, six record/config files |
| Account verification | 2 | |
| Land measurement basis | 4 | |
| Capacity / feasibility preview | 4 | |
| Survey intelligence (.NET) | 12 | |
| Regulation extraction schema | 1 | |
| Portable deployment | 12 | compose + 11 scripts |
| Python: planner fix / algorithm version / survey intelligence | 1 / 1 / 28 | |
| Test-result artifact | 1 | owner decision |

Six files are mixed (their hunks belong to different groups): `PlanningComputeClient.cs` (5 hunks → N0, N7, N12), `PlanV3Infrastructure.cs` (7 → N5, N4, N2), `PlanningEndpointModule.cs` (5 → N3, N10), `PlanningServices.cs` (12 → N10, N12, N11), `PlanningServiceTests.cs` (6 → N11, N12), `OfflineChecks/Program.cs` (5 → N4, N5). The exact hunk numbers per group are in the CSV and in section 3.

## 2. Findings that shape the plan

1. **HEAD does not compile `BuildMind.Infrastructure`**: `PlanningComputeClient.cs(190,39) CS0103 'V3'`. One hunk (N0) fixes it; with N0 alone the whole solution builds.
2. **HEAD has four deterministic failing Infrastructure tests**: `PersistenceRegistrationTests.Enabled_database_builds_a_mysql_context_without_connecting_or_migrating` and `SchemaModelTests` (`Every_key_index_and_constraint_name_is_lowercase_snake_case`, `Model_contains_exactly_the_approved_tables`, `Foreign_keys_are_explicit_and_restrict_deletes`). They fail identically on two runs for every state from N0 through N7 and **pass once the persistence group (N8) is present** (isolated N0+N8: 0 failures in 2 of 3 runs). So N8 should come second.
3. **28 versus 29 migrations**: the tree holds **29** migration files (HEAD 25 + four untracked). A scratch check against the real model (no connection) shows 29 migrations in ordinal order, equal to the file count, with `HasPendingModelChanges() == false`. `BuildMindMigrationTests.cs` is wrong: `ExpectedMigrations` = 4 + 23 + 2 = **29**, but line 400 asserts **28**, and the tail-index assertions count only three of the four new migrations. After `20261129075518` there are seven migrations, so the correct values are `ExpectedMigrations[^8]` (line 532), `[..^7]` and `[^7..]` (lines 548–549 and 608/610). These are DB-backed tests (not run); as written they would fail. Fixing them is a change to a test and needs your approval; this round did not alter them.
4. **Migration metadata**: `20261207090000_AddLandMeasurementBasis.cs` has no Designer but carries `[DbContext]` and `[Migration]` inline, so EF discovers and orders it (confirmed). A Designer would add only `BuildTargetModel` (tooling). Optional.
5. **Intermittent Infrastructure test failures**: besides the deterministic four, single runs showed other failures that change from run to run (`SecurityInfrastructureTests.Safe_headers…`, `ProjectAuthorizationCompositionTests…`, `HostFilteringTests…`, `ProjectHttpIntegrationTests.ConcurrentUpdates…`, `SessionSecurityApiTests.Logout_ends_one_session…`). The final tree passed 1,856 of 1,856 in three consecutive runs and N0+N8 passed twice more. Cause not proven (host, session and concurrency tests); I did not try to fix them. Treat any single failure as "re-run" until you decide otherwise.

## 3. Proposed commit groups and exact allocation (recommended order)

`PlanningServices.cs` and the other mixed files are staged with hunk selection (`git apply --cached` of the listed hunks of `git diff -U0`). Hunk numbers are the order in `git diff -U0` of the working tree.

| Order | Group | Commit message (proposal) | Files / hunks | Depends on |
| ---: | --- | --- | --- | --- |
| 1 | N0 | fix(infrastructure): qualify V3RunOutcome so BuildMind.Infrastructure compiles | `PlanningComputeClient.cs` hunk 2 | none |
| 2 | N8 | feat(persistence): V3 and survey-intelligence tables, land measurement basis, date columns, indexes; migrations 20261203–20261207 with model snapshot | `LandRevisionRecord.cs`, `LandRevisionRecordConfiguration.cs`, `PlanV3Configurations.cs`, `RegulationRuleVersionConfigurations.cs`, `SurveyRecord.cs`, `SurveyRecordConfiguration.cs`, four migrations (+ three Designers), `BuildMindDbContextModelSnapshot.cs`, `PersistenceRegistrationTests.cs`, `BuildMindMigrationTests.cs`, `RequirementMutationMigrationLiveTests.cs` (17 files) | N0 (atomic: snapshot, migrations, records and configs) |
| 3 | N1 | fix(envelope): match reviewed edge roles to ring edges by geometry; ring-ordered capacity setbacks | `GenerationV3Contracts.cs`, `EnvelopeEdgeRolesTests.cs`, `RingOrderedSetbacksTests.cs` | none |
| 4 | N2 | fix(envelope): use geometry-matched roles in the V3 envelope request and capacity resolver | `PlanV3Infrastructure.cs` hunks 4–7, `V3GenerationContextProvider.cs`, `PublishedRegulatoryConstraintResolver.cs` | N0, N1 |
| 5 | N3 | fix(notice): preliminary concept-layout notice and disclaimer wording | `PlanningEndpointModule.cs` hunks 1–2, `DeliverableAdapters.cs` | N0 (for a green build) |
| 6 | N4 | feat(architect): resolve directory recipient ids to eligible architect accounts | `V3ArchitectReview.cs`, `ArchitectPortal.cs`, `PlanV3Infrastructure.cs` hunks 2–3, `OfflineChecks/Program.cs` hunks 1,2,4,5 | N0 |
| 7 | N5 | feat(v3): list a project's completed drawing packages | `V3Ports.cs`, `PlanV3EndpointModule.cs`, `PlanV3Infrastructure.cs` hunk 1, `OfflineChecks/Program.cs` hunk 3 | N0 |
| 8 | N6 | fix(plan-editor): distinct 422 response for a rejected edit candidate | `PlanEditorEndpointModule.cs`, `PlanEditorEndpointContractTests.cs` | N0 |
| 9 | N7 | fix(generation): strip the v3 block before parsing the V2 generation body | `PlanningComputeClient.cs` hunks 1,3,4 | N0 |
| 10 | N9 | fix(account): sign-up code verification counts as a verified address | `AccountSecurityStore.cs`, `EmailOtpLiveTests.cs` (DB test, build only) | N0 |
| 11 | N10 | feat(land): record the land measurement basis and mark estimated scales | `PlanningModels.cs`, `PlanningServices.cs` hunks 1,3,4, `PlanningStores.cs`, `PlanningEndpointModule.cs` hunks 3–5 | N8 |
| 12 | N11 | feat(requirements): capacity what-if, feasibility preview and the generation capacity guard | `GenerationService.Capacity.cs`, `PlanningServices.cs` hunks 6–12, `V3RouteCompletionEndpointModule.cs`, `PlanningServiceTests.cs` hunks 1–5 | N10 |
| 13 | N12 | feat(survey): survey intelligence (location pin, field reviews, boundary drafts, page images, location check) | 12 files incl. `PlanningServices.cs` hunks 2,5, `PlanningComputeClient.cs` hunk 5, `PlanningServiceTests.cs` hunk 6 | N8, N10, N11 |
| 14 | N13 | feat(regulation): carry v0 draft, effective-date and unresolved-condition fields | `RagServiceClient.Extraction.cs` | none |
| 15 | N14 | chore(deploy): portable deployment scripts and compose configuration | `deploy/portable/compose.yml` + 11 `tools/portable` scripts | none (environment-specific, owner call) |
| 16 | P1 | fix(planner): close sub-0.3 m residual steps between bands | `planner.py` | none (layout planner change from earlier work, no test of its own) |
| 17 | P2 | fix(generation): stamp the V3 algorithm version on every alternative | `generation_v3.py` | none (no test of its own) |
| 18 | P3 | feat(survey): survey intelligence service | 28 Python files (new modules, `main.py`, `requirements.txt` +numpy, modified survey modules, 8 test files + 1 local test) | none |
| — | X1 | owner decision | `TestResults/python/m2-m6-real-pyproj-provisional.json` (Python version string only) | recommend not committing |

Atomicity rules kept: snapshot, migrations, Designers, records and configurations stay together (N8); survey Application, stores, endpoints, DI and its tests stay together (N12); the new Python modules, `main.py` and `requirements.txt` stay together (P3).

## 4. Dependency graph

```
N0 ──┬─ N8 ──┬─ N10 ── N11 ──┐
     │       └───────────────┴─ N12
     ├─ N1 ── N2
     ├─ N3   N4   N5   N6   N7   N9
N13   N14   P1   P2   P3   (no dependencies)
```

Order validated cumulatively as N0,N1,…,N14 (file-disjoint groups, so moving N8 to second place is equivalent; the N0+N8 pair was validated on its own).

## 5. Test evidence (scratch, cumulative; .NET Release, Python 3.12 venv)

| Step | Build | Application.UnitTests | Infrastructure.Tests | Notes |
| --- | --- | --- | --- | --- |
| HEAD (as is) | **fails** (Infrastructure) | — | — | CS0103 |
| N0 | OK | 370 pass | 4 deterministic fails | schema/model tests |
| N1 | OK | 396 pass | same 4 | +26 new tests |
| N2 | OK | 396 | same 4 | |
| N3 | OK | 396 | transient | |
| N4 / N5 / N6 / N7 | OK | 396 | 4–6 fails (4 deterministic + transient) | N6 adds 2 tests |
| N8 | OK | 396 | **0 fails (1,856)** | migrations 29, ordered, equal to files, no pending model changes |
| N9 | OK | 396 | 1 transient | |
| N10 | OK | 396 | 0 fails (1,856) | |
| N11 | OK | 400 | 0 fails (1,856) | +4 capacity tests |
| N12 | OK | 436 | 2 transient | +36 survey tests |
| N13 / N14 | OK | 436 | 9 / 1 transient | N13 re-run in a fresh tree: 1 and 2 different failures |
| Final (N14), idle | OK | 436 | 1,856 pass, three consecutive runs | |
| Final, other suites | | Requirements 648, Reports 204 (1 skipped), Workflow 200 | ContractTests exe **519 passed**, OfflineChecks **26 passed** | Persistence.IntegrationTests: builds, **NOT RUN** |
| N0+N8 only | OK | — | 0 fails in 2 of 3 runs (1,853) | one transient |

Not done per group (stated, not hidden): ContractTests, OfflineChecks, Requirements, Reports and Workflow were run once on the final state, not per group (their projects are unaffected by most groups; run them per group if you want strict evidence).

Python (cumulative on HEAD, full suite): HEAD **1,689 passed**, +P1 1,689, +P2 1,689, +P3 **1,820 passed**, 3 skipped, 2 xfailed, 0 failed (P1 and P2 have no tests of their own).

## 6. Migration verification plan (disposable database, not executed)

The tests read `BUILDMIND_TEST_MYSQL` and create and drop uniquely named databases on that server. Plan, after you approve:

1. Start a throwaway MySQL 8.4 container (`docker run --rm`, random host port bound to 127.0.0.1, tmpfs data, its own generated root password, **not** attached to the project network, no volumes, no connection to the running `bm-v3-int-mysql-1`).
2. Export `BUILDMIND_TEST_MYSQL` for that container only, in the shell of the run.
3. First correct the five migration-count assertions (section 2, item 3) in a scratch copy; run `BuildMindMigrationTests`, `RequirementMutationMigrationLiveTests`, `SurveyExtractionLiveTests`, `EmailOtpLiveTests`; confirm `M01` (ordered, no pending changes), `M02` (schema and history), and the V3 up/down data-preservation test `M08`.
4. Remove the container; record counts. Until then the persistence tests stay **NOT RUN**.

## 7. DXF files in frontend C6

`sheets-irregular-after/buildmind-9887b082-r1.dxf` and `sheets-rectangular-after/buildmind-1e613d62-r1.dxf`: about 330 KB each, about 50,000 lines each, AC1009 ASCII, generated by the drawing service for two sample plans (synthetic project and plan ids, no names, e-mail addresses or credentials found). They are the DXF exports of the same plans whose SVG, PDF and PNG sheets sit beside them; the PDF and PNG sheets were moved to the evidence set, the 22 SVG sheets stayed in C6. They are regenerable output, not hand-written documentation, so they belong with the **evidence** class. I did not amend history. Options: leave them versioned (harmless, 660 KB, but 100k diff lines in the log), or untrack them in a future commit while keeping them on disk, together with the SVGs for consistency. Recommended: classify as evidence and untrack in a later small commit if you want C6 consistent; no urgency.

## 8. Remaining blockers and owner decisions

1. Approve the group list and order (or edit it). Hunk staging is mechanical but mixed-file groups must be staged with `git apply --cached` of the listed hunks, never whole files.
2. Fix the five off-by-one migration-count assertions (needs approval to change a test), then run the DB tests on a disposable database (needs approval to start a container).
3. Decide: N14 (environment-specific deployment scripts; renames image tags and state directory), P1 (layout planner behaviour change), X1 (test-result artifact), Designer for `20261207090000`.
4. Intermittent Infrastructure tests: accept re-run policy, or ask for an investigation.
5. Persistence integration tests remain **NOT RUN**.

## Outcome (appended after execution)

Executed in the approved order with the approved migration-test corrections included in N8 (`BuildMindMigrationTests.cs`, `RequirementMutationMigrationLiveTests.cs`). Hashes, file and hunk counts are in `final-completion-report-2026-12-07.md` and `backend-validation-evidence/backend-commits.txt`. The two DXF files are preserved in C6 as evidence.
