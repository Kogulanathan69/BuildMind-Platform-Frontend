# Limitations, blockers, security and privacy

## Blockers needing a decision
1. **Live geocoding is not enabled.** Comparing a pin position with the survey's place *names* needs a geocoding provider (activation, billing, terms). None was called. The comparison engine takes a geocoder answer through a port and is tested with mocked answers; without one a pin alone yields "validation unavailable". Using Google geocoding to feed stored parcel data would also need the Google terms reviewed; Mapbox and Google content are never mixed. **Needs your approval before any such call.** The Google findings (API, billing, retention, licensing) are in FINAL-INTEGRATION-2026-12-06.md §4.
2. The migration **has been applied** to `bm-v3-int` (approved, backed up). Nothing is committed or deployed.
3. The new routes exist only in the working tree (not on a published branch).

## Known limitations (nothing hidden)
* Tamil and Sinhala OCR packs are installed and requested, and the place-name matching normalises Tamil/Sinhala spellings, but OCR quality on **rendered Tamil/Sinhala plans was not verified** with real samples.
* Image formats other than JPEG/PNG (TIFF, WebP) are accepted for upload but are not preprocessed by the OCR pipeline.
* **Raster scans (JPG/PNG/scanned PDF) get text and table extraction but no drawing analysis**: dimension lines, outline and north are vector-only.
* OCR can misread; every OCR-derived value is "Needs review" unless it agrees with a second reading. Highlights on deskewed pages can be offset slightly.
* On the real sample no outline could be derived (lines do not close). An unlabelled north-arrow-like symbol is reported as a symbol only; which end is north is never claimed. The dimension values [dimension B] and [dimension A] are candidates only and their unit is not stated.
* The stroke-value acceptance rule was refined after seeing the real sample (see README §3).
* The scale printed on the real sample (1:500) disagrees with its lettered values (≈1:562 if metres). The workspace says so and refuses to measure from the page.
* Reported area is not calculated from pixels, is not a boundary, and is not compared with a drawn outline here.
* The location check never identifies a parcel: "exact parcel not verified" is shown in every outcome. An address-only survey cannot prove location.
* Legal survey certification is not claimed; nothing here replaces a licensed surveyor.
* Production status remains **NO-GO**.

## Security and privacy verification
| Requirement | How it is met / checked |
|---|---|
| Authenticated, owner-only document access | Every new route calls `PlanningAccess`; HTTP run: other user and unauthenticated requests get 401/403/404 on file, extraction, page image, location check, review, pin |
| Cross-project isolation | A survey id under another project returns not found (HTTP check) |
| Safe downloads / previews | `no-store` on page images and location check; blob shown from an object URL that is revoked on change |
| File type and size limits | PDF/JPEG/PNG/TIFF/WebP ≤ 6 MB, signature re-checked server-side; non-PDF bytes labelled PDF refused (HTTP check) |
| Safe processing | Poppler/Tesseract run through the existing sandboxed runner with timeouts and resource limits; drawing analysis limits (20 s, 60k segments, 30 MB SVG); page image ≤ 2.5 MB; temporary files in a temp dir removed after use; malformed files fail closed with fixed messages |
| Untrusted text | Document text is only ever data: values are shown as text, never interpreted, and `value` fields are length/control-character checked on entry |
| Logging | New code logs no document content, names or extracted values |
| Secrets | No keys, tokens, passwords or credentials were printed, stored in docs or placed in URLs. The test database password lives in a 0600 file outside the repo |
| External services | No survey content is sent to any external OCR, AI or geocoding service; all processing is local |
| Concurrency / revisions | `expectedVersion` on pins and reviews; unique `(survey_id, version)`; stale → 409 (HTTP check) |
| Google/Mapbox separation | Untouched. No parcel is traced from imagery; the survey outline is document-relative and not placed on any map |
| Real documents | The real sample was read read-only from its stored blob; none of its content or images was copied into the repository |
