# INT-001–INT-015 integration repair report

Date: 2026-11-29 (Asia/Colombo)  
Branch: `feature/buildmind-full-frontend`  
Published baseline: `08ddf39f6b56f8615854ebf299538da3753c80ef`  
Scope: frontend-only repairs and disposable local verification. Backend source, migrations, security settings and persisted authorization rules were not changed.

## Environment and authoritative contracts

- Portable images were reused without rebuilding: `buildmind-api:portable` (`f671cc616cae`), `buildmind-migrator:portable` (`3966ded54f49`), `buildmind-python:portable` (`78d2e8c66c72`) and `buildmind-rag:portable` (`036b786b884d`).
- Migrations reported `NO_SCHEMA_CHANGES_DETECTED`; current migration is `20261127153155_AddLandMetadataAndConstraints`.
- MySQL, API, Python service, RAG service and Mailpit reached healthy container state. Swagger registered 148 development routes.
- `SurveyStatusResponse` in `src/BuildMind.Application/Features/Survey/Contracts/SurveyContracts.cs` declares nullable `DateTimeOffset? CompletedAtUtc` and nullable `string? FailureCode`.
- `python-services/app/survey/contracts.py` declares nullable measurement values, page numbers, reference text, lot references, reported areas and completion timestamps.
- Land and requirements GET endpoints explicitly document and return HTTP 204 when no current revision exists.
- No backend endpoint discovers the current architect consent policy version. The frontend does not invent one.
- The portable RAG profile has no approved corpus configured; RAG health is degraded/unavailable by design.

## Issue register

### INT-001 — Browser customer registration failure — NOT REPRODUCED

- Reproduction: opened `/auth/register`, supplied a unique disposable email, strong password, matching confirmation and accepted terms.
- HTTP evidence: `POST /api/v1/auth/register` returned 201; subsequent browser sign-in reached `/app/dashboard`.
- Backend DTO: `RegisterRequest { email, password }`; frontend already sends exactly those fields.
- Root classification: environment/test concurrency. Parallel live tests can exhaust the backend's fixed-window `auth-strict` limit (10 requests per peer per minute); serial execution passed.
- Changed files: no registration implementation change. Live regression added in `e2e/integration-repair-live.spec.ts`.
- Final status: **NOT REPRODUCED**.

### INT-002 — Email verification integration gap — FIXED

- Reproduction: the public link-token screen called a flow the backend does not expose. Authoritative endpoints are authenticated `POST /api/v1/users/me/email-verification` (202) and `/confirm` with `{ code }` (204).
- Fix: added the authenticated request/confirm API contracts and a Profile & Security code form. Mailpit delivered the 64-character single-use code; confirmation changed live status to `Email status: Verified`.
- Changed files: `customer.contracts.ts`, `customer-api.ts`, `customer-api.spec.ts`, `profile/profile-page.ts`, `e2e/integration-repair-live.spec.ts`.
- Final status: **FIXED**. The separate pre-login link-token URL remains unsupported and is not presented as a working backend contract.

### INT-003 — Survey extraction unexpected response — FIXED

- Root cause: frontend evidence schema was narrower than the Python contract: it required non-null `value`, `page_number`, `reference_text`, `lot_reference` and `reported_area`.
- Fix: aligned every field with the authoritative Python Pydantic schema and added contract-level regression fixtures.
- Live evidence: `GET .../extraction` returned 200 with `method: PDF_TEXT`, outcome evidence and nullable `failureCode` accepted by the client schema.
- Changed files: `customer-api.ts`, `customer-api.spec.ts`, `survey/survey-evidence-page.ts`, `survey/survey-evidence-page.spec.ts`.
- Final status: **FIXED**.

### INT-004 — Survey status nullable field mismatch — FIXED

- Root cause: frontend required `failureCode: string`; backend declares `string?` and returns JSON `null` on queued/completed processing.
- Fix: `failureCode` is now `nullable(string)` and `completedAtUtc` is `nullable(string)`.
- Live evidence: completed status returned 200 with `failureCode: null` and a populated `completedAtUtc`. Tests cover queued, completed and failed responses.
- Changed files: `customer-api.ts`, `customer-api.spec.ts`.
- Final status: **FIXED**.

### INT-005 — Sample survey measurements not extracted — NOT REPRODUCED

- Worker evidence: API logs recorded one invalid synthetic PDF as `FAILED` and the tiny synthetic PNG/JPEG inputs as `NEEDS_REVIEW`; Python logs show all three `/internal/v1/survey/extract` calls returned 200. This is correct processing of invalid/minimal test data, not a frontend extraction.
- Controlled reproduction: uploaded a valid generated text PDF containing `North boundary length: 12 m Lot No: 42 Land area: 450 m2`.
- Actual result: upload 202; worker completed; status 200 `Completed`; extraction 200 `PDF_TEXT`; measurement `12`, page `1`, lot `42`, reported area `450`.
- Changed files: live worker regression in `e2e/integration-repair-live.spec.ts`; no Python or backend change.
- Final status: **NOT REPRODUCED** for valid input. Invalid/minimal files correctly fail or require manual review.

### INT-006 — Survey evidence null handling — FIXED

- Root cause: UI dereferenced optional lot/area evidence and rendered nullable measurements/source references as if present.
- Fix: renders `Not extracted`, `Page unavailable` and `No source text returned`; a null measurement defaults to `REJECT` rather than silently confirming a nonexistent value.
- Tests: nullable evidence schema and component-rendering regressions pass.
- Changed files: `customer-api.ts`, `customer-api.spec.ts`, `survey/survey-evidence-page.ts`, `survey/survey-evidence-page.spec.ts`.
- Final status: **FIXED**.

### INT-007 — Land interpretation loading failure — FIXED

- Live root cause: a fresh project returns HTTP 204, while the frontend required a land object and produced a contract error.
- Fix: land response schema accepts `null`; the page renders a truthful “No land interpretation yet” prerequisite state and does not request edges.
- Changed files: `customer-api.ts`, `customer-api.spec.ts`, `land/land-page.ts`, `planning-prerequisite-states.spec.ts`.
- Final status: **FIXED**.

### INT-008 — Requirements loading failure — FIXED

- Live root cause: a fresh project returns HTTP 204, while the frontend required a requirements object.
- Fix: requirements response schema accepts `null`; the page states that no server-owned revision/catalogue exists and does not fabricate one.
- Changed files: `customer-api.ts`, `customer-api.spec.ts`, `requirements/requirements-page.ts`, `planning-prerequisite-states.spec.ts`.
- Final status: **FIXED**.

### INT-009 — Layout generation loading failure — FIXED

- Root cause: `forkJoin` treated either absent prerequisite as a generic page failure.
- Fix: land and requirements are independently nullable; the page identifies which prerequisites are missing and never submits generation with fabricated revisions.
- Tests: explicit incomplete-prerequisite regression passes; live fresh-project responses were both 204.
- Changed files: `generation/generation-page.ts`, `planning-prerequisite-states.spec.ts` plus nullable API schemas.
- Final status: **FIXED** for loading/state handling. Generation itself remains unavailable until real prerequisites exist.

### INT-010 — Architect policy-version discovery gap — BLOCKED

- Evidence: Swagger exposes architect request create/list/detail/withdraw contracts, and create requires `acknowledgedPolicyVersion`; no endpoint exposes the current acceptable policy version.
- Frontend behavior: does not invent or hard-code a policy version and explains that a new request requires an authoritative current version.
- Dependency: backend contract/product policy discovery endpoint or an explicitly authorized version source.
- Final status: **BLOCKED** by unsupported backend contract.

### INT-011 — Regulation corpus unavailable — EXPECTED LIMITATION

- Evidence: portable startup explicitly reports no approved corpus; RAG readiness is degraded/unavailable. No RAG STEP 8B activation was performed.
- Frontend behavior: presents an evidence-boundary explanation and fabricates no citations, legal status or compliance result.
- Final status: **EXPECTED LIMITATION**.

### INT-012 — Session restoration failure — EXPECTED LIMITATION

- Reproduction: successful sign-in reaches the dashboard; a full browser reload redirects to `/auth/sign-in?returnUrl=%2Fapp%2Fdashboard`.
- Root cause: access and refresh tokens deliberately live only in memory (`AuthTokenStore`); backend does not provide an HttpOnly-cookie restoration contract.
- Security decision: no token was moved to `localStorage` or `sessionStorage`, which would weaken the established session-safety boundary.
- Dependency: backend-managed Secure/HttpOnly/SameSite session or refresh cookie contract.
- Final status: **EXPECTED LIMITATION**.

### INT-013 — Security activity investigation — NOT REPRODUCED

- HTTP evidence: authenticated `GET /api/v1/users/me/security-events` returned 200 with an `items` array.
- Browser evidence: Profile & Security rendered the Recent security activity section without a schema failure.
- Schema: `detailsJson` remains safely nullable/optional in the client; backend currently returns a string.
- Changed files: regression coverage in the live suite; no functional repair required.
- Final status: **NOT REPRODUCED**.

### INT-014 — Notifications page 404 — FIXED

- Root cause: navigation linked to `/app/notifications` but `CUSTOMER_ROUTES` declared no route.
- Fix: added the route, server-backed list, mark-one-read, mark-all-read and email-preference operations, accessible empty/list states, and component/API tests.
- Live evidence: authenticated notifications API returned 200 and browser navigation rendered the Notifications heading rather than a 404.
- Changed files: `customer.routes.ts`, `customer.contracts.ts`, `customer-api.ts`, `notifications/notifications-page.ts`, `notifications/notifications-page.spec.ts`.
- Final status: **FIXED**.

### INT-015 — Password change failure — NOT REPRODUCED

- Request contract: frontend sends `{ currentPassword, newPassword, confirmPassword }`, matching the backend DTO.
- Live browser evidence: password change returned success; a direct old-password login returned 401 and the new-password login returned 200.
- Tests: exact request-body regression added.
- Changed files: `customer-api.spec.ts`, `e2e/integration-repair-live.spec.ts`; no production request change required.
- Final status: **NOT REPRODUCED**.

## Verification results

- TypeScript application and spec type checks: PASS.
- ESLint: PASS.
- Design-token check: PASS, 0 raw colours outside token source (208 files scanned).
- WCAG contrast check: PASS, 56/56 configured pairings.
- Unit/component/contract tests: PASS, 257/257 across 37 files.
- Coverage: statements 67.52%, branches 75.99%, functions 44.63%, lines 71.06%.
- Production build: PASS; initial bundle 444.61 kB raw / 111.38 kB estimated transfer.
- Mock build: PASS; initial bundle 445.61 kB raw / 111.82 kB estimated transfer.
- Existing live customer suite: both scenarios passed when run serially; parallel execution demonstrated the expected 10/minute auth-strict throttle.
- New live worker test: PASS.
- New browser registration/verification/notifications/password test: PASS.

## Remaining backend dependencies

1. An authoritative architect consent-policy version discovery contract (INT-010).
2. An approved, versioned regulation corpus and authorized activation process (INT-011).
3. A backend-managed HttpOnly session-restoration contract if reload persistence is required (INT-012).

No backend files, migrations, security settings, credentials, permissions, ownership checks or consent rules were modified. No branch was pushed or merged.
