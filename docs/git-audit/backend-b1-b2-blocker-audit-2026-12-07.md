# Backend B1/B2 blocker audit (read-only) — 2026-12-07

Scope: dependency and ownership audit only. Nothing was fixed, staged or committed for B1/B2. The backend repo is `~/bm-v3-int/backend` (branch `feature/regulation-driven-architectural-v3`). HEAD was `009a5b2`; after the authorized checkpoint it is `935bd72` (B3 `5d9c137`, B4 `935bd72`). All build experiments ran in scratch copies of `git archive HEAD` (`~/bn-e0`, `~/bn-e1`, `~/bc-*`), never in the working tree.

## 1. Headline finding

**Backend HEAD does not compile `BuildMind.Infrastructure` on its own** (experiment E0, clean HEAD): `PlanningComputeClient.cs(190,39): CS0103 The name 'V3' does not exist`. A recent HEAD commit message (`dac20b0`) already mentions "uncompiled .NET". The uncommitted working tree fixes it (`V3.V3RunOutcome` becomes `CaptainIntegration.V3.V3RunOutcome`). So no Infrastructure-level B1 commit can build on HEAD until that one-line fix is committed, and that file also carries 108 lines of unrelated survey-intelligence work.

## 2. B1 — required dependencies

B1 files: `GenerationV3Contracts.cs`, `PlanV3Infrastructure.cs`, `V3GenerationContextProvider.cs`, `PublishedRegulatoryConstraintResolver.cs`, tests `EnvelopeEdgeRolesTests.cs`, `RingOrderedSetbacksTests.cs`.

| File | Ownership of its working-tree diff | Dependency-safe on HEAD? |
| --- | --- | --- |
| `GenerationV3Contracts.cs` (3 hunks, +79/−) | all B1 (this round) | Yes. With the two tests: builds, **26/26 pass** on clean HEAD |
| `PublishedRegulatoryConstraintResolver.cs` (1 hunk) | all B1 | Source-clean, but lives in Infrastructure, which does not build on HEAD (section 1) |
| `V3GenerationContextProvider.cs` (1 hunk) | all B1 | same |
| `PlanV3Infrastructure.cs` (7 hunks) | **mixed**: hunks at lines ~116 (+6, artifact-job store), ~517 and ~520 (architect directory, calls `MySqlArchitectPortalStore.EligibleUserAsync`) are earlier work; hunks at ~580, ~600, ~606, ~637 (envelope request by geometry) are B1 | No. Needs hunk-level staging, and the earlier hunks need `ArchitectPortal.cs` |

**`ArchitectPortal.cs` dependency:** one 7-line hunk adds `internal static Task<Guid?> EligibleUserAsync(BuildMindDbContext, Guid, CancellationToken)` (line ~259). Without it `PlanV3Infrastructure.cs(521)` fails (CS0117). The call does not exist at HEAD; both belong to the earlier architect-directory work. The file's whole diff is that one hunk, so it can be committed as a unit.

**`PlanningComputeClient.cs` dependency:** 109 changed lines in four parts: (1) `StripV3Property` and two `bodyJson` hunks (v3 block stripped before contract parse), (2) the single-line `CaptainIntegration.V3.V3RunOutcome` fix, (3) new `LocationComparisonClient`, (4) new survey page-renderer client. With the working-tree file overlaid (E1) the only remaining errors are missing Application types: `ILocationComparisonClient`, `LocationComparison`, `SelectedProjectLocation`, `ISurveyPageRenderer`, `SurveyPageImage`. Those come from the earlier survey-intelligence files (`SurveyIntelligenceServices.cs`, `SurveyBoundaryDraftServices.cs`, `PlanningModels.cs`, `SurveyIntelligenceStores.cs`, and so on). Minimum to compile the whole file is therefore the survey-intelligence group; the minimum to fix only HEAD's error is the single line at 192.

## 3. B2 — migrations, order, Designer, mixed hunks

Untracked migrations (all newer than HEAD's last tracked migration `20261129181904_AddDurableJobsMustChangePasswordAndEntitlements`), in the only valid order:

1. `20261203095053_AddV3PlanRevisionsArtifactsReviewsAndRules` (+ `.Designer.cs`)
2. `20261206021221_AddSurveyIntelligenceLocationAndFieldReviews` (+ `.Designer.cs`)
3. `20261206053633_AddSurveyBoundaryDrafts` (+ `.Designer.cs`)
4. `20261207090000_AddLandMeasurementBasis` (**no Designer file**)

**Is the missing Designer required?** For discovery and `Update-Database`/`MigrateAsync`, no: the `.cs` file carries both `[DbContext(typeof(BuildMindDbContext))]` and `[Migration("20261207090000_AddLandMeasurementBasis")]`, and the migration `Up/Down` is a single nullable `varchar(40)` column `land_revisions.measurement_basis`. The Designer would only add `BuildTargetModel` (used by EF tooling when removing or diffing). Whether to generate one for consistency with the 25 tracked migrations is an owner decision; not implemented here.

`BuildMindDbContextModelSnapshot.cs` is modified (+1,252/−70): it carries the model of migrations 1–4 together, including `measurement_basis`. It cannot be split by migration; it must be committed with them. Model changes it reflects: `LandRevisionRecord.cs` (+3), `LandRevisionRecordConfiguration.cs` (+4), plus the Survey/PlanV3/Regulation configuration and record files.

**Mixed migration-test hunks** (`PersistenceRegistrationTests.cs`, `BuildMindMigrationTests.cs`):

| File | Hunk | Owner |
| --- | --- | --- |
| `PersistenceRegistrationTests.cs` | expected-migration list: 3 entries earlier + 1 entry (`…AddLandMeasurementBasis`) = B2 | mixed (one hunk) |
| `BuildMindMigrationTests.cs` | expected-migration list: same 3 + 1 | mixed |
| `BuildMindMigrationTests.cs` | new `M08_v3_migration_preserves_existing_user_and_project_data` (≈75 lines) | earlier work |
| `BuildMindMigrationTests.cs` | `Length` assertion 25→28, `ExpectedMigrations[^4]→[^7]`, `[..^3]→[..^6]` (4 places), `CaptainMigrations[^3..]` filter | earlier work, depends on the 3 earlier migrations |

**Possible off-by-one to check (not changed):** HEAD tracks 25 migrations and asserts 25. With four new migrations the working tree has 29, but `BuildMindMigrationTests.cs:400` asserts **28**. This assertion sits in a database-backed test that was **NOT RUN**, so it is unverified and may be wrong. Report to the owner; do not fix without approval.

## 4. `PlanningEndpointModule.cs` (mixed, 5 hunks)

| Hunk | Content | Owner |
| --- | --- | --- |
| ~15 | doc comment, approved notice wording | approved earlier (notice) |
| ~20 | `PreliminaryNotice` text | approved earlier (notice) |
| ~59 | passes `request.MeasurementBasis` into the land command | measurement-basis work |
| ~166 | response fields `measurementBasis`, `measurementEstimated`, `measurementNotice` | measurement-basis work |
| ~231 | `PutLandHttpRequest(... string? MeasurementBasis = null)` | measurement-basis work |

Hunks 3–5 need `LandMeasurementBasis` (defined in `PlanningModels.cs`, modified) and the land command/service changes in `PlanningServices.cs` (+81) and `PlanningStores.cs`, `V3RouteCompletionEndpointModule.cs` (+55). The two notice hunks alone are independent and compile on HEAD; they pair with `DeliverableAdapters.cs` (disclaimer text and `/2` version), which is clean. Notice-text tests (if any) live in the Infrastructure/Contract test projects and were not re-checked.

## 5. Minimum dependency-safe backend commit groups (proposal)

Order matters; every group builds only after the previous ones.

| Group | Contents | Needs | Status |
| --- | --- | --- | --- |
| G0 (done) | B3 drawings, B4 opening offsets (Python) | none | committed locally: `5d9c137`, `935bd72` |
| G1 | `GenerationV3Contracts.cs` + `EnvelopeEdgeRolesTests.cs` + `RingOrderedSetbacksTests.cs` | none | builds on HEAD, 26/26 pass; needs owner approval (B1-Application) |
| G2 | HEAD compile repair: the one-line `PlanningComputeClient.cs` fix | none | file is mixed; needs hunk-level approval or the whole survey group |
| G3 | notice wording: `PlanningEndpointModule.cs` hunks ~15, ~20 + `DeliverableAdapters.cs` | none | needs hunk-level approval |
| G4 | architect directory: `ArchitectPortal.cs` + `PlanV3Infrastructure.cs` hunks ~116, ~517, ~520 | G2 | needs approval |
| G5 | B1-Infrastructure: `PlanV3Infrastructure.cs` hunks ~580–~637, `V3GenerationContextProvider.cs`, `PublishedRegulatoryConstraintResolver.cs` | G1, G2, G4 | needs approval; unit tests for these are in the Infrastructure test project |
| G6 | survey intelligence (Application services, stores, endpoints, Python survey modules, `PlanningComputeClient.cs` rest) | its own migration 2/3 | owner decision |
| G7 | land measurement basis + migrations 1–4, model snapshot, migration tests (B2 + M08 + length fixes), `PlanningEndpointModule.cs` hunks ~59, ~166, ~231 | G6 types, DB | needs a disposable database to run the persistence tests |

Simplest safe alternative: commit the whole earlier backend work (about 100 files) as one reviewed group before B1/B2. That keeps the history honest but is exactly the scope the owner has not authorized.

## 6. Items requiring separate owner approval

Files: `ArchitectPortal.cs`, `PlanningComputeClient.cs`, `PlanV3Infrastructure.cs`, `PlanningEndpointModule.cs`, `PersistenceRegistrationTests.cs`, `BuildMindMigrationTests.cs`, `BuildMindDbContextModelSnapshot.cs`, the four migrations (and a Designer for the last), `PlanningModels.cs`, `PlanningServices.cs`, `PlanningStores.cs`, `V3RouteCompletionEndpointModule.cs`, `LandRevisionRecord*.cs`.
Hunks: the three earlier hunks in `PlanV3Infrastructure.cs`, the three measurement-basis hunks in `PlanningEndpointModule.cs`, the one-line compile fix inside `PlanningComputeClient.cs`, the earlier lines in both migration-test lists, `M08`, and the length/index edits.
Questions: (1) hunk-level staging of mixed files, or whole-file commits of earlier work? (2) Designer for `20261207090000`? (3) is `Length == 28` correct? (4) which disposable database may run the persistence tests?

Persistence integration tests: **NOT RUN**.
