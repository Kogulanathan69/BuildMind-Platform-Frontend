# Execution register

Status vocabulary: NOT STARTED · IN PROGRESS · IMPLEMENTED · VERIFIED · PARTIALLY VERIFIED · BLOCKED · FAILED. "VERIFIED" here means a test or HTTP check that was actually run and read (see TEST-EVIDENCE.md); implemented but unexercised work is marked IMPLEMENTED.

| Phase | ID | Requirement | Main files | Impl | Test | Evidence | Depends | Limitation / blocker |
|---|---|---|---|---|---|---|---|---|
| 1 | 1.1 | Native text, tables, column orders, headings never lot ids | `survey/{layout,tables,intelligence}.py` | VERIFIED | VERIFIED | pytest 1740 passed/1 skipped; real sample | – | – |
| 1 | 1.2 | Local OCR: scans, mixed, rotated, low quality; field-level fallback | `survey/{ocr,ocr_image,page_text}.py` | VERIFIED | PARTIALLY VERIFIED | local OCR tests (`tests_local`) on synthetic scans | 1.1 | Tamil/Sinhala rendered samples not verified; TIFF/WebP not preprocessed |
| 1 | 1.3 | States + field warnings | `survey-facts.ts`, pipeline | VERIFIED | VERIFIED | survey-facts spec, workspace spec | 1.1 | – |
| 2 | 2.1 | Document identity (survey id, owner, revisions) | `SurveyExtractionWorker.cs`, services | VERIFIED | VERIFIED | persistence P04, HTTP cross-project checks | – | – |
| 2 | 2.2 | Pin independent of survey, never replaced | `ProjectLocationService`, `land-page.ts` | VERIFIED | VERIFIED | HTTP: save with no boundary, recover after sign-in, not moved by survey; land specs | 2.1 | – |
| 2 | 2.3 | Prefill land review; reported ≠ calculated area; explicit confirmation | `land-page.*`, `LandService` | VERIFIED | PARTIALLY VERIFIED | land specs; unit tests | 4.1 | Not run end-to-end in a real browser against live land confirmation |
| 3 | 3.1 | Units, original values, verified conversions only | `survey/units.py` | VERIFIED | VERIFIED | pytest; real sample ([withheld] lachchams, [withheld] kulies kept as written) | – | – |
| 3 | 3.2 | Admin location, roads, per-field evidence/classes | `survey/{places,intelligence}.py` | VERIFIED | VERIFIED | pytest; real sample | 1.1 | OCR misreads possible |
| 4 | 4.1 | Review workflow (confirm/correct/reject/supply), versions, concurrency | `SurveyIntelligenceServices.cs`, stores, endpoints | VERIFIED | VERIFIED | 44 service unit tests; persistence 15/15; HTTP 39/39 | – | Migration applied to local V3 DB with approval |
| 4 | 4.2 | Ownership/cross-project/unauthenticated blocks | endpoints | VERIFIED | VERIFIED | HTTP checks | – | – |
| 5 | 5.1 | Dimension lines/values, scale check, draft outline, north | `survey/drawing.py` | VERIFIED | VERIFIED | 16 drawing tests; real sample | 1.1 | Vector PDFs only; real sample: outline and north unavailable |
| 6 | 6.1 | Provider-independent comparison, tolerances, outcomes | `survey/location_check.py`, `SurveyLocationService` | VERIFIED | VERIFIED | 18 tests; HTTP mismatch + acknowledgement | 4.1 | No live geocoder |
| 6 | 6.2 | Live geocoding | – | NOT STARTED | – | – | approval | **BLOCKED**: needs provider activation/billing/terms approval |
| 7 | 7.1 | Upload page (status, polling, retry, limits) | `survey-page.*` | VERIFIED | VERIFIED | specs; browser spec at 7 widths | – | Progress is the server's status word only (no upload % available from the API) |
| 7 | 7.2 | Viewer (pages, zoom, fit, rotate, full screen, download, source mark) | `survey-document-preview.ts` | VERIFIED | VERIFIED | workspace spec; browser check of mark and rotation | 7.3 | Image formats other than PDF get zoom/rotate only; highlight on rotated deskewed scans may be offset |
| 7 | 7.3 | Workspace sections, location panel, drawing panel, confirmation | `survey-*-panel.ts`, evidence page | VERIFIED | VERIFIED | 9 workspace tests; browser spec incl. axe WCAG 2.2 AA | 4.1, 5.1, 6.1 | Demo-build screenshots only |
| 7 | 7.4 | Responsive 1920/1440/1366/1024/768/390/360, no overflow, keyboard, contrast | e2e `survey-intelligence.spec.ts` | VERIFIED | VERIFIED | no horizontal overflow asserted at each size; axe clean; contrast 56/56 | 7.3 | – |
| – | 9.1 | Isolated live stack run | images `v3-survey` (api, python, migrator) | VERIFIED | VERIFIED | HTTP 39/39 on `bm-v3-priv` | – | Also applied to `bm-v3-int` after backup; live HTTP 22/22, browser 27/27 |
| – | 9.2 | Full regression, sequential | – | – | see TEST-EVIDENCE.md | – | – | one a11y test flaked under load, passed alone |
