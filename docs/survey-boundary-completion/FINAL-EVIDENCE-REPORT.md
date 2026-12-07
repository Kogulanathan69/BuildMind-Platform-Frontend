# BuildMind V3 — Survey Intelligence & Land Boundary Completion: Final Evidence Report

Date: 2026-12-06. Status: **locally integrated** on the `bm-v3-int` stack (section 6 is the integration record and supersedes anything below that says the migration is not applied). **Nothing has been committed, pushed, merged, deployed or zipped. Production remains NO-GO.**

Status vocabulary: IMPLEMENTED (code exists), VERIFIED (executed and observed), PARTIALLY VERIFIED, EXTERNALLY BLOCKED, UNAVAILABLE FROM SURVEY.

## 1. Phase matrix

| Phase | Scope | Status | Evidence |
|---|---|---|---|
| 1 | "Create boundary from survey" option; survey chooser (never auto-picks among several); Reprocess Survey (new revision-safe survey, original kept, polling, failure/retry, never overwrites confirmed land) | IMPLEMENTED, VERIFIED (unit + live on disposable stack) | land-page/survey-source specs; real-survey run 14/14 |
| 2 | Interactive boundary editor on the customer's document (page nav, zoom, fit, pan, rotate, fullscreen, corner markers, properties; draw/select/drag/insert/remove/close/reopen/undo/redo/reset/snap/zoom-to-boundary) | IMPLEMENTED, VERIFIED | boundary-* specs; browser journey 43/43; screenshots |
| 3 | Dimension review (unit never assumed), two-point calibration with 2 % agreement check, north confirmation, frontage choice | IMPLEMENTED, VERIFIED | editor spec; journey |
| 4 | Geometry validation; reported vs calculated area never adjusted; review screen; explicit confirmation; save through existing validateLand → replaceLand | IMPLEMENTED, VERIFIED | journey: 400 m² calculated vs 455.2 reported shown side by side (about −12 %), neither altered |
| 5 | Location validation, provider-independent, mocked geocoder only | IMPLEMENTED with mock; live geocoding EXTERNALLY BLOCKED (you answered "Not now") | pytest geocoder/location tests |
| 6 | Compact Survey Plan UI: overview header, tabs, evidence drawers, bulk confirm of selected eligible fields, "Review & Continue to Boundary", land "From your survey" summary | IMPLEMENTED, VERIFIED (unit); screenshots at 7 widths for the editor only | survey-workspace spec |
| 7 | Draft persistence + revision integrity | IMPLEMENTED, VERIFIED on the disposable DB (22/22) and on `bm-v3-int` (section 6) | see DB-AND-API-CHANGES.md |
| 8 | Robustness (raster, Tamil/Sinhala, north negatives, dimension variants) | PARTIALLY VERIFIED | see limitations |
| 9 | Customer journey | VERIFIED on disposable stack | section 3 |
| 10 | Tests & acceptance | see section 2 | |

## 2. Test results (run sequentially, this session)

| Suite | Result |
|---|---|
| `npm run verify` (typecheck, ESLint, Prettier, token check, contrast, unit tests, builds) | exit 0; 117 files, **1142/1142** tests |
| Python (`pytest`, survey engine + geocoder + robustness) | **1777 passed, 1 skipped** (the skip is the local-only scanned-OCR test, not run) |
| .NET Application unit tests | **406/406** |
| .NET Infrastructure tests | **1855/1855** |
| .NET Persistence integration tests | **Partly run, see section 6** |
| Playwright `e2e/` specs | **Run, see section 6** |
| axe accessibility on the new pages | **Run, see section 6** |
| Dedicated .NET test for the two new location outcomes in the compute-client allow-list | **none** (build only) |

## 3. Browser acceptance (disposable stack, API 5482)

- **Synthetic complete-measurement fixture** (four sides of 20.00): 43/43 checks. Draw, close, calibrate, "Verified by 2 references", disagreeing references refused, save draft, resume after sign-in, corners stable across zoom/rotate, no overflow and toolbar inside the viewport at 1920×1080, 1440×900, 1366×768, 1024×768, 768×1024, 390×844, 360×780, confirm, land revision created (area 400 m², 4 corners, reported 455.2, survey linked). Earlier failures in this run were script read-timing and a regex bug in the script, not the app; fixed in the script only.
- **Real survey** (disposable project; the private document is not in the repo): 14/14. Shows lot 1, [extent] m², [withheld] lachchams [withheld] kulies, assessment [withheld], road/administrative values; dimension candidates [dimension B] and [dimension A] shown **without a unit**; stated 1:500 scale shown but **not used**; no outline invented; a customer-drawn outline yields no metre values; confirm is disabled with its reason; draft saved and resumed; reprocess opens a new survey with identical values.
- The real survey has no metric evidence for a boundary, so the confirmation was demonstrated with the separate synthetic fixture, as the directive allowed.
- Screenshots in `evidence/` are synthetic only. Survey-page tab screenshots and land-entry shots at all widths were **not** captured (only 01-land-entry at one width).

## 4. What I did not do / must disclose

1. **Incident:** a stale-build `dotnet ef migrations remove --force` deleted an applied, untracked migration (`20261203095053_AddV3PlanRevisionsArtifactsReviewsAndRules`). I restored it from backup, rebuilt the snapshot and regenerated the new migration create-only. Your data was not touched.
2. Some code (survey-source, geocoder) was written alongside its tests rather than strictly test-first.
3. Tamil verified only on clean rendered samples (one font). Sinhala only partially reliable (character confusions): treat as needs customer review. No raster-scan or real-world Tamil/Sinhala validation. No support claim is made.
4. Geocoding is a disabled port with a mock; no external call was ever made.
5. Roads/assessment fields are shown but not used in the location comparison. The Roads & Access tab is read-only; confirmation happens in the Evidence tab.
6. (Resolved, see section 6) API and Python images were rebuilt as `v3-draft` and run on your stack.
7. (Resolved, see section 6) The draft table now exists on 5382.
8. I did not produce the full 33-item deliverable set as 33 separate files; the content is consolidated in this folder (this report, DB-AND-API-CHANGES, MODIFIED-FILES, GEOCODING-AUTHORIZATION, STARTUP) and the register below.

## 5. Decisions still open

1. Commit / push / replacement ZIP: waiting for your instruction. Nothing was done.
2. Live Google Geocoding stays disabled (facts in GEOCODING-AUTHORIZATION.md).

## 6. Local integration record (`bm-v3-int`, API 5382, web 4310) — 2026-12-06

You approved applying migration `20261206053633_AddSurveyBoundaryDrafts`. What was done, in order:

**Backup (before any change)**
- Full logical dump of `buildmind_dev` (21.6 MB, `Dump completed` footer present, SHA-256 recorded) plus a tarball of the artifacts volume, kept in `~/.local/share/buildmind-backups/` (files `buildmind_dev-pre-draft-migration-*.sql`, `artifacts-pre-draft-migration-*.tar.gz`, `live-counts-before.txt`).
- Restore proof: the dump was loaded into a throw-away MySQL 8.4 container (since removed). All **61 tables had identical row counts** to the live database; `__EFMigrationsHistory` had 27 rows, latest `20261206021221_…`.

**Migration files and additivity**
- Migration files on disk: 28. Applied in the database before the change: 27. The only difference was `20261206053633_AddSurveyBoundaryDrafts`; no applied migration lacked a file. The earlier-restored `20261203095053_…` and `20261206021221_…` files and designers are present.
- The new migration only `CreateTable survey_boundary_drafts` (8 columns, PK on `survey_id`, four RESTRICT foreign keys to surveys, extractions, projects and users) and three indexes. `Down` drops only that table. No existing table is altered.

**Rebuild and apply**
- Images rebuilt from the current sources under a new tag so the old ones remain for rollback: `buildmind-migrator:v3-draft`, `buildmind-api:v3-draft`, `buildmind-python:v3-draft` (rag retagged unchanged). The first API build failed on a transient NuGet download error; the retry succeeded. The previous API image is tagged `buildmind-api:v3-int-pre-draft`.
- Migration applied through the project's own `migrate.sh`; it reported `PORTABLE_DATABASE_MIGRATION_COMPLETE`. API and Python containers were recreated on `v3-draft`.
- Result: history 28 rows, latest `20261206053633_AddSurveyBoundaryDrafts`; `survey_boundary_drafts` exists with the expected columns, keys and indexes. Comparing all 61 tables before and after the migration, the **only differences were history 27→28 and the new empty table**. `/health/ready` 200, unauthenticated `/api/v1/projects` 401, python-services healthy.
- Geocoding stays off: neither container has any geocoding or Google variable set.

**Live verification of the real frontend (4310) against API 5382**, with throw-away customers I created (labelled "integration test"). I did not modify or delete any existing customer, project, survey or land revision, and I did not run a row-by-row comparison of the old rows; the evidence is that no table count fell and the increases match what the tests created: 2 users, 2 projects, 3 surveys (one is a reprocess), 1 land revision, 2 drafts, and related OTP/notification/session rows. No count fell.
- Complete-measurement plan, full journey: **43/43 checks** (create boundary from survey, draw, close, two-point calibration with verification, disagreeing references refused, area 400 m² next to reported 455.2 m² with neither altered, save draft, reload and sign-out/sign-in resume, zoom/rotate stability, confirm, land revision created; layout checks at 1920×1080, 1440×900, 1366×768, 1024×768, 768×1024, 390×844, 360×780).
- Real survey document in a throw-away project: **14/14**: values from the document, the two dimension candidates shown without a unit, the 1:500 scale shown but not used, no outline invented, no metres from an uncalibrated outline, Review & confirm disabled with its reason, draft saved and resumed, reprocess opens a new survey with identical values. As before, this survey has no metric evidence, so confirmation was shown with the complete-measurement plan and **no measurement was invented**.
- The scripts pointed the app at 5382, which is also what the dev server's own `public/config.json` says. These were scripted browser runs kept outside the repo; the repo spec below covers the persistence and accessibility part.

**Tests completed in this step**
| Suite | Result |
|---|---|
| .NET Persistence `BuildMindMigrationTests` | **8/8** after updating the test's pinned migration/table lists (see below) |
| Persistence `SurveyExtractionLiveTests` / `SurveyRepositoryLiveTests` / `PlanningStoresLiveTests` / `ProjectAuthorizationLiveTests` / `PlanRevisionHistoryMySqlTests` / `AtomicPlanMutationSchemaTests` | **15 / 4 / 6 / 10 / 4 / 1**, all passed (disposable MySQL) |
| New Playwright spec `e2e/survey-boundary-live.spec.ts` (live stack): Skip-pin to boundary step, land, survey overview, editor and resumed editor each checked with axe (WCAG 2.0/2.1/2.2 A and AA), no sideways scroll, draw four corners, Save draft, session dropped, sign in, draft restored | **passed at desktop-1280, tablet-768 and mobile-360**, 0 axe violations |
| Existing mock-build `e2e/survey-intelligence` and `e2e/accessibility` | 39 tests: 38 passed, 1 failed because the old spec expected evidence fields on the default tab; the spec now opens the Evidence tab and passes (desktop-1280 only) |

**Test change you should know about:** `BuildMindMigrationTests.cs` pins the reviewed list of migrations, tables and foreign keys, so it failed (6/8) as soon as the two new migrations existed. I added both migrations (tables, foreign keys, all RESTRICT), changed the count 26→28, and replaced end-relative indexes with named lookups. No assertion was removed or weakened.

**Not completed, stated plainly**
- The rest of the Persistence project was **not run**: the M5 final-workflow and `PythonLiveSmokeTests` / RAG live tests need CI-started Python and RAG services with tokens (`BUILDMIND_TEST_*` variables) that do not exist here. A single combined run of the project hung for the whole 20–28 minute timeout twice, so I ran the relevant classes one at a time instead.
- There is no persistence test written specifically for draft save/discard; draft behaviour is covered by the Application unit tests (406/406), the disposable-stack live run (22/22) and the live runs above, and the table by the migration test.
- The browser journey scripts themselves are scratchpad files, not repo tests. Only the new spec and the edited spec are in the repo.
- The Playwright accessibility pass covers the land step, survey overview tab, editor and resumed editor. Other survey tabs (Measurements, Location, Roads & Access, Evidence) were only covered by the existing mock-build spec for the Evidence tab.
- 5-tab screenshots at every width were not produced; evidence images are in `evidence-integration/` (synthetic data only).

**Rollback, if ever wanted:** restore the dump above into `buildmind_dev`, and recreate api/python with `BM_IMAGE_TAG=v3-survey` (API: `buildmind-api:v3-int-pre-draft`). Nothing in the migration is destructive.

**Left for you:** commit / push / ZIP (nothing done), the backups kept in `~/.local/share/buildmind-backups/`, the throw-away test customers on 5382 (they remain in the database; I did not delete anything).
