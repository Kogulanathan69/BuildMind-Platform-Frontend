# Locked screen comparisons

Updated after the 2026-12-05 closure corrections. All 24 screens were compared side by side with the locked references at 1440 × 900. Customer screens come from the isolated V3 stack; DR-09, DR-10, DR-13, DR-14 and the populated DR-02 and DR-11 come from the disposable privileged stack. Captures from before the corrections are kept in `evidence/before-closure/`.

**No screen is certified as pixel parity.** "Aligned" below means the layout structure, hierarchy and controls match; type metrics, spacing, content volume and fixture data still differ everywhere.

## Corrections made across the screens

Shared shell (header with boxed wordmark and portal pill, account pill, text sidebar with active project, project tools and workspace groups), plain page headers, Poppins headings, locked palette, Admin and Staff and Architect shells on the same frame.

## Per screen (reference capture, then remaining differences)

| ID | Screen (capture) | Aligned | Remaining differences |
| --- | --- | --- | --- |
| DR-01 | Reports & Drawings (`DR-01-generated-drawing-previews`) | tabs, four sheet previews with sheet titles, export panel, per-format buttons | real sheets are full title-block drawings, so they read smaller; only formats present in the package are enabled; "Preview generated sheets" and "Open plan studio" actions are extra |
| DR-02 | Architect Review (`DR-02-populated-history`) | directory, consent boundary, revision request form, history | report-sharing requests listed under history; revision label includes a short plan id |
| DR-03 | Regulation Evidence (`DR-03-regulation-evidence`) | status banner, envelope table, source traceability card, architect review action | rows show applied values and source, with no per-row pass status or measured result, because the API provides none; real sources are on hold |
| DR-04 | Survey Plan (`DR-04-uploaded-survey`) | upload column, survey list, embedded PDF preview now painted | browser PDF toolbar and thumbnail rail appear inside the preview; extraction was still queued at capture time; the preview is taller than the reference panel |
| DR-05 | Plans & Report Credits (`DR-05-plans-and-credits`) | entitlement strip, three tiers, test-mode notice | button labels name the plan; entitlement fields follow the API |
| DR-06 | Settings (`DR-06-settings`, `DR-06-saved-profile`) | four real tabs, paired profile and summary columns | avatar block and field sizes are larger; the summary lists only facts the API provides |
| DR-07 | Manual Plan (`DR-07-manual-plan`) | toolbar, canvas, room list and properties | the canvas frames the whole 600 m² parcel, so rooms read much smaller than the reference close-up; room list uses width inputs |
| DR-08 | Project Summary (`DR-08-confirmed-plan`) | confirmed plan preview, project facts, four deliverable cards, footer actions | deliverable cards follow lifecycle data (land, requirements, plans, reports) instead of the reference's file categories; drawing framed smaller |
| DR-09 | Architect Plan Reviews (`DR-09-architect-plan-reviews`) | review list, drawing package with preview, comments | files are listed individually with generated names; list entries show status and time |
| DR-10 | Admin Dashboard (`DR-10-admin-dashboard`) | six counts, service activity beside staff modules | activity includes job breakdowns with raw status counts; RAG shows Degraded while the corpus is on hold; navigation has more items |
| DR-11 | Notifications (`DR-11-populated-notifications`) | filter, mark all, email preference with status pill, compact rows | rows add a date line and link; the preference keeps its checkbox beside the pill |
| DR-12 | Project Gallery (`DR-12-gallery-drawings`) | filter tabs, primary sheet (opens on the floor plan) with thumbnails | eight real sheets with title blocks instead of four illustrations; illustrative references are a labelled filter |
| DR-13 | Architect Dashboard (`DR-13-architect-dashboard`) | four summary cards and assigned queue | queue is longer because the disposable stack accumulated reviews |
| DR-14 | Staff Projects (`DR-14-staff-projects`) | one-row filters, table, action, footer | status filter is exact-match text with an Apply button; ids are shortened because staff see metadata only |
| DR-15 | Customer Dashboard (`DR-15-dashboard`) | counts, continuation list with preview tiles, stage and next step | fixture has one project |
| DR-16 | My Projects (`DR-16-confirmed-project`) | segmented filters, search, preview cards, create card | confirmed-plan tile shows the whole sheet, so the plan is small; cards add a project menu |
| DR-17 | Create Project (`DR-17-create-project`) | form beside workflow panel | only API-supported fields (no project type choice beyond new home, no notes); workflow panel has no sample drawing |
| DR-18 | Project Overview (`DR-18-populated-metrics`) | header, six-stage strip, next step, live metrics, four shortcuts | next-step tile shows the parcel; lifecycle and manage panels follow below |
| DR-19 | Land & Location (`DR-19-land-location`) | task tabs in the header, live map beside search, coordinates, area name, acknowledgement and save | captured in the Map view because **satellite imagery is refused by the Mapbox account**; an explanatory intro and saved-location line sit above the map; the view toggle reads Map instead of Streets |
| DR-20 | Land Boundary (`DR-20-boundary-review`) | tabs in the header, canvas with roles beside land summary, confirmation actions at the fold | real parcel is portrait |
| DR-21 | Home Requirements (`DR-21-home-requirements`) | header, section tabs, space counters, summary with both actions | catalogue has more space types, so the grid is taller; layout-method choices follow below the tabs; three tabs instead of four |
| DR-22 | AI Layout Generation (`DR-22-ai-layout-generation`) | summary row (envelope, programme, readiness) above three alternatives with metrics and actions | alternative cards are taller than the reference; size filters and a compare button head the list; actions sit in the readiness card |
| DR-23 | Layout Comparison (`DR-23-layout-comparison`) | dedicated comparison view with plan previews, metrics and Studio actions | metric names and precision follow the API; adds rooms and parking rows |
| DR-24 | Design Studio (`DR-24-design-studio`) | canvas fits the desktop viewport beside inspector, collapsed panels and confirmation | layer toggles sit above the canvas rather than in the header; no room is preselected |

## Not covered by a screen comparison

DR-19 satellite imagery stays unaccepted until the Mapbox account serves satellite tiles. DR-03 source traceability cannot show real sources while regulation ingestion is on hold. Production remains NO-GO.
