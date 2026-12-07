# Files created / modified for this directive

## Frontend (`src/app/features/customer/`)
- Created: `boundary/` (boundary-geometry, boundary-draft, boundary-suggestions, boundary-view, survey-boundary-editor `.ts/.html/.css`, and specs); `land/survey-source.ts` + spec.
- Modified: `customer.routes.ts` (route `projects/:id/survey/:surveyId/boundary`), `customer-api.ts`, `customer.contracts.ts`, `land/land-page.ts/.html/.spec.ts`, `survey/survey-evidence-page.ts/.html/.css/.spec.ts`, `survey/survey-location-panel.ts`, `survey/survey-workspace.spec.ts`.

## Backend / Python (`bm-v3-int/backend`, not in this repository)
- Created: `python-services/app/survey/geocoder.py`, `location_check.py`, tests `test_survey_geocoder.py`, `test_survey_robustness.py`, `SurveyBoundaryDraftServices.cs`, migration `20261206053633_AddSurveyBoundaryDrafts`.
- Modified: `PlanningComputeClient.cs` (allow-list), `PlanningServices.cs`, snapshot.

## Evidence
- `docs/survey-boundary-completion/evidence/*.png` and `synthetic-journey.json` (synthetic only; no private survey in the repo).

## Added in the integration step
- `e2e/survey-boundary-live.spec.ts` (new; needs BOUNDARY_E2E_FIXTURE, never committed credentials), `e2e/survey-intelligence.spec.ts` (opens the Evidence tab).
- Backend repo: `tests/BuildMind.Persistence.IntegrationTests/BuildMindMigrationTests.cs` (pinned lists extended for the two new migrations).
- `docs/survey-boundary-completion/evidence-integration/` (synthetic screenshots from the 5382 run).
