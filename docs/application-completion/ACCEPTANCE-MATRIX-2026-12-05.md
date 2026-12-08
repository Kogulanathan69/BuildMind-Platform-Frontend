# Acceptance matrix, 2026-12-05

Updated after the closure phase. Production remains NO-GO. "Captured" means screenshots at 1920×1080, 1440×900, 1366×768, 768×1024 and 390×844 are in `evidence/`. Every screen was compared with its locked reference at 1440×900. **No screen is certified as pixel parity**; details are in `LOCKED-SCREEN-COMPARISONS.md`.

## Locked screens

| ID | Screen | Live data source | Captured | Function accepted | Open visual or functional gap |
| --- | --- | --- | --- | --- | --- |
| DR-01 | Reports & Drawings | isolated customer | yes | previews with sheet titles, per-format exports, Gallery link | full title-block sheets read smaller; only packaged formats enabled |
| DR-02 | Architect Review | disposable stack | yes | directory pick, consent, revision share, history | report-sharing requests listed under history |
| DR-03 | Regulation Evidence | isolated customer, synthetic values | yes | envelope table, status, review action | source traceability blocked: regulation ingestion on hold; no per-row pass status |
| DR-04 | Survey Plan | isolated customer | yes | upload, embedded PDF preview, extraction, review revisions | browser PDF toolbar inside preview |
| DR-05 | Plans & Report Credits | isolated customer | yes | catalogue and entitlement; no checkout | button labels and entitlement fields follow the API |
| DR-06 | Settings | isolated customer | yes | real tabs; profile save persisted; password change on disposable stack | field and avatar sizing |
| DR-07 | Manual Plan | isolated customer | yes | arrange and frame rooms | parcel-inclusive framing keeps rooms small |
| DR-08 | Project Summary | isolated customer | yes | confirmed geometry | deliverable cards follow lifecycle data |
| DR-09 | Architect Plan Reviews | disposable stack | yes | package preview, comments, close | individual file names listed |
| DR-10 | Admin Dashboard | disposable stack | yes | counts and service status | extra navigation items; RAG Degraded while corpus is on hold |
| DR-11 | Notifications | disposable stack | yes | filter, mark read persisted, email preference | checkbox beside the status pill |
| DR-12 | Project Gallery | isolated customer | yes | opens on the floor plan sheet; access isolation, expiry omission and refused download | real title-block sheets |
| DR-13 | Architect Dashboard | disposable stack | yes | profile and queues | longer queue from accumulated test reviews |
| DR-14 | Staff Projects | disposable stack | yes | filters, project action | exact-match status filter; shortened ids (metadata only) |
| DR-15 | Customer Dashboard | isolated customer | yes | counts and continuation | single-project fixture |
| DR-16 | My Projects | isolated customer | yes | search, segmented filters, parcel and plan tiles | plan tile shows the whole sheet |
| DR-17 | Create Project | isolated customer | yes | create persisted | only API-supported fields |
| DR-18 | Project Overview | isolated customer | yes | saved land and programme metrics | lifecycle panels below the shortcuts |
| DR-19 | Land & Location | isolated customer, live Mapbox | yes | street map, place search, pin, saved location, map-drawn boundary, manual coordinates | **satellite imagery BLOCKED on the Mapbox account (429)** |
| DR-20 | Land Boundary | isolated customer | yes | roles and confirmation | portrait parcel; fixture data |
| DR-21 | Home Requirements | isolated customer | yes | catalogue inputs in section tabs | larger catalogue grid; layout choices below the tabs |
| DR-22 | AI Layout Generation | isolated customer | yes | summary row above real alternatives | alternative cards taller; actions below the desktop fold |
| DR-23 | Layout Comparison | isolated customer | yes | comparison and selection | API metric names and precision |
| DR-24 | Design Studio | isolated customer | yes | canvas fits the desktop viewport; editing, history, confirmation | layer toggles above the canvas; no preselected room |

## Workflows

| Area | State | Evidence |
| --- | --- | --- |
| Customer residential journey, two storeys, editing, confirmation, PDF/DXF/SVG, 11-file ZIP | live verified before this checkpoint (Workstream A closed) | earlier register entries |
| Reports to Gallery, per-format exports | live verified | `reports-gallery-preview-resumed.log`, `reports-exports-live.log` |
| Expired artifact omitted from discovery and refused on download | live verified (expiry probe on disposable stack) | `gallery-expiry-live.log`, `artifact-expiry-download.log` |
| Password reset email link opens the app and changes the password | live verified on `bm-v3-int` | `reset-link-live.log` |
| Survey PDF preview painted in the page | live verified | `closure-survey.log`, DR-04 captures |
| Existing `bm-v3-int` Admin, Staff, Architect accounts | read-only verification passed; sign-in BLOCKED (credentials unknown) | `existing-privileged-accounts.log` |
| Contract tests and Jc01 isolated tests | 519 of 519 and 41 of 41 passed | `contract-and-jc01.log` |
| Admin, Staff, Architect routes | live verified on disposable stack | `privileged-routes.log` |
| Admin, Staff, Architect write workflows | live verified on disposable stack | `privileged-workflows.log` |
| Customer to Architect revision share | live verified | `privileged-customer-review.log`, `privileged-customer-screens.log` |
| Ownership, consent, session boundaries | live verified | `privileged-security.log`, `privileged-role-boundaries.log` |
| Password recovery and change | live verified on disposable stack | `privileged-recovery.log` |
| Customer registration, email code, project lifecycle, security, survey intake, land, planning journey | live verified, re-run after the screen corrections (rate-limited tests repeated with pauses) | `closure-*.log` |
| Live Mapbox street map, search, pin, save, map-drawn boundary | live verified; satellite imagery BLOCKED (429 from Mapbox) | `mapbox-live.log`, DR-19 captures |
| Real regulation ingestion, Google Maps, STEP 8B/G06 | ON HOLD | by instruction |
| 3D | frozen | by instruction |

The privileged workflow results come from a disposable stack with newly provisioned test identities and were re-run after the screen corrections (`closure-p*.log`). The accounts that already existed in `bm-v3-int` were only inspected read-only.
