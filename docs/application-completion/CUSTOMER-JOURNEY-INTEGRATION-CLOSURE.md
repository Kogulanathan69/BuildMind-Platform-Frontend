# BuildMind — Customer Journey Integration Closure

Date: 2026-11-29 (Asia/Colombo)

Baseline: `855326269d82d2a5d5bf34fb1e512c954074a895` on `feature/buildmind-full-frontend`

Scope: authorized frontend implementation, read-only backend contract inspection, and disposable portable-runtime verification. No backend source, migration, security, corpus, remote branch, or pull request was changed.

## Closure verdict

**PARTIAL — not production-ready for the complete first-time customer journey.** The frontend now exposes the registered first-land-revision contract and matches the authoritative password length policy. A first-time customer still cannot safely create requirements because the backend exposes no owner-authorized catalogue discovery/bootstrap contract. Generation, editor, report, and professional-review live closure consequently remain downstream-blocked. The frontend does not simulate those outcomes.

## Repository and review reconciliation

- Local feature HEAD at recovery: `855326269d82d2a5d5bf34fb1e512c954074a895`; working tree was clean.
- `origin/feature/buildmind-full-frontend` matched that commit.
- `origin/main` was `2eb7002` and already contained the PR #6 merge. No newer feature-branch QA commit was missing or overwritten.
- This mission creates a new local checkpoint only. No push or merge is authorized.

## Implemented frontend changes

### Land initialization — FIXED / VERIFIED LIVE at API boundary

- Added the declared `customer.land.replace` contract for registered `PUT /api/v1/projects/{projectId}/land`.
- Added a first-time `Create / enter boundary` path and an edit path for existing revisions.
- Added editable metric X/Y coordinate rows, add/remove point controls, finite/distinct-point validation, server geometry validation, revision-aware persistence, survey navigation, and explicit provenance guidance.
- No point, polygon, survey link, road frontage, CRS, or regulatory constraint is inferred. The server closes the ring and remains authoritative.
- Disposable live evidence: registration `201`; validation `200`, `valid=true`, `areaM2=600`, `edgeCount=4`; save `201`, revision `1`, survey ID `null`; reloaded revision identity matched.
- A Playwright API regression covers the same create/validate/reload journey for repeatable live runs.

### Password policy — FIXED / REGRESSION VERIFIED

- Backend evidence: registration and reset validators require 15–128 characters; `AccountSecurityService.ChangePasswordAsync` applies the same bounds. No letter, digit, or symbol rule is enforced by those authoritative validators.
- Updated registration, reset, and password-change validators and helper text to 15–128 characters.
- Updated strength feedback thresholds without presenting strength as a server security rule.
- Client maximum-length rejection and affected screen tests were added/updated. Server field errors remain mapped by the existing form-error path.

## Requirements initialization — BLOCKED

The Development Captain composition registers the requirements module and protected repository. Its core save service can atomically create a first revision when `expectedRevisionId` is null. However, the runtime exposes no authenticated endpoint that returns the project-applicable catalogue. The portable operator file currently identifies `synthetic-fixture-v1`, one floor, four room types, two relationship kinds, and `AI_GENERATED`; that deployment file is not a customer contract and is not hard-coded into the frontend.

Required backend package (Requirements/API owners):

1. Add `GET /api/v1/projects/{projectId}/requirements/catalogue`, owner-authorized with the same final fresh authorization check as requirements reads.
2. Return `{ version, schemaVersion, floorCountBounds, rooms[{roomType,bounds,required}], additionalSpaces, relationships[{kind,directed,allowsSelfReference}], designMethods, designMethodRequired }`.
3. Add OpenAPI DTOs, no-store response, 401/404/503 mappings, catalogue-version concurrency behavior, and owner/isolation tests.
4. Verify initial `PUT /requirements` with `expectedRevisionId:null` in Development, including simultaneous-create conflict, mutation receipt/idempotency behavior, and persistence reload.
5. Only after that contract is available should the frontend enable Create Requirements, catalogue selections, relationships, draft/save-and-continue, and readiness.

## Downstream customer journey

- Generation-to-editor: **BLOCKED LIVE** by the missing first requirements revision. Existing UI uses exact current land/requirements revisions, idempotency, actual returned candidate count, persisted selected plan identity, server edit candidates, apply/reject, history, revert, and confirmation; none was falsely marked live in this run.
- Preliminary PDF report: **BLOCKED LIVE** by the same prerequisite chain. Existing report calls require server-issued confirmation and authenticated download. No report was fabricated.
- Architect collaboration: **PARTIAL/BLOCKED**. Directory and existing request tracking are implemented. Request submission stays disabled because no authoritative current consent-policy-version discovery endpoint exists.
- Regulation/RAG: **EXPECTED LIMITATION**. Readiness remains degraded without an approved corpus. STEP 8B remains on hold; no rule, citation, ingestion, or compliance result was created.

## OCR worker findings

- The prior live regression proves a supported PDF-text fixture can reach `Completed`, method `PDF_TEXT`, and return a 12 m measurement with page 1 source, lot 42, and 450 m² area.
- That evidence does not resolve the independently reported Lot 01 / 20×30 m / 600 m² / 23.72 perches / 6 m road fixture. The exact failing fixture was not present in this checkout, so its OCR output and parser mismatch could not be reproduced here.
- Owner: Python survey extraction. Required evidence is the exact fixture, extracted raw text/OCR diagnostics, parser normalization trace, and a regression that treats completed-with-no-fields as a truthful no-fields outcome. It must not create land geometry.

## Session security findings

- Access and refresh tokens remain memory-only. Ctrl+F5 restoration is therefore an expected limitation, not solved with localStorage.
- Secure reload restoration requires a backend-issued Secure, HttpOnly, SameSite refresh/session cookie plus a CSRF-aware restoration/rotation contract. Backend Auth/Security owns that change.
- Existing single-flight refresh, retry-loop protection, logout cleanup, server-side session inventory/revocation, and security-event UI remain intact. This run did not repeat the complete revocation matrix.

## Verification evidence

- Focused unit/component/contract tests: 39/39 passed.
- Full unit/component suite: 258/258 passed across 37 files.
- TypeScript: passed.
- ESLint: passed.
- Design-token enforcement: passed, 0 raw colours outside the token file across 208 files.
- Contrast: 56/56 WCAG 2.2 AA pairings passed.
- Production build: passed; initial bundle 444.66 kB raw / 111.42 kB estimated transfer.
- Mock build: passed; initial bundle 445.65 kB raw / 111.90 kB estimated transfer.
- Portable runtime: current migration `20261127153155_AddLandMetadataAndConstraints`; no schema changes; MySQL/API/Python/RAG/Mailpit healthy; 148 routes registered.
- Live land API journey: passed with disposable account/project as recorded above.
- Browser screenshot closure and the entire accessible customer journey: **not completed**, because the requirements contract blocks the first-time path and the preview server did not become ready during the bounded Playwright attempt. No screenshot or FULL PASS is claimed.

## Independent-PC reproduction

1. Checkout this local checkpoint and install exactly the lockfile dependencies with the repository's documented Node/npm versions.
2. Start the portable backend using `tools/portable/start.sh`, or reuse built images with `compose.sh up -d --no-build`; verify `/health`, `/health/ready`, Swagger on 5182, and Mailpit on 8027.
3. In `frontend`, run `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd test -- --watch=false`, `npm.cmd run check:tokens`, `npm.cmd run check:contrast`, `npm.cmd run build`, and `npm.cmd run build:mock`.
4. For live Playwright, build/serve the production bundle through the documented same-origin proxy and set `BUILDMIND_LIVE_API=http://127.0.0.1:5182` and `BUILDMIND_MAILPIT=http://127.0.0.1:8027` before running `e2e/integration-repair-live.spec.ts` serially.
5. Use disposable accounts/projects only. Keep the regulation corpus unconfigured and do not infer geometry from OCR fields.

## Exact remaining blockers and owners

| Blocker | Status | Owner |
| --- | --- | --- |
| Project-applicable requirements catalogue/bootstrap contract | BLOCKED | Backend Requirements + API |
| Latest independent OCR fixture absent / no raw diagnostic evidence | BLOCKED | QA fixture owner + Python Survey |
| Secure reload session restoration contract | EXPECTED LIMITATION | Backend Auth/Security |
| Consent policy-version discovery | BLOCKED | Backend Architect Collaboration/API |
| Approved regulation corpus and governance | ON HOLD | Product/legal/data governance; then RAG |
| Full generation → editor → report → review live chain | BLOCKED downstream | Above owners, then Frontend QA |
