# Final local integration and verification (2026-12-06)

Scope: apply the additive survey-intelligence migration to the local V3 stack, verify the real application (frontend 4310, API 5382), investigate north-arrow detection and Google Maps for location validation. Nothing was committed, pushed, merged or deployed. No new ZIP was made. No geocoding call was made.

## 1. Migration of the local V3 database (`bm-v3-int`)

| Item | Result |
|---|---|
| Approval | Given by the user in chat ("Yes, apply it"). Live geocoding was **not** approved. |
| Database backup (before) | `buildmind_dev-pre-survey-20261206-101150.sql`, 21,494,858 bytes, mysqldump `--single-transaction`, ends with "Dump completed" |
| Artifacts backup | `artifacts-pre-survey-20261206-101150.tar.gz`, 1,454,955 bytes |
| Source backup | `backend-pre-survey-20261206.tar.gz`, 5,343,073 bytes |
| Backup location | `/home/buildmind/.local/share/buildmind-backups/` (WSL, outside the repo) |
| Migration | `20261206021221_AddSurveyIntelligenceLocationAndFieldReviews` applied through `tools/portable/migrate.sh`; EF model-drift check clean |
| Schema change | two new tables only: `project_location_pins`, `survey_field_reviews` (FKs `Restrict`, unique `(survey_id, version)`). No existing table or column touched. |
| Containers before | api / python / rag on `v3-int` |
| Containers after | api, python-services, rag-service on `v3-survey`; mysql 8.4 and mailpit unchanged; migrator image `v3-survey` |
| Python service | rebuilt and recreated once more later the same day to add the north-symbol detector (API and database were not touched) |
| Row counts after | users 153, projects 140, surveys 19, extractions 19, land_revisions 221 (all as before); pins 0, field_reviews 0 (new tables, empty) |
| Health | API unauthenticated request returns 401 (alive and enforcing auth); python-services healthy |
| Customer data | The user's real projects, surveys and confirmed land were never written. All write checks used throw-away users/projects. |

Rollback: stop the API, run the previous images, optionally `DROP TABLE survey_field_reviews, project_location_pins` (export first if the decisions matter), or restore the SQL backup above.

## 2. Live application verification

Real survey document (owner project untouched), uploaded into a **disposable test project** on the live API (5382) and shown by the real frontend on 4310.

HTTP (script `live_verify.py`, 22/22): upload; extraction completes; lot `1`; area `[extent]` m²; `[withheld]` lachchams; `[withheld]` kulies; assessment [withheld], Sampleturai Road, Samplegama South West, Jaffna; road and lane references; dimension candidates `[dimension B]` and `[dimension A]` with **no unit**; per-field evidence; no boundary lengths, bearings or coordinates; outline `UNAVAILABLE` with no points; pin saved; location check `POSSIBLE_MATCH` with exact parcel `NOT_VERIFIED`; confirmations and a correction with the original value unchanged; land saved with the survey linked; reload returns area and pin; page image served.

Browser (Playwright against 4310 → 5382, `Chrome`, 27/27 checks):
* desktop 1440×900: workspace loads the real page image from the API, no demo banner, no horizontal overflow; lot, area, lachchams, kulies, assessment, road, village, district, both dimension candidates and "Exact parcel: not verified" are on screen; no outline drawn; no bearing text; "Show on page" draws a source mark.
* "Continue to land boundary" opens the land step with the survey prefill: **Reported on the survey [extent] m²** next to **Calculated from this boundary**.
* After signing out and in with a fresh browser context the land and the pin (withheld) were still there.
* mobile 390×844, 360×780 and tablet 768×1024: no horizontal overflow.

Evidence images were written to a scratch folder outside the repository **because they contain a real person's survey**. They are not in git. Demo-build screenshots with invented data remain in `screenshots/`.

Defect found and fixed during this run: the land step printed raw floating-point values (`694.2800000000001 m²`) and clipped the Area tile. Areas now show at most two decimals (`formatArea`, with a failing-first spec).

## 3. North-arrow investigation

The original survey **does** carry a north-arrow-like mark at the upper right: a tall needle with an ornamental scroll, drawn as 1,272 tiny strokes (about 13 × 99 pt). It has **no "N" and no triangular arrowhead**, so the earlier rule (an "N" beside an arrowhead) could not see it and wrongly implied that no north marking exists.

Change (general, no document-specific values): an isolated cluster of at least 60 strokes, 4–30× longer than wide, mirror-symmetric (≥ 0.6) and tapered at both ends is reported as status `SYMBOL` with its region and the line it lies along (`axis_deg`). It is **never** reported as a direction: without an "N" the drawing does not say which end is north, so `angle_deg` stays null and the customer is told to enter north themselves. A labelled arrow still takes priority. If more than one cluster qualifies, nothing is reported.

Disclosure: the thresholds were set after measuring this one document against the other clusters on its page (the symbol's symmetry was 0.69 because of the scroll; the other clusters were thin lines or had fewer than 60 strokes). They are covered by synthetic tests (needle found, one-sided stroke block ignored, labelled arrow preferred, plain drawings give nothing), but have not been validated on other plans.

Live result: `SYMBOL`, region x 0.846–0.874, y 0.120–0.242 of the page, `axis_deg` 0.1 (vertical on the page). The workspace says a symbol that looks like a north arrow is drawn but unlabelled and offers "Show symbol on page".

## 4. Live location validation — Google Maps investigation (documentation only)

No API was activated, no key was used, and no billable request was made. What the project currently has enabled cannot be read without the Cloud console; the repository only shows a browser Maps JavaScript key used for the map on the land step.

| Question | Finding |
|---|---|
| API for comparing a pin with the survey's place names | **Geocoding API** (address → coordinates and reverse; returns administrative components). Places API would be a separate, heavier product. |
| Billing | Billing must be enabled on the Cloud project; every request carries a key. All Geocoding methods bill under the "Geocoding" SKU (Essentials). Price per 1,000 and free allowance were not on the pages read; check the Google pricing page before approving. |
| Key | A separate, **server-side** key restricted to Geocoding (not the browser Maps key) would be needed. |
| Retention | Google's policies page allows `place_id` to be stored indefinitely; latitude/longitude from Geocoding may be cached only temporarily (30 consecutive days, then deleted). Pre-fetching, bulk download and building derived content are not allowed. |
| Attribution | "Google Maps" attribution when results are shown outside a Google map. |
| Licensing implications | The comparison would have to use results transiently or store only a place_id plus the outcome word, not coordinates. The Service Specific Terms page did not extract in this session, so the rule on mixing Google results with other map providers (Mapbox) is **unconfirmed** and must be read from the source before use. |
| Privacy | Only a place name string (for example village + district) would be sent, never the document. The pin position is already held by Google only when the customer uses Google's own map. |
| Accuracy limit | An address or place-name match never identifies a parcel. Every outcome keeps "Exact parcel: not verified". With no authorised geocoder, the product says the pin position was not compared. |

Decision needed before any live call: approve (a) enabling Geocoding on a project and key, (b) the billing exposure, and (c) the retention rule above. Until then the validation stays qualified, as built.

## 5. Tests

See TEST-EVIDENCE.md for the full table with this session's reruns.

## 6. Remaining blockers and limits
1. Live geocoding: awaiting the approvals above.
2. The new routes and the migration exist only in the local working tree and on the local stack; nothing is committed or deployed.
3. North: symbol only; direction always the customer's.
4. Raster scans and Tamil/Sinhala rendered samples are still unverified.
5. Production status remains NO-GO; no legal survey certification is claimed.
