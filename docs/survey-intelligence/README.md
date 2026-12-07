# BuildMind V3 — Survey Plan Intelligence (Phases 1–7)

Status: **implemented and verified as stated below; not committed, pushed, merged or deployed.** Production readiness and legal survey certification are **not** claimed. Date: 2026-12-06.

Companion files: [EXECUTION-REGISTER.md](EXECUTION-REGISTER.md) · [API-AND-SCHEMA.md](API-AND-SCHEMA.md) · [TEST-EVIDENCE.md](TEST-EVIDENCE.md) · [LIMITATIONS-AND-SECURITY.md](LIMITATIONS-AND-SECURITY.md) · audit baseline [../survey-audit/SURVEY-INTELLIGENCE-AUDIT-2026-12-06.md](../survey-audit/SURVEY-INTELLIGENCE-AUDIT-2026-12-06.md)

## 1. What was built

| Phase | Outcome |
|---|---|
| 1 PDF engine | Native-text, table and layout extraction; free local OCR (Tesseract, English/Tamil/Sinhala packs) as a field-level fallback with rotation/deskew/contrast; rotated lettering; heading words (Lachchams, Kulies, Sq.Metres, Remarks) never become lot ids; states Uploaded → Customer confirmed; field warnings preserved. |
| 2 Identity, pin, prefill | Survey reference is the survey id (not a file id); owner-only access; the selected pin is persisted server-side and is never replaced by the survey's place; extracted values prefill the land review as *candidates*; reported area is distinct from calculated area and is never a boundary. |
| 3 Units, location, roads, evidence | m², ft², perches, roods, acres, hectares, lachchams, kulies; original text always kept; only verified conversions; administrative location (English/Tamil/Sinhala names), roads/lanes/frontage notes (no inferred width/ownership); per-field evidence (value, original text, page, method, region, class Reliable / Needs review / Conflicting / Not detected, warnings). No percentage confidence is shown. |
| 4 Persistence and review | `project_location_pins` (versioned, no boundary needed) and `survey_field_reviews` (immutable, versioned, cumulative); confirm / correct / reject / supply; originals never overwritten; stale versions → 409; ownership enforced on every route. |
| 5 Drawing analysis | Vector analysis of the PDF page: dimension lines and their lettered values (local OCR, agreement rule), scale consistency, draft closed outline *only if* the lines really close, north arrow *only if* an "N" sits by an unused arrowhead. Everything is a candidate; nothing is a boundary; no georeference; no pixel-derived area. |
| 6 Location validation | Provider-independent comparison (offline). Outcomes consistent / possible match / possible mismatch / clear administrative mismatch / insufficient information / validation unavailable. Parcel is always "not verified". A mismatch must be explained before survey values are accepted; the pin and boundary are never changed. Geocoding is a port with no live provider (see limitations). |
| 7 UI | Survey Plan experience only: upload page (status from the server, polling, retry) and analysis workspace (viewer + sections). Design tokens only. |

## 2. Where to look

* Frontend: `src/app/features/customer/survey/` (`survey-evidence-page`, `survey-fields-panel`, `survey-location-panel`, `survey-drawing-panel`, `survey-document-preview`, `survey-facts`, `survey-page`), `customer-api.ts`, `customer.contracts.ts`, `land/` (pin persistence and "From your survey" prefill), `core/mock/mock-survey.ts` (invented demo data).
* Python: `python-services/app/survey/{intelligence,tables,layout,units,places,ocr,ocr_image,page_text,drawing,location_check,extraction_pipeline}.py`, `app/internal/{survey_location,survey_page,survey_extract}.py`.
* .NET: `SurveyIntelligenceServices.cs`, `SurveyIntelligenceEndpointModule.cs`, `SurveyIntelligenceStores.cs`, migration `20261206021221_AddSurveyIntelligenceLocationAndFieldReviews`.

## 3. Real-survey acceptance (the sample on the user's own system)

The expectations in the directive were *checked against* the engine's output; none are hard-coded (the engine has no document-specific values). Personal content of the document is deliberately not reproduced here.

| Expectation | Result | Verdict |
|---|---|---|
| Lot 1 | `1` (PDF text, Reliable) | PASS |
| Area [extent] m² | `[extent]` m², Reliable; stays "unreviewed" until the customer confirms | PASS |
| [withheld] lachchams (V.C) | `02` kept as written, Reliable | PASS |
| [withheld] kulies | `[withheld]`, Reliable | PASS |
| [withheld] Sampleturai Road | assessment `[withheld]`, street `Sampleturai Road` | PASS |
| Samplegama South West, Jaffna | village, district `Jaffna`, DS division `Jaffna`, province `Northern` | PASS |
| Road and lane references | `Road(RDA)`, `Lane`, RDA authority, "To Sampleturai", "From Jaffna", "Street Line (50 feet)" — all Needs review, no width/right inferred | PASS (review class by design) |
| Dimension candidates [dimension A] and [dimension B] | both found by general vector+OCR methods as `CANDIDATE` (written "[dimension A]", "[dimension B]"), unit *not stated*, not confirmed as boundary sides | PASS as candidates |
| Scale | stated 1:500; lettered values imply ≈1:562 → `INCONSISTENT`, warning "do not measure distances from this page" | PASS (discrepancy reported) |
| Outline | `UNAVAILABLE`: lines around the lot label do not close; 40 open segments shown, nothing joined | Correct refusal; **no outline produced** |
| North | `SYMBOL`: an unlabelled north-arrow-like needle is found at the upper right; no direction is claimed | The first version missed it (it required an "N"); fixed generally, see FINAL-INTEGRATION |
| Survey plan number / date / bearings / boundary lengths / coordinates | Not detected (not on the document as labelled values) | Reported as missing |

Disclosure: the rule that accepts a stroke-lettered dimension (three renderings must agree and at least one must be confident) was refined after the second real value first came back unreadable. It is covered by synthetic tests, but it was tuned with sight of this one real sample.

## 4. Original versus corrected, evidence, mismatch, pin, confirmation

Shown by the HTTP run on the disposable stack ([TEST-EVIDENCE.md](TEST-EVIDENCE.md), `evidence/http-verification-disposable-stack.json`, 39/39): the extracted area stays unchanged after a correction (`extracted evidence is never overwritten`); revisions 1 and 2 are both retained; a pin saved with no boundary survives sign-out/in; a pin in another district produces `CLEAR_MISMATCH`; accepting values without an explanation is refused (`LOCATION_MISMATCH_UNACKNOWLEDGED`), an explanation is recorded and the difference stays visible; the pin was not moved.

## 5. Screenshots

`screenshots/` — upload page and analysis workspace at 1920×1080, 1440×900, 1366×768, 1024×768, 768×1024, 390×844, 360×780, plus a pending-confirmation state. **These come from the demo (mock) build and an invented sample plan** ("Sample Village East", lot 7) and carry the "Demo data" banner. No real survey screenshot is stored in the repository.

## 6. Running it

* Frontend demo: `npm run build:mock && node tools/serve-dist.mjs` then sign in with the demo customer, open *Survey plan*, upload any PDF; or `npm run start:mock`.
* Live: new image tag `v3-survey` was built for the **disposable** stack only (`bm-v3-priv`, API 127.0.0.1:5482). The user's local stack (`bm-v3-int`, port 5382) was backed up, migrated and moved to `v3-survey` with approval; see [FINAL-INTEGRATION-2026-12-06.md](FINAL-INTEGRATION-2026-12-06.md).
* Local-only extraction needs Poppler and Tesseract in the Python image (already part of the existing Dockerfile); the only new Python dependency is `numpy==2.5.5` (pinned; image deskew/rasterisation).
