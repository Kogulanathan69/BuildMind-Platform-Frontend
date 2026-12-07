# Survey Plan Intelligence: functional audit, 2026-12-06

Investigation only. No code, database, API contract or configuration was changed. No paid AI, OCR or geocoding service was called. Production remains NO-GO.

Personal names, deed numbers and the notary named on the plan are deliberately left out.

## 1. Summary

The uploaded plan is a one-page AutoCAD PDF with a good text layer. Its extent, lot number and administrative location are plain text. The extractor lost them because it only matches a few exact English sentence patterns, and the one thing it did "find" was a table column heading. The client then has no path from an extraction into the land record at all.

Two boundary dimensions on the drawing are not text (they are drawn as line strokes), and the plan states no bearings and no coordinates. Part of what was asked for therefore cannot be extracted from this document by anyone; part needs drawing recognition that does not exist yet.

## 2. Evidence

| Item | Value |
| --- | --- |
| Survey record | isolated `bm-v3-int` stack, uploaded 2026-12-06 01:10 UTC, 19,041 bytes, status Completed |
| Stored result | method `PDF_TEXT`, outcome `COMPLETED`, lot `"Lachchams"`, area null, measurements `[]` |
| Source text of the wrong lot | `Lot No. Lachchams RemarksSq.Metres` (the table header row) |
| Running code | the four extraction modules checked are byte-identical to the WSL source |
| Reproduction | calling the running Python pipeline on the same bytes gives the same result |
| Project land record | **no land revision, so no saved map location** |

### What the document actually states

| Field | On the plan | Form | Extracted |
| --- | --- | --- | --- |
| Lot number | 1 | table text, also `Lot 1` on the drawing | wrong |
| Extent | [extent] Sq.Metres (row and total agree) | table text | no |
| Local extent | [withheld] Lachchams (V.C) and [withheld] Kulies (table and words agree) | table and sentence | no |
| Village / GN division | Samplegama South West / Sample Division (X/00) | text | no |
| DS division / District / Province | Jaffna / Jaffna / Northern | text | no |
| Address | Assessment No. [withheld], Sampleturai Road, Ward [withheld], Jaffna Municipal Council | text | no |
| Roads | `Road (RDA)` on the east side, `Lane` on the north side, 50 ft street line | text and linework | no |
| Land name, earlier plan reference | present | text | no |
| Scale | 1:500 | text | no |
| North | north arrow symbol | graphic | no |
| Two dimensions | [dimension A] and [dimension B] (drawn with a decimal mark that looks like a comma; no unit written beside them) | vector strokes, not text | no |
| Length of every boundary segment | **not on the plan** | | |
| Bearings | **not on the plan** | | |
| Coordinates or grid | **not on the plan** | | |

## 3. Root causes: existing functionality that fails

| # | Failure | Cause | Where |
| --- | --- | --- | --- |
| F1 | Lot reference shows "Lachchams" | the lot pattern takes whatever word follows `Lot No.`; in extracted table text that is the next column heading. `Lot 1` is not accepted because `No`, `number` or `#` is required | `python-services/app/survey/metadata_extractor.py:15-50` |
| F2 | Area not extracted | the pattern needs `Area` or `Extent` immediately followed by a number and unit. It cannot read a table, and does not even accept `Sq.Metres` (tested: `Extent : [extent] Sq.Metres` fails) | same file, `:21-93` |
| F3 | OCR never ran | OCR is tried only when nothing at all was found, so the false lot value suppressed it | `app/internal/survey_extract.py:84-90`, `app/survey/extraction_pipeline.py:45-52` |
| F4 | Looks successful when it failed | any single match gives `COMPLETED`; the review screen shows neither the diagnostics nor the lot's source text | `extraction_pipeline.py:50-61`, `survey-evidence-page.html:157-181` |
| F5 | The map pin is lost | before a boundary exists the pin is held only in the land page's memory. "Upload survey plan" navigates to another page, which discards it. It is stored only as part of a land revision | `land-page.ts:164, 419-437`, `land-page.html:165`, `land-location-section.ts:68-80, 278-283` |
| F6 | Manual entry presented as the next step | with no boundary measurements the review screen says nothing reliable was extracted and offers only "Enter boundary manually", with no survey context | `survey-evidence-page.html:40-49` |
| F7 | Latent: area could not be saved from an extraction as it stands | the extraction's `source.file_id` is the **storage** id, while `reportedArea.sourceFileId` must be the **survey** id | `SurveyExtractionWorker.cs:232`, `PlanningServices.cs` `ValidateReportedAreaAsync` |

F5 matches the evidence (no saved location on the project) and the code. What was clicked on screen was not observed.

Fixing F3 alone would not help this document: forced local OCR was run on it, and the same patterns found nothing in the OCR text.

## 4. Missing functionality

| # | Missing |
| --- | --- |
| M1 | Layout-aware reading of tables and label/value blocks |
| M2 | Sri Lankan units: perches, acres/roods/perches, hectares, lachchams (V.C and P.C), kulies. The area unit list is only `m2`, `ft2`, `unknown` in Python, and `M2`, `FT2`, `Unknown` in .NET |
| M3 | Dimension recognition on the drawing. Only sentences like `North boundary length: 20 m` are accepted, which survey drawings do not use |
| M4 | Fields for village, GN division, DS division, district, province, address, roads, scale, north, neighbours; bearings where a plan states them |
| M5 | Confidence (always null) and positional evidence (only a page number and text line) |
| M6 | Customer review of lot, area or location. The review API accepts decisions on measurements only, so with none there is nothing to confirm, and `ManuallyReviewed` area cannot be reached |
| M7 | Prefill into land review. The backend already accepts `surveyId`, `reportedArea` and location source `SurveyDocument`, but **the client never sets them**; it only carries existing values forward |
| M8 | Survey-location against map-pin comparison: none in the client, API or Python. Google mode does not implement geocoding |
| M9 | Progress refresh: the survey list loads once after upload and does not poll |

## 5. Area by area

| Check | State |
| --- | --- |
| PDF text extraction | works (`pypdf`); the parsing on top fails |
| Scanned PDF and OCR | exists: local Tesseract 5.5 (eng, sin, tam) with Poppler, sandboxed. Rarely reached for mixed documents. Pages are capped at 3508 px on the long side, which would be coarse for large sheets (not tested) |
| Drawing and dimension recognition | missing |
| Sri Lankan terminology and units | missing |
| Lot, area, lengths, bearings, north, road, location | lot wrong, area failing, the rest missing |
| Structured response and persistence | works as built: one immutable JSON result per survey; schema too narrow |
| Location comparison | missing |
| Confidence and evidence | confidence missing; evidence minimal |
| Prefill of boundary review | missing in the client |

### Local OCR trials on this plan (free, local, manual crops)

- English-only OCR of the whole page read the table row (`1 [extent] 02 [withheld]`), the total, and the location text correctly.
- The configured `eng+sin+tam` mix garbled English headings on the same page.
- Full-page OCR read neither drawn dimension. After manually cropping and de-rotating each, one read correctly (`[dimension B]`, Tesseract confidence 89) and the other did not (`23,e/`, confidence 20).

### Drawing geometry (exploratory, not a result)

- The PDF holds vector linework. The two dimensions are consistent with each other and imply about **1:563** on this PDF page, not the stated 1:500. Measuring the page at 1:500 would understate this lot by roughly a fifth (about 556 m²).
- An outline whose corners I picked by hand from the vectors, scaled by the two dimensions, gives about 703 m² against the stated [extent] m². This suggests a draft outline for customer correction may be feasible. It is not an automated method, was tried on one plan, and is not parcel geometry.
- The two dimensions are overall spans, not the lengths of each boundary segment; one ends at the street line. They cannot define the polygon on their own.

## 6. Recommended architecture

All local and free. Everything read stays "customer must confirm".

1. **Positioned text first.** Read words with coordinates (`pypdf` already can), rebuild table rows and columns, then label/value blocks.
2. **Field parsers** with synonym lists for lot, extent, each unit system, administrative divisions, address, roads and scale. A value must have the right type (a lot number cannot be a unit name).
3. **Keep stated units verbatim.** Use the m² the plan states. Do not convert lachchams or kulies until conversion factors come from an authoritative source or a licensed surveyor.
4. **Confidence from agreement, not guesswork**: high when table row, total and wording agree; low for a single OCR reading; disagreements shown, never averaged.
5. **Evidence**: page, text, and a box on the page so the review screen can highlight it.
6. **Decide OCR per missing field**, English first, Sinhala and Tamil only for regions that need them.
7. **Drawing recognition** as a separate, optional step: find dimension lines, de-rotate their labels, OCR them, and offer them as unassigned candidates the customer attaches to edges.
8. **Review then prefill**: confirm fields, then "Use in Land & Location" saves `surveyId`, `reportedArea` and the locality. The boundary is still entered, traced where the provider allows it, or confirmed by the customer, with computed area compared against the stated area.
9. **Location check, in steps**, always worded "may differ", never "verified":
   - show the survey's stated address beside the map pin and ask the customer to confirm it is the same land (free, no new service);
   - later, optionally compare the pin with a geocoded village and road. This needs your approval (Google Geocoding is a separate billable API; provider terms limit storing results and mixing providers). Sampleturai Road is long, so distance tolerances must be wide.
   A district-only check would miss a mismatch inside Jaffna town. This plan has no coordinates, so no method here can verify the exact parcel.

## 7. Implementation plan (awaiting approval)

| Phase | Scope | Contracts / database | Result on this plan |
| --- | --- | --- | --- |
| 1 | Python parsing fixes: F1, F2, F3, F4 status; table-aware lot and area; English-first OCR | none | lot 1, area [extent] m² |
| 2 | Client: show diagnostics and source text; keep the pin across pages; "use this area" into the land save with the correct survey id (F5, F6, F7, part of M7) | none (uses existing land fields); the pin is saved on the server only once a boundary exists | area and survey link reach the land record |
| 3 | Add location, address, roads, scale, local units, confidence and evidence to the extraction result; show them; side-by-side location confirmation | additive fields in the Python contract, API evidence and client schema; no migration expected, as the result is stored as JSON | address shown against the pin |
| 4 | Review and correction of lot, area and location; save the pin before a boundary exists | .NET API change; a migration if the pin is stored separately | confirmed values are auditable |
| 5 | Drawing dimension recognition and north arrow; draft-outline study | additive | dimension candidates, with manual fallback |
| 6 | Automated location comparison | needs approval for a geocoding service | mismatch warning |

Affected files:

- Python: `app/survey/{metadata_extractor,measurement_extractor,pdf_text_extractor,page_text,extraction_pipeline,contracts,ocr}.py`, `app/internal/survey_extract.py`, survey tests.
- .NET (phases 3 to 6): `PlanningComputeClient.cs` (response validation; it allows only `PDF_TEXT` and `OCR` as methods), `V3RouteCompletionEndpointModule.cs`, `SurveyReviewServices.cs`, `ReportedLandArea.cs`, `PlanningServices.cs`, `LandLocation.cs`.
- Angular: `survey/survey-evidence-page.*`, `survey/survey-page.*`, `land/land-page.*`, `land/land-location-section.*`, `land/land-location.ts`, `customer-api.ts`.

Notes:

- A survey gets exactly one extraction result. The existing upload will not change after a fix; it must be uploaded again.
- Tests should use a synthetic plan that copies this layout. The real survey holds personal data and should not enter the repository.
- Google Maps, Mapbox, the approved UI and the AI Agent need no change in phases 1 and 2 beyond the survey and land screens listed.

## 8. Limits of this audit

- One real document was examined. Scanned and photographed plans were not tested.
- The screens were assessed from code; the flow was not re-driven in a browser.
- Existing automated survey tests were not run, since nothing was changed.
- Database access was read-only. Temporary copies of the survey made for analysis were deleted afterwards.
