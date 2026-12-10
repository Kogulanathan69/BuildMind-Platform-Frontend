# API contract changes, schema and migration

All changes are **additive**. No existing route, response field, table or column was changed or removed. The frontend's zod schemas strip unknown keys, so older clients keep working; new extraction fields (`fields`, `not_detected`, `coverage`, `pages`, `drawing`) are optional.

## New HTTP routes (develop working tree; customer, bearer token, owner-only)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/v1/projects/{id}/location` | Saved pin or `{pin:null}` |
| PUT | `/api/v1/projects/{id}/location` | `{expectedVersion, latitude, longitude, localityName}`; stale → 409 `STALE_LOCATION`; invalid → 422 `LAND_LOCATION_INVALID`; needs no boundary |
| GET | `/api/v1/projects/{id}/surveys/{sid}/location-check` | Comparison + selected location + recorded acknowledgement; `no-store` |
| GET | `/api/v1/projects/{id}/surveys/{sid}/pages/{n}` | PNG of one PDF page rendered locally; 415 `PAGE_PREVIEW_UNSUPPORTED` for non-PDF, 503 `PAGE_PREVIEW_UNAVAILABLE`; `no-store`; `X-Page-Count` |
| GET / POST | `/api/v1/projects/{id}/surveys/{sid}/field-reviews` | Versioned decisions (CONFIRM / CORRECT / REJECT / SUPPLY); codes: `STALE_EXTRACTION`, `STALE_REVIEW_VERSION`, `DUPLICATE_DECISION`, `FIELD_NOT_FOUND`, `FIELD_NOT_SUPPLYABLE`, `VALUE_REQUIRED`, `VALUE_INVALID`, `CONFLICT_NOT_ACKNOWLEDGED`, `LOCATION_EXPLANATION_INVALID`, `LOCATION_MISMATCH_UNACKNOWLEDGED` |

Private Python routes (internal token + mTLS, unchanged auth): `POST /internal/v1/survey/location-check` (`captain-survey-location/1`), `POST /internal/v1/survey/page-image` (`captain-survey-page/1`). The existing extraction response gained additive keys. The .NET side stores the raw extraction JSON (≤512 KB) so no column was added for them.

The frontend contract registry marks the new routes with evidence "V3 working tree"; they are exercised over real HTTP on the disposable stack (39/39, see TEST-EVIDENCE.md) but are **not on a published backend branch**.

## Schema (EF migration `20261206021221_AddSurveyIntelligenceLocationAndFieldReviews`)

* `project_location_pins`: one row per project (version, latitude, longitude, locality name, source, verification status, timestamps). FK to project, `Restrict`.
* `survey_field_reviews`: append-only rows (survey id, extraction id, version, reviewer, fields JSON, acknowledgement, note, created). Unique `(survey_id, version)` — concurrent writers get a conflict. FK `Restrict`.

Applied to: the disposable stack `bm-v3-priv`, throw-away test databases (persistence tests) and, with the user's approval and after a verified backup, the local V3 database `bm-v3-int` (see FINAL-INTEGRATION-2026-12-06.md). EF reported no pending model changes.

### Applying to another existing database (needs approval)
1. Back up the database and the artifacts volume.
2. Build the `v3-survey` images; run `tools/portable/migrate.sh` with the target stack's `BM_STATE` (it generates the SQL, applies only pending migrations, then checks for model drift).
3. Start the new API image.

### Rollback
The migration is only two `CREATE TABLE`s. `Down` drops both. To roll back after applying: stop the API, run the previous image, and (optionally) `DROP TABLE survey_field_reviews, project_location_pins` — customer decisions recorded in them would be lost, so export first if they matter. Old images ignore the tables.

## New dependency
`numpy==2.5.5` (pinned, Python service): page rasterisation, deskew, contrast. No new .NET or frontend packages. Tesseract (eng/sin/tam) and Poppler were already in the Python image.
