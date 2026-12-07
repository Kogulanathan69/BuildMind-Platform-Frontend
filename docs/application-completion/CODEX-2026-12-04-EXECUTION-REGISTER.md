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

- DR-08 populated Summary live follow-ups 93412 and 4279 reached Design Package Ready but showed the explicitly labeled illustrative fallback. Allowing the plan's confirmation to be null did not resolve it; reverted that hypothesis. Next: capture the authorized plan/report response binding (status, required confirmation fields and exact revision match) and fix the proven contract mismatch before recapturing. Do not repeat the successful planning ZIP assertion.

- DR-01 populated state: five viewport captures passed page-overflow checks. Compared 1440×900 with the lock: actual drawing previews live in Gallery, while Reports has descriptive drawing cards and a separate reports ZIP. Corrected misleading Studio link to use the ready report's plan and added direct Gallery preview navigation. Six affected Angular tests passed. Inline sheets and combined export remain different from the reference.
- H live planning reports ZIP: browser downloaded one entry with a PDF header and valid ZIP footer; SHA-256 BD64CB096AB784A7323A3473539720F0CC6D3D94689631445544FAD8EC83E078. The same run later failed on a duplicate Summary selector, after the ZIP assertions passed. Corrected selector and started populated Summary-only run 93412 in test-results/populated-confirmed-summary.

- DR-20 compared populated 1440×900 boundary review to locked reference. Real canvas, measured area/perimeter, revision and four assigned edges now captured in the correct review state. Updated task title and shortened clipped Road frontage option. The five-viewport populated-state run 94764 passed (14.4 s), adding five screenshots in test-results/boundary-review-five-viewports; screenshots preceded the option-label fix. The taller shared hero and vertical layout still differ from the reference. Final visual acceptance remains open.

- J TESTED: DR-01/07/20/23/24 passed live navigation and page-overflow checks at all five sizes, with 25 screenshots under test-results/remaining-customer-responsive-boundary-tab. The initial harness waited for the locate-only skip action on saved land; the successful run used the boundary task tab. Customer evidence is now 100 screensize captures across 20 locked routes/states. Populated reports acceptance and full locked comparisons are separate. Four privileged screens remain gated on authorized test identities.

- I LIVE_VERIFIED for customer privilege denial: run 15894 passed in 9.4 s. The authenticated disposable customer was denied access by the Admin dashboard, Staff dashboard and Architect assigned-reviews APIs, and the Angular guards redirected all three corresponding portal routes to /forbidden.

- J TESTED: DR-05 Plans & Credits, DR-06 Settings and DR-11 Notifications passed the live five-viewport overflow and navigation batch in 12.2 s. Evidence under test-results/account-responsive-five-viewports; prior evidence untouched. Locked-reference comparisons and interactions remain open.
- D/E/F fixture check: no role credential files found in the isolated runtime state and no Admin bootstrap email setting configured on its API container. The existing bootstrap script targets a different stack and is only effective when no active admin exists. No role changes were made. Positive privileged journeys remain open.

- Workstream A CLOSED — LIVE_VERIFIED: safe 422 rejection, accepted geometric preview, saved polygon and geometry hash, rejected-head integrity, and 409 stale-write protection. Reopen only for a final regression defect.
- Workstream J TESTED for seven additional routes: batch 23575 passed in 22.0 s and captured 35 screenshots for DR-02/03/04/08/12/21/22 at all five sizes without document overflow. No generation was exercised. Output is separate from the 25 existing screenshots. Next: compare captures against locked references, including drawing-populated and other non-empty states where applicable.
- Workstream G: live Mapbox remains externally BLOCKED pending an authorized local public token. Other acceptance continues independently.

- A/I LIVE_VERIFIED for rejected and stale plan head: run 59628 passed in 17.6 s. HTTP 422 UNSUPPORTED_TOPOLOGY preserved the original revision and hash; after the valid resize, a new command against the obsolete revision returned 409 REVISION_CONFLICT and the current revision and hash remained unchanged.
- G BLOCKED for live provider acceptance: expected gitignored public/config.local.json is absent. No authorized token was located at that path.
- J TESTED for DR-16/DR-17: five-viewport run 14717 passed in 12.2 s, capturing My Projects and Create New Project without page overflow. Evidence under test-results/project-list-responsive-five-viewports. Visual comparisons and other responsive routes remain open.

- P02 geometric resize persistence LIVE_VERIFIED: run 43676 passed in 13.2 s. Authorized API accepted and validated the bedroom preview, applied it, and returned a new current revision with matching geometry hash and exact preview polygon. Measured preview width matched the requested 1% increase. Live stale-write and rejected-head assertions remain separate acceptance items.

- P02 LIVE_VERIFIED for safe rejection and valid preview: API image d1a7fd87e134 deployed to isolated bm-v3-int only. Readiness showed MySQL/Python healthy and RAG degraded under corpus hold. Legacy hallway rejection returned 422 UNSUPPORTED_TOPOLOGY with safe diagnosticCodes. A bedroom resize with explicit adjustAdjacent returned 201 with geometryValid true and hasBlockingIssues false. Initial test then read the wrong response field. Updated to candidateGeometry per API contract; persistence follow-up session 43676.
- P12 TESTED for DR-15, DR-18 and DR-19 only: run 22326 passed in 20.1 s with 15 actual screenshots and no page overflow across five viewports. Evidence: test-results/customer-responsive-five-viewports. Visual comparisons and all other routes remain open.

- P12 IN_PROGRESS: added a live Playwright mode for DR-15 Dashboard, DR-18 Project Overview, and DR-19 Land & Location. It checks document overflow and captures browser screenshots at 1920×1080, 1440×900, 1366×768, 768×1024 and 390×844. Run 22326 uses output test-results/customer-responsive-five-viewports. Recover its result, review the captures against references, and fix any overflow before extending the route matrix.
- P02 IN_PROGRESS: resumed deployment session 23600. Release publish completed and Docker was copying output into the runtime image. Resize session 61236 is gated on the new container. Recover both results before starting another deployment or resize run.

- Isolated legacy diagnostic rollout started in session 23600 (build and API-only recreation for bm-v3-int). Bounded live verification queued in session 61236, waiting for the new container. The test records the original diagnostic codes and attempts one anchored bedroom resize with adjustAdjacent, checking validation, preview width, saved revision and polygon/hash identity if accepted. Deployment and test results are pending.

- Legacy refinement HTTP contract corrected in isolated V3 source: valid candidate rejection returns 422 with an allowlisted actionable code (or EDIT_CANDIDATE_REJECTED) and safe diagnostic codes. Raw engine text and entity IDs are not returned. Malformed dependency responses retain 500 INVALID_DEPENDENCY_RESPONSE. Frontend now describes that code as a dependency failure rather than asserting adjacent-wall conflict. Focused backend tests 2 passed; frontend test 1 passed. Rollout, exact live rejection diagnostic, and successful geometric resize persistence remain open.

- Live unchanged-plan confirmation and planning report download passed (13.4 s). The authorized PDF endpoint returned HTTP 200, application/pdf, and more than 1,000 bytes for the ready report. Existing Gallery and ZIP checks were not rerun.
- Legacy resize trace: frontend candidate POST maps to .NET PlanningComputeClient's legacy preview adapter in PlanLifecycleAdapters and Python internal/v1/plans/edit-preview. The exact observed 422 detail selects CandidateRejected, which requires a contract-valid non-accepted compute result with no candidate geometry. It is different from the malformed-response branch. .NET retains Python diagnostics internally but the HTTP response omits them. Python raises UNSUPPORTED_TOPOLOGY for shared room walls unless the requested policy explicitly permits adjusting neighbors; this is a plausible cause given the hallway geometry and omitted policy, but the precise Python diagnostic was not captured. V3 resizing instead moves a selected wall through the V3 edit engine. Valid geometric resize preview and persistence remain open.

- Resize diagnostic (session 7345): one legacy candidate request returned 422 INVALID_DEPENDENCY_RESPONSE, “The edit candidate could not be accepted.” Revision 6551fb24-7b64-461d-b60c-379d3d6c6248, hallway 6.70 × 1.20 m, bounds x=6.6153–13.3153 and y=7.9159–9.1159; scale 1.05 × 1 around (0.5, 0.5), outside the room. Response did not expose a deeper solver diagnostic. The unchanged revision was confirmed and the browser displayed a ready report; obsolete heading assertion was corrected, PDF download assertion did not run.
- V3 supported edit: one focused live run passed (13.3 s). RENAME_ROOM returned ACCEPTED with revision 2; authenticated GET returned the persisted room name. This verifies revision persistence for a non-geometric edit, not a safe geometric resize. Normal confirmation test no longer requires probing legacy resize candidates; the legacy path is opt-in.

- DR-03 / DR-04: compared locked references. Regulation Evidence now renders revision-bound setback distances and source identifiers from the existing V3 envelope endpoint, with explicit synthetic status and no corpus activation. Survey uses separate upload and extraction-result panels with long-filename wrapping. Live visual acceptance is open.
- Full live customer journey reached a persisted selected plan but failed before confirmation at the resize preflight: no room returned an accepted, non-blocking candidate for the test command. The harness currently skips non-201 responses without recording their reason. Confirmation/report acceptance remains open. Previously verified generation, Gallery and ZIP evidence remains valid.

- P06 live architectural drawing ZIP: focused Playwright run passed (24.6 s). Browser download contained 11 entries spanning PDF A1, PDF A3, DXF and SVG. Every entry matched the authorized completed job's SHA-256, revision and geometry hash. Archive listing succeeded. Evidence under test-results/architectural-zip-live; archive SHA-256 2D4C8F770C6EA0839AE2D05F78D54313873D6DE6B4C403FDA1987B88834B3FF1. Planning report bundling is separate.
- Expiry evidence: the previously passed offline test verifies an immediately expired artifact returns NotFound and is purged. The live Gallery listing uses ExpiresAtUtc > current UTC. Live omission of an expired fixture remains unverified.

- DR-12 follow-up run 81891 passed (24.8 s) on isolated V3. Gallery rendered the generated SVG after navigation without query parameters and again after browser refresh with reauthentication. The project packages endpoint returned 404 to a separate authenticated customer and 401 anonymously. No artificially expired artifact was tested. Final screenshot is under test-results/gallery-refresh-isolation-fixed/.

- DR-12 visual comparison at 1280×800: confirmed working full-sheet preview with thumbnail grid and category filters. The live capture used the taller shared hero and showed raw sheet filenames. Corrected nondeterministic sheet order using natural filename sorting. Refresh follow-up first raced the asynchronous sign-in redirect; corrected the harness to wait for either the drawing or the sign-in screen. Run 81891 checks refresh and authenticated non-owner denial.

- Live DR-12 Gallery run 74941 passed in 47.7 s. A disposable project generated an SVG package, the authenticated project listing returned the correct plan/revision/geometry hash, and navigation to Gallery without query parameters rendered a decodable SVG. Screenshot: test-results/planning-journey-live-live-07144-it-and-downloads-its-report-desktop-1280/gallery-live.png. Follow-up run 29851 adds refresh and authenticated cross-owner denial and uses separate output.

- 2026-12-05: completed isolated V3 API image rebuild (image 2abffbb258e8) and recreated only the API service. /health returned OK and the new drawing-packages route returned 401 anonymously. Offline suite: 26 passed. Frontend typecheck passed after the mock compatibility edits. Focused live Gallery run is session 74941; its authenticated discovery, SVG browser render and screenshot have no final result recorded yet.

- Drawing discovery verification recovery: API build passed (0 warnings/errors). Initial offline invocation lacked NuGet assets; restored and ran the suite (26 passed, 0 failed). Port 5382 was still serving an older image (drawing-packages route returned 404); isolated API image rebuild started under compose project bm-v3-int. No live Gallery or ownership acceptance is claimed yet.

- 2026-12-05 DR-12: added V3 project-owned drawing package discovery because the prior API required a known job ID. Direct Gallery visits now look up persisted completed packages, verify project/plan identifiers, revision and geometry hash, then use existing sanitized SVG rendering. The endpoint lists unexpired SVGs from the 20 most recent completed jobs. Focused Angular Gallery regression passed (1 passed, 7 excluded by filter). Live rollout and browser refresh/navigation/project-isolation evidence remain pending.

- DR-12 drawing integration: Plan Studio links completed SVG jobs to Gallery. Gallery resolves the selected project plan revision, checks the job and sheet geometry hashes and revision numbers, uses the existing authorized downloads and sanitizes SVG previews. Gallery opened without a job link does not discover earlier jobs. Live artifact verification and screenshot comparison remain open.

- DR-08: compared the locked summary and added a CAD preview from the authorized current plan when a ready report matches its revision and confirmation. Other projects retain the labeled illustrative fallback.
- DR-12: compared the locked gallery and added a distinct Project Drawings filter with explicit empty state and accessible selected state. Gallery artwork remains illustrative until live artifact previews are integrated. Browser comparison is open for both screens.

- DR-10: applied the locked Admin dashboard's compact card grid, connected Refresh to the existing dashboard loader and linked System Health to the existing Admin route. Dashboard values still come from the authorized API.
- DR-11: added All/Unread filtering for loaded notifications and grouped recent updates and email preferences into separate cards. Failed preference writes restore the saved switch state. Browser comparison and role acceptance remain open for both screens.

- DR-09 / DR-13: used the locked references to implement the shared Architect sidebar, compact mobile navigation, API-backed profile and count cards, direct links to both review queues, and separate assigned-revision and review-detail panels. Existing review authorization and decisions remain in use. The focused Architect suite passed 3/3 before a final mobile grid row adjustment. No live screenshot or reference acceptance is claimed.

- DR-14: compared the locked Staff Projects reference and implemented its metadata table, status controls and date ordering. Inspected the authorized backend contract: status and sorting run before pagination, and the endpoint exposes no free-text search. ID/status text matching is explicitly limited to the current page. Live browser comparison and role acceptance remain open.

- DR-14 / P08: Staff monitoring now pages through the authorized API response, filters the current page by project/record ID or status, and hides previous results while loading a different page or monitoring kind.
- DR-13 / P09: Architect requests now shows a loading state before deciding whether the assigned queue is empty and prevents duplicate fetches. Live portal, locked reference and responsive acceptance remain open.

- P02: the old fixture omitted edge roles. The focused live fixture assigned road frontage, side and rear roles against the confirmed revision. Focused Playwright run: 1 passed. It submitted generation, checked the returned land and requirements revision IDs, opened a generated alternative and read the persisted plan with exactly two floors. It stopped before refinement and report creation by design.
- DR-22: the Generate button now exposes its disabled reason to assistive technology and displays it visibly. The targeted boundary role Angular suite passed 7/7. Live responsive verification of the new message remains open.

- P10: projected the assistant launcher into the customer header's normal layout so it reserves space beside navigation controls, including on mobile.
- P02: recovered the rerun. It reached the generation screen, but Generate remained disabled and no generation request was submitted. The final error snapshot shows sign-in; it does not identify which readiness condition originally kept Generate disabled. No generated plan or floor geometry can be attributed to this attempt.

- DR-24: discard late SVG previews when a different sheet, project, plan or revision is active and surface download errors. TypeScript verification passed.
- P02: the running two-storey rerun was preserved. For future runs, corrected obsolete alternatives selectors and added a generation response assertion for the persisted land and requirements revision IDs. These test edits were made after the current run launched.

- P02 recovery: original two-storey run failed after successful requirements save and sign-in, waiting for a dashboard link named “Planning journey”. The captured dashboard shows that text as a heading and exposes “Continue planning” as the link. That attempt never clicked Generate, so there is no job or plan geometry attributable to it. The test now targets the new project's actual link and follows generation navigation in-app. The affected rerun was started against ports 4310/5382.

- P02 / P13: added and passed one Angular mock regression covering project-scoped requirement history and stale revision rejection. The live Playwright journey now accepts `BUILDMIND_E2E_MULTISTOREY=1` and asserts two floors in persisted plan geometry. Started it against ports 4310/5382 with traces disabled. No passing live result is recorded here.

- DR-24 / P06: Plan Studio can download a ZIP of the drawing files returned by a successful artifact job for the displayed revision. Downloads use the authorized artifact endpoint. Planning reports remain a separate ZIP. Live multi-format artifact verification remains open.
- P02 / P13: the mock V3 requirements endpoint now returns project-specific revision history and rejects stale writes, restoring the mock requirements workflow after introduction of the revision list. Live requirements-to-generation acceptance remains open.

- DR-01 / P06: renamed the report-only ZIP to reflect its actual contents, directed users to Plan Studio for drawing exports, and prevented ZIP assembly from switching projects if navigation occurs during download. Angular ReportsPage suite: 6 passed. The combined revision-bound drawing and report ZIP and live artifact verification remain pending.
- Recovery status: P02 live generation and multi-storey confirmation, P03 locked-reference verification across all 24 screens, P04 provider/fallback acceptance, P05 customer journey, P06 artifact/preview/package acceptance, P07–P09 live role journeys, P10 cross-portal layout verification, P11 API and authorization verification, P12 five-viewport browser evidence, P13 final regression, and P14 replacement archive remain open.

- Recovery correction: explicitly ignored `/public/config.local.json`; `git check-ignore --no-index public/config.local.json` confirms the rule. Earlier statements that it was already ignored were incorrect.
- Requirements persistence correction: select highest revision regardless of response ordering; reset state when project changes; ignore stale asynchronous load responses; block saving until revision loading succeeds. Updated the obsolete heading assertion. Angular targeted suite: 10 passed across 2 files.

- P10: `npm run check:tokens` passed (0 raw colours outside tokens across 701 files); `npm run check:contrast` passed (56/56); `npm run lint` and `npm run typecheck` passed.
- P02: the disposable live journey successfully reached the real catalogue and requirement-save requests, but browser acceptance is blocked by the local Playwright/static-server lifecycle. The runner log is retained under `evidence/` and must not be represented as a passing journey.
- P10: moved the existing customer assistant dock from the sidebar bottom into the desktop header edge; formatting and TypeScript checks passed, and a production build was started after the change.
- P03 DR-15–DR-19: preserved the existing API-backed Dashboard, Projects, Overview and Land workflows; added the supported optional location reference to DR-17 project creation while keeping exact pin/boundary capture in DR-19. Formatting and TypeScript verification passed; lint was run for the modified batch.
- P04/P13: confirmed the runtime configuration loader merges a git-ignored `config.local.json` after tracked `config.json`; no Mapbox token was created or exposed. Fresh token and contrast checks passed; TypeScript check passed.

- DR-08 / populated QA: the GET plan response nests a six-field PlanConfirmationSummary, whereas POST confirm returns four additional fields. Angular now parses each contract independently, preserving required confirmation fields and checking that the confirmation geometry hash matches the displayed head. Angular app and spec type-check passed. Live populated Summary acceptance and its five screenshots remain open. The desktop Playwright rerun with Mailpit at 8227 was started (session 66471); recover the original result before rerunning, and build/serve the corrected bundle before acceptance if 4310 is serving an older bundle.

- DR-08 populated acceptance: development build passed. Prior run submitted before Angular accepted the sign-in inputs. The live harness waits for the Angular control to accept input before submitting. Isolated desktop Playwright passed in 16.7 s and verified the real confirmed-floor-plan preview. Five DR-08-confirmed-plan screenshots preserved in evidence, with no document-level horizontal overflow at those widths. Locked-reference comparison remains open.

- DR-08 locked comparison at 1440 x 900: replaced the promotional hero with the reference's Project Summary header and readiness badge, constrained the live CAD preview to keep actions in view, added the Gallery action and displayed the confirmed revision in Project Facts. Verified against locked DR-08-project-summary.png and the refreshed live DR-08-confirmed-plan-1440x900.png. Differences remain in the shared navigation/chrome, card metrics and deliverable grouping. The live preview uses the actual project geometry. Exact visual parity is still open. Targeted Angular suites: 22 passed across customer redesign and Plan Canvas. Isolated live test: 1 passed in 16.3 s, with captures and document overflow assertions at all five required viewports.

- DR-05, DR-06 and DR-11: recovered the missing comparison inputs, recaptured the three live account routes in one passing Playwright run (17.2 s), and preserved 15 screenshots in docs/application-completion/evidence. No document-level horizontal overflow at the five required sizes. Compared 1440 x 900 captures directly with the locked PNGs. DR-05 shows actual entitlement and catalogue values but uses an unboxed plan grid, omits the header sandbox badge, and lacks the emphasized unlimited card. DR-06 has the four expected sections but displays vertical anchors and stacked panels rather than the locked top tabs and profile plus security/regional summary. DR-11 has the two filters and a functioning preference control but its current screenshot has no notification rows; populated-state comparison and mark-read acceptance remain open. Shared header/sidebar visual differences are visible on all three. No billing activation or existing-account mutation was performed.

- DR-05 locked layout correction: compact title and test-mode badge, live entitlement panel, aligned catalogue cards with highlighted unlimited tier, and bottom sandbox notice. Kept backend-supplied prices, plan descriptions, gate state and expiry. Nine PlansCreditsPage tests passed. Live account batch passed in 11.4 s; five refreshed DR-05 captures preserved. Compared the new 1440 x 900 capture to the locked PNG. Shared shell and details of spacing and labels still differ. No live checkout was submitted.

- DR-11 locked layout correction: compact header, highlighted selected filter, full-width preference control, card empty state, formatted notification dates and explicit read status badges. The targeted Angular functional test passed. The isolated account browser batch passed at five widths and refreshed DR-11 screenshots. The live fixture has an empty inbox; populated browser acceptance and mark-read against the isolated API remain open.

- DR-06: replaced the promotional Settings hero and vertical navigation with a compact heading and horizontal section links. Desktop now places Profile beside a live email security summary, session management link and regional defaults. Existing profile, password, verification and session controls remain connected. Angular development build passed; isolated account browser batch passed in 19.2 s with five refreshed DR-06 screenshots and no document-level horizontal overflow. Section links scroll to controls, so exact locked tab interaction and live account mutations remain open.

- Live expired-artifact listing verified: the authorized owner saw a new SVG package for a generated plan. The opt-in harness aged only the SVG metadata of its newly created project and job within bm-v3-int, matched the affected row count to the live package sheet count and confirmed the authenticated discovery endpoint omitted that job. No database rows or files were deleted, and no retention settings changed. Desktop Playwright passed in 17.4 s. Original output: evidence/gallery-expiry-live.log. Live expired-download probing was not performed; existing offline download coverage is retained.

- DR-06 live profile persistence verified on a fresh disposable customer. The email field was disabled, Save profile returned HTTP 200, an independent GET confirmed the updated name and original email, and navigating away and back loaded the saved name. Five populated screenshots captured with overflow checks. Original runner output: evidence/profile-save-live.log (1 passed, 11.3 s). Password and session mutations were outside this check.

- DR-11 customer preference acceptance: prevented editing before the saved email preference loads. Live disposable customer test toggled it, received HTTP 200, independently read the stored value, navigated away and verified the saved value on return. Five updated screenshots and original Playwright output under evidence/; inbox row mutations still require a populated notification fixture.

- D/E/F: aggregate read-only query of active users and active principal roles in bm-v3-int returned Admin 2, Staff 2, Architect 1. Available role credentials could not be established from fixture files or environment variable names. No identities, credentials or assignments were changed. Positive role workflows and their four locked responsive screens remain gated on authorized test sign-in. Evidence: evidence/isolated-role-assignment-counts.txt.

- Customer responsive recovery: earlier screenshots were missing from their disposable outputs. Parallel recovery hit HTTP 429. Combined the three entry paths under one fresh account after the limiter window reset, without changing controls. Run passed in 35.5 s and saved 85 screenshots for DR-01, DR-02, DR-03, DR-04, DR-07, DR-08, DR-12, DR-15, DR-16, DR-17, DR-18, DR-19, DR-20, DR-21, DR-22, DR-23, DR-24 with document overflow assertions. Original runner output: evidence/customer-locked-batch-retry.log. Locked visual comparison remains tracked separately.

- Reviewed desktop browser captures against all 20 customer references and recorded concrete differences in LOCKED-SCREEN-COMPARISONS.md. The four privileged comparisons require authorized identities. Follow-up Playwright passed in 33.3 s and captured the arranged manual canvas, locate and boundary review states, generated alternatives and expanded comparison across five viewports. Updated evidence for DR-07/19/20/22/23 is preserved under evidence/. Visual comparisons of these newly captured states remain to be updated.

- DR-02: aligned the Architect Review heading, directory, and history panels with the reference. Fixed the stale history race on project navigation by cancelling the previous request when the route changes or a retry starts. Focused Angular tests passed 2/2, including cancellation and the existing consent boundary. New request submission still requires a product-authoritative consent policy contract for this customer flow. Updated browser comparison remains open.

- DR-04 live customer upload and extraction: browser uploaded a synthetic survey PDF, API accepted with 202, worker reached Completed with no failure code, and the evidence route rendered the extracted 12 m measurement. The first harness run treated HTTP 200 on pending extraction as complete; the corrected check waits for the worker state. One passing run in 15.2 s, original output evidence/survey-upload-live-completed.log. Ten populated screenshots preserved across upload/list and extraction evidence at five viewport sizes. Human acceptance of extracted measurements remains separate.

- DR-04 survey review: wired the authorized review-history endpoint so reopened evidence submits against the persisted revision, and disabled Record review until the history version is loaded. Targeted Angular API and survey units passed 26/26. Live browser submitted a review, independently confirmed revision 1 stored the confirmed 12 m measurement, reopened the evidence, and successfully created revision 2. Original log: evidence/survey-review-persistence.log (1 passed, 18.4 s). Review confirmation leaves the land boundary confirmation workflow separate.

- P13 regression at current source checkpoint: frontend app/spec typecheck and lint passed. Formatted the two files flagged by Prettier and rechecked them. Token and contrast gates passed (702 source files, 56 contrast pairs). Corrected test fixtures to account for the optional local config request and Admin RouterLink providers, and added coverage for runtime Mapbox override merging. Full frontend rerun passed 1019/1019 across 105 files, followed by successful production-configuration and mock builds. Isolated backend Workflow suite passed 200/200. Original logs under evidence/frontend-regression*.log and evidence/backend-workflows-regression.log. These are software checks and do not clear the live privileged acceptance or Production NO-GO.

- DR-07: the plot-inclusive SVG formerly pushed arranged rooms below the desktop fold. Constrained its normal-zoom height in Manual Plan only and kept the larger canvas when zooming in. Added a live assertion that the arranged room is visible and at least 90% in the desktop viewport. Five refreshed captures saved, with no document overflow. Focused Angular: 33 passed. Live customer batch: 1 passed in 44.9 s. Evidence: manual-canvas-focused.log and manual-canvas-framing.log.

- DR-23: implemented a dedicated comparison view reachable from generated cards. It shows live metrics, compact CAD previews, and per-alternative Open in Studio actions in a labelled scrollable table. Back returns to cards. Focused tests passed 14/14 after updating assertions to open the view. Isolated browser flow passed in 20.2 s, opened comparison and selected a plan from it, and saved five responsive captures. The comparison still shares the generation page header and readiness panel, so the locked standalone framing remains open.

- DR-23 foreground layout verified: switching to comparison replaces the generation hero and readiness panels with a compact Layout Comparison heading and places the live preview/metrics table first. Back restores the same cards and job. Compared refreshed 1440 x 900 capture against the lock; the full preview, metrics and selection table fits in the viewport. Differences remain in shared chrome and metric presentation. Fourteen targeted tests passed; isolated Playwright passed in 19.2 s with five widths and Studio selection. Evidence: layout-comparison-foreground.log and refreshed DR-23 captures.

- DR-15 locked layout: prioritizes the project creation action, compact project counts, and continuation list immediately below the header. Removed decorative photographs from this workspace route. Current 1440 x 900 capture shows real counts and next action above the fold. Shared chrome and per-project progress representation still differ from the locked reference. Dashboard unit checks 3/3; live navigation and overflow check passed across five widths, with refreshed screenshots and dashboard-locked-live.log preserved.

- DR-17: form-first two-column layout with a compact workspace heading and workflow panel. Browser submitted a fresh NewBuild project, received HTTP 201, navigated to its Land & Location route, and independently read the submitted name and locality from the API. Two Angular tests and the isolated browser check passed (13.9 s). Five viewport screenshots preserved. Compared the fresh 1440 x 900 capture to DR-17. The form and workflow layout match the main structure. The workflow uses text steps and the supported project fields, with shared shell differences. Evidence: create-project-locked-live.log and DR-17 captures.

- DR-16: compact header and three-column desktop grid, with live project state and next actions visible without large illustrative photographs. Isolated browser verified unmatched and matching search queries plus Archived/In progress filtering of a real draft project. Five refreshed viewport captures saved. Focused Angular: 3 passed. Playwright: 1 passed in 12.0 s (my-projects-locked-live.log). Compared desktop capture to locked reference; per-project CAD or plot preview tiles remain open and the shared shell differs.

- DR-16 plot preview: My Projects loads saved parcel geometry through the authorized customer API for cards with a satisfied land-confirmation milestone. It uses the existing 12-project lifecycle lookup bound and keeps the text card usable when a preview is unavailable. Live test verified the saved 600 m² polygon, search and status filters, and five refreshed viewport captures (11.2 s). Three focused Angular tests passed. Evidence: project-parcel-preview.log. Confirmed floor-plan thumbnails remain a separate gap.

- DR-16 confirmed CAD tile: wired the existing authorized plan listing to select a confirmed head and used plan detail to verify project, plan, revision, confirmation ID and geometry hash before rendering. Missing or changed heads fall back to the saved parcel tile. Existing lifecycle limit bounds requests. Isolated browser verified the actual confirmed Revision 1 thumbnail and saved five viewport captures. Twenty-six Angular tests passed and Playwright passed in 16.3 s. Evidence: confirmed-project-tile.log and DR-16-confirmed-project files.

- DR-18: compact Project Overview header and progress panel. The next-action panel uses the actual saved parcel and area from the authorized land endpoint. Response guards prevent different projects from overwriting the displayed project facts after navigation. Four focused Angular tests and isolated Playwright (13.8 s) passed; live assertion verified the 600 m² parcel and five viewport captures. Evidence: project-overview-parcel.log and refreshed DR-18 screenshots. Saved programme and active revision metrics remain to be shown alongside land.

- DR-18 populated metrics: Overview now shows saved land area, floor count and ground-floor room count, and links to the latest listed plan head. Uses the authorized requirements and plan catalog without assuming an active plan where none is returned. Targeted Angular passed 24/24. Isolated browser verified 600 m², one floor/four ground-floor rooms, and the real Revision 1 link, with five populated captures. Evidence: project-overview-metrics.log (15.4 s) and DR-18-populated-metrics images.

- DR-01 drawing previews: Reports now displays up to four actual saved SVG sheets from the latest authorized drawing package, with shared Gallery validation of project, job, revision and geometry hash, plus existing SVG sanitization. Four previews decoded in the live browser and five DR-01 captures were saved. First combined run reached Gallery navigation but hit a duplicate-link test selector. Updated it to target the explicit preview link and corrected the Studio link to use the drawing package plan ID. Angular Reports/customer redesign suites passed 14/14 before the link-only correction. Follow-up combined live run session 74909 is pending; recover it before rerunning. Evidence: reports-actual-previews.log, reports-gallery-preview.log and DR-01-generated-drawing-previews images.

## Claude continuation — 2026-12-05

- Pending Reports-to-Gallery live test resolved: run 74909 had failed because the dev server showed a Vite error overlay caused by a TypeScript error (reports-page.ts `previewPlanId.set(job.planId)`, optional planId). Fixed; typecheck and development build pass; live run passed (30.7 s). Log: evidence/reports-gallery-preview-resumed.log.

### Privileged acceptance (disposable stack bm-v3-priv, API 5482)
- Authorized choice: a new throwaway stack with an empty database and new test identities (bootstrap admin, invited staff, assigned architect). Existing data and roles were not touched. Test credentials are kept outside the repository.
- Live results: routes 3/3, write workflows 5/5, customer review share 1/1, populated screens 1/1, security and role boundaries 1/1, password recovery 1/1. Logs: evidence/privileged-*.log.

### Defects found and fixed
- Architect selection: customers can pick an eligible architect from a directory; the backend resolves the recipient id (backend offline checks 26/26).
- Reports: preview plan id error, per-format exports (DR-01). Locked-screen gaps addressed for DR-02, DR-09, DR-10, DR-13, DR-14.
- Password rules aligned with the backend (registration and change 8-15, sign-in up to 128).
- Reset-password email link setting added to tools/portable/configure.sh (applied to the privileged stack only).
- Demo build: land edges now carry boundary roles; a registered demo account can verify its email.
- Accessibility: target-size violation in advanced requirements fixed.
- Backend: account security status ignored a sign-up code verification, so a verified customer's profile showed "Not verified". AccountSecurityStore now reads both records. New persistence test failed before the fix and passes after it. API image rebuilt and bm-v3-int-api-1 recreated (previous image tagged v3-int-pre-email-status).
- Outdated browser specs updated for current headings, collapsed sections, password length, sign-up email code and project cards.

### Verification results
- Frontend `npm run verify` exit 0: 106 files, 1024 tests; statements 77.02%, lines 77.74% (final-frontend-verify.log). Typecheck, lint and format re-run after the later spec edits: exit 0.
- Demo browser suite, all widths: 216 passed, 84 skipped (live-only), 0 failed (final-browser-mock.log).
- Live customer suites on bm-v3-int, one test at a time with pauses for the sign-in rate limit: 7/7 passed (final-live-customer-rerun.log). The first batch attempt, with failures from rate limiting and outdated specs, is kept in final-live-customer.log.
- Python: 1652 passed, 1 skipped (final-python-regression.log).
- Backend unit suites: Application 370/370, Infrastructure 1855/1855, Reports 204 passed 1 skipped, Requirements 648/648, Workflow 200/200 (final-backend-regression.log). ContractTests and Jc01.Isolated printed no results.
- Persistence: 481/481 listed tests have a passing run across two runs (final-persistence-regression.log, final-persistence-remaining.log).
- After the account security fix: email code 10/10, session security 25/25, administration 12/12 (email-status-fix-tests.log; the first combined run in that log hit its time limit after the email and session tests), Infrastructure unit suite re-run (final-backend-infrastructure-after-fix.log).
- Screenshot tests overwrite some tracked PNGs; they were restored from HEAD.

### Open
- See KNOWN-LIMITATIONS-2026-12-05.md and ACCEPTANCE-MATRIX-2026-12-05.md. Mapbox remains BLOCKED. Production remains NO-GO.

### Final archive
- C:\Users\kogul\Downloads\BuildMind-V3-Final-Completion.zip. The 2026-12-04 partial archive is preserved beside it as BuildMind-V3-Final-Completion-2026-12-04-partial.zip.
- Checks on the archive: every entry matches MANIFEST-SHA256.txt; no key or token shaped strings; comparison with the local stacks' secret files matched only fixed values already written in tools/portable/configure.sh (a local Mailpit placeholder and two certificate/key file paths).
- The archive is an acceptance handover with open items, not a certification of final verified completion.

## Final closure phase — 2026-12-05

| # | Item | Result | Evidence |
| --- | --- | --- | --- |
| 1 | Live Mapbox with an authorized token | BLOCKED: no authorized token was available; nothing was substituted | KNOWN-LIMITATIONS-2026-12-05.md |
| 2 | DR-04 survey PDF preview | Fixed (new survey document preview component); live upload run passed and the captures show the PDF painted | closure-survey.log, DR-04 captures |
| 3 | Password reset email link | `PublicBaseUrl` applied to `bm-v3-int` (previous `api.env` kept) and its API recreated; live test failed before and passed after | reset-link-live.log |
| 4 | Existing Admin, Staff, Architect accounts | Read-only verification of 2 Admin, 2 Staff, 1 Architect: active, verified, single active role each; privileged endpoints refuse anonymous calls. Roles and data unchanged. Sign-in BLOCKED (credentials unknown) | existing-privileged-accounts.log |
| 5 | Expired artifact download | Passed on the disposable stack: owner, ranged, architect, other customer and anonymous requests refused after expiry; timestamp restored | artifact-expiry-download.log, artifact-expiry-probe.py |
| 6 | ContractTests and Jc01.Isolated | 519 passed 0 failed; 41 passed | contract-and-jc01.log |
| 7 | 24 locked screens | Corrections applied to the shared shells and screens; all compared at 1440 x 900. No pixel-parity certification; DR-19 not accepted | LOCKED-SCREEN-COMPARISONS.md, ACCEPTANCE-MATRIX-2026-12-05.md |
| 8 | Affected regression, sequential | See below | closure-*.log |

### Corrections made during the closure review
- Shared customer, admin, staff and architect shells and page headers; dashboard, project list and overview, plans, settings, notifications, requirements, regulation evidence, admin dashboard and staff monitoring layouts.
- Design Studio canvas now fits the desktop viewport.
- Layout generation: with results on screen the inputs collapse to a summary row; the envelope viewer moves into Advanced details.
- Alternative card drawings now honour their intended height.
- Gallery opens on the floor plan sheet (new test failed first, then passed).
- Room labels of L-shaped rooms no longer land on a neighbouring room (new test failed first, then passed).
- Screenshot capture now waits for loaded data; earlier loading-state captures were replaced.

### Closure regression
- Frontend `npm run verify` on the final source: 107 files, 1032 tests passed; typecheck, lint, format, token, contrast and both builds passed (closure-frontend-verify.log).
- Demo browser suite on the final source, all widths: 221 passed, 83 skipped (live-only), 0 failed (closure-browser-mock.log).
- Live customer runs on `bm-v3-int`: customer, integration repair, planning journey (default, multi-storey, responsive batch, account, survey, gallery, project tile, metrics, reports, profile, notification). Two tests first failed on the sign-up rate limit (429) and passed when repeated with pauses. Account, customer and repair runs preceded the last generation, studio, gallery and label edits, which do not touch their screens; the responsive batch and project tile runs followed the last edit.
- Live privileged runs on the disposable stack (reseeded first): routes 3/3, workflows 5/5, revision share 1/1, populated screens 1/1, recovery 1/1, security 1/1.
- Backend and Python suites were not repeated: no backend source changed after their last runs.

### Final archive (closure)
- `C:\Users\kogul\Downloads\BuildMind-V3-Final-Completion.zip` is replaced only after the new archive verifies; the previous final archive and the 2026-12-04 partial archive are kept beside it. The archive checksum is reported in the handover, since the register is inside the archive.
- Status remains: open items, not certified final completion. Production NO-GO. Nothing committed, pushed or deployed.

## Live Mapbox verification — 2026-12-05 (after the closure phase)

An authorized public token was added by the user to the git-ignored `public/config.local.json`. This supersedes item 1 of the closure table. The token was not printed, traced or archived.

| Check | Result |
| --- | --- |
| Street map, place search (Kandy), pin, save to server, pin kept across view switch | Passed live |
| Draw four corners on the map, server projection, save boundary | Passed live |
| DR-19 at five viewports and satellite view capture | Captured; compared with the locked reference |
| Satellite raster imagery | BLOCKED: tiles answer 429 with a rate limit of -1 while the style and street tiles answer 200. Attributed to the Mapbox account |
| `e2e/mapbox-live.spec.ts` | Fails only on the satellite tile assertion (mapbox-live.log). One run also saw the draw map not report loading within 45 seconds; the next run did not |

### Changes
- A map that loaded and then has some imagery refused stays usable and says so, instead of reporting that the map could not be loaded (new test failed first, then passed).
- DR-19 and DR-20: task tabs moved into the page header, compact location column, taller map, confirmation actions at the fold.
- Demo suite checks for the mock build now wait for the page to render. The immediate check could skip a demo test under load without failing the run, so skip counts in earlier demo runs include such tests.

### Regression
- Frontend `npm run verify`: 107 files, 1033 tests passed; typecheck, lint, format, token, contrast and both builds passed (closure-frontend-verify.log).
- Live customer runs after the land changes passed; one test met the sign-up rate limit (429) and passed on rerun (closure-batch.log, closure-custlive-map.log, closure-custlive3-map.log).
- Demo browser suite, all widths, rebuilt and rerun with the corrected check: 224 passed, 84 skipped (all live-only), 0 failed (closure-browser-mock.log).
