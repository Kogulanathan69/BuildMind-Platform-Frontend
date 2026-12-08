# Test evidence (2026-12-06)

Every number below was read from a run in this session. Heavy suites were run one at a time. Nothing skipped or unexecuted is counted as passed.

## Frontend (`npm run verify`, exit 0)
typecheck, ESLint, Prettier, design-token check (after replacing raw colours in the new components with tokens), contrast **56/56 pairings WCAG 2.2 AA**, unit tests **112 files, 1081 tests passed** (rerun at the end of the final integration, after the north-symbol panel and land-area formatting changes) (includes new `survey-workspace.spec` 9 tests, `survey-facts.spec` 14, updated survey specs), production build, mock build.

## Browser (demo build, Playwright; `accessibility`, `golden-rules`, `v3-demo-screens`, `survey-intelligence`)
216 tests: **213 passed, 3 failed** on the first run (all three in `tablet-768`: staff rule-candidates, staff task detail, plan editor — unrelated pages, run with two workers while the machine was loaded). Re-run alone with one worker: **3/3 passed**. Treat as load-related flakiness, not as a pass of the original run.
`survey-intelligence.spec.ts` (new): upload → processing status → workspace at 1920×1080, 1440×900, 1366×768, 1024×768, 768×1024, 390×844, 360×780 with **no horizontal overflow asserted at every size**; keyboard confirmation (Enter on Confirm, Save); **axe WCAG 2.2 A/AA: no violations** (one — focusable scroll region — was found and fixed).

## Python (`pytest`, full): **1744 passed, 1 skipped** (final rerun; +4 north-symbol tests)
Baseline before this work 1652 passed / 1 skipped. New files: `test_survey_intelligence` (50), `test_survey_drawing` (16), `test_survey_location_check` (18), `test_survey_page_image` (4). Local OCR scan tests (`tests_local`, need Tesseract) were run earlier in the work: 5 passed.

## .NET
| Project | Result |
|---|---|
| Application.UnitTests | 392 passed (44 in `PlanningServiceTests`, covering pin, field review, location service, mismatch enforcement) |
| Infrastructure.Tests | **Final full rerun: 1855 passed, 0 failed, 0 skipped.** Earlier the first run had **4 failures** — the approved-tables / foreign-key / migration lists did not yet know the two new tables and the new migration. The lists were updated and those 43 schema/registration tests re-run: **43 passed**. (Now re-run in full, as stated.) |
| Workflow.Tests | 200 passed |
| Requirements.Tests | 648 passed |
| Reports.Tests | 204 passed, 1 skipped |
| Application.ContractTests (console program) | 519 passed, 0 failed |
| V3.OfflineChecks (console program) | 26 passed, 0 failed |
| Persistence.IntegrationTests (real MySQL, disposable database, `SslMode=Required`) | 15/15 passed earlier (includes new I01/I02); not re-run after the schema-list edit, which does not touch them |
| API build (Release) | 0 warnings, 0 errors |

## Live HTTP on the disposable stack — **39/39**
Stack `bm-v3-priv`, images tagged `v3-survey`, API 127.0.0.1:5482, throw-away identities, synthetic PDF. File: `evidence/http-verification-disposable-stack.json`, script `evidence/http_verify.py`. Covered: pin save with no boundary, stale write 409, other-user blocks (pin, file, extraction, page image, location check, review), cross-project survey id, extraction fields/drawing, file and PNG page download (no-store, < 4 MiB), field review versions 1→2 and stale 409, original never overwritten, unsupported field 422, administrative mismatch detection, refusal without an explanation then acceptance with one, pin unchanged, pin recovered after signing in again, second upload as a new document, non-PDF refused, unauthenticated 401. The migration ran on that stack through `tools/portable/migrate.sh`; EF reported *no pending model changes*. (An earlier attempt hit the register rate limit; the disposable API was restarted and the run repeated.)

## Real survey (read-only, on the user's own system)
See README §3. Engine run: coverage PARTIAL, all listed Phase 1/3 expectations matched, two dimension candidates, scale inconsistent, outline and north unavailable.

## Not run / not verified
* Real-sample screenshots exist only in a scratch folder outside the repo (personal document); none are committed.
* Tamil/Sinhala rendered samples; TIFF/WebP OCR; raster drawing analysis (see LIMITATIONS-AND-SECURITY.md).

## Final integration additions (see FINAL-INTEGRATION-2026-12-06.md)
* Live HTTP against the user's stack with the real survey in a disposable project: **22/22**.
* Live browser (Playwright, frontend 4310 → API 5382): **27/27** (desktop 1440, mobile 390/360, tablet 768; no overflow; Show on page; land prefill; pin and land persisted across sign-out/in; north symbol shown without a direction).
* New specs: workspace north-symbol (10 tests in file), land area formatting (land specs 49 passed), 4 Python north-symbol tests.
* Not re-run in this pass: the e2e demo-build Playwright suite and the Persistence integration tests (the changes touched neither the schema nor those pages' behaviour beyond the two specs above).
