# BuildMind V3 — final completion checkpoint (2026-12-07)

Nothing in this report has been pushed. Push, merge and production deployment remain unauthorized; STEP 8B remains on hold.

## 1. Result table

| Item | Result |
| --- | --- |
| Database integration (disposable MySQL 8.4.13) | **PASS** — Persistence.IntegrationTests 485/485 passed, 0 failed, 0 skipped |
| Migration validation | **PASS** — 29 migrations; update from empty → 29; rollback to 25 and re-apply; rollback to empty (0) and re-apply; `has-pending-model-changes` clean before and after |
| Backend local commits | **DONE** — 18 groups, hashes in section 3 |
| Frontend build | **PASS** — `npm run typecheck`, `npm run build` (production) |
| Backend build | **PASS** — `dotnet build BuildMind.sln -c Release` 0 errors, plus Persistence.IntegrationTests project; Docker image build from the committed tree |
| Full system integration | **PASS** (isolated stack, see section 5) |
| Customer E2E journey | **PASS for the live suites run** (section 5); Mapbox live and boundary-fixture suites not run (deferred) |
| Remaining critical defects | none known |
| GitHub push readiness | **READY, awaiting your explicit approval** |

## 2. Migration test corrections (test-only, scratch-validated, then applied)

All production code and migrations are unchanged. Assertions were made stricter, not weaker: count 28→29, positional tail indexes (`[^7]`, `[..^6]`, `[^6..]`, `[^10]`, `[^9]`) replaced by `Array.IndexOf(...)` on explicit migration identifiers with explicit expected positions.

| File | Failure | Root cause | Correction |
| --- | --- | --- | --- |
| `BuildMindMigrationTests.cs` M06 | expected-table list included v3 tables at migration 18 | exclusion used `CaptainMigrations[^3..]`, stale after four migrations were appended | exclude tables of every migration after `latest`, by identity; count 29 |
| `BuildMindMigrationTests.cs` M07 | `Unknown column 'l.measurement_basis'` | test read through the current EF model while the schema was at an intermediate migration | historical-schema checks by raw SQL at the intermediate migration (column absent, legacy row preserved), then migrate to head, assert column present, then read through the store; rollback/reapply assertions unchanged |
| `RequirementMutationMigrationLiveTests.cs` | expected 26, actual 29 | history positions and heads pinned to a 26-migration tail | heads updated to the real last two migrations; positions derived from `latest` |
| `ProviderCompatibilityTests.T21` | "No CLI-generated migration found" | not a defect: CI prerequisite (`dotnet ef migrations add CiGeneratedSpike`, generated in scratch, never committed) | ran the documented CI step; passes |

Affected classes: 37/37 passed. Full suite re-run once: 485/485.

## 3. Backend commits (branch `feature/regulation-driven-architectural-v3`, base `009a5b2`)

Existing: `5d9c137`, `935bd72`. New, in the approved order (hunk-exact blobs, file modes preserved, staged set verified equal to the group before each commit; none pushed):

| Group | Hash | Files | Diff hunks |
| --- | --- | --- | --- |
| N0 | `077b293` | 1 | 1 |
| N8 | `b6b4fa8` | 17 | 72 |
| N1 | `02e7bba` | 3 | 5 |
| N2 | `e096763` | 3 | 6 |
| N3 | `62328ea` | 2 | 4 |
| N4 | `7c452de` | 4 | 9 |
| N5 | `578b222` | 4 | 5 |
| N6 | `2b0e9cf` | 2 | 3 |
| N7 | `26aeaa1` | 1 | 3 |
| N9 | `166b7bd` | 2 | 2 |
| N10 | `716da1c` | 4 | 9 |
| N11 | `3893e04` | 4 | 16 |
| N12 | `fe42a83` | 12 | 17 |
| N13 | `c2a6b5b` | 1 | 5 |
| N14 | `33a522f` | 12 | 35 |
| P1 | `f38da7e` | 1 | 1 |
| P2 | `a900bcc` | 1 | 1 |
| P3 | `300dbda` | 28 | 64 |

102 files changed against `009a5b2` (24,399 insertions, 340 deletions). Backend HEAD is `300dbda`. The only uncommitted backend change is `TestResults/python/m2-m6-real-pyproj-provisional.json` (excluded by your decision, preserved).

Note on the commit run: the sequencer stopped once after N3 because hunk numbers must be computed against the original base, not the moving HEAD. N0–N3 were already correct; the sequencer was fixed and resumed at N4. No commit was amended or rewritten.

Note on file modes: five files that were new in the working tree carried an accidental executable bit on the Windows mount (`geocoder.py`, three survey tests, `EnvelopeEdgeRolesTests.cs`). They were committed as 100644 to match the repository convention, and the working-tree bit was cleared (permission only, no content change).

## 4. Intermittent Infrastructure failures — documented, not a product defect

Infrastructure.Tests = 1,856 tests. Four idle runs (see `backend-validation-evidence/infra-run*-console.log`):

| Run | Result | Failed tests |
| --- | --- | --- |
| 1 | 1854/1856 | `RateLimitingTests.Kestrel_returns_429_problem_details_and_ignores_spoofed_forwarded_headers`, `HostFilteringTests.Development_allows_an_explicit_wildcard_override` |
| 2 | 1856/1856 | — |
| 3 | 1856/1856 | — |
| 4 | 1854/1856 | `ReadinessCheckBehaviourTests.Healthy_database_with_degraded_optional_services_is_ready_with_200`, `RegulationRetrievalRegistrationTests.Enabled_endpoint_requires_authentication_and_returns_cited_evidence` |

Earlier single-run observations (same pattern, different tests): `SecurityInfrastructureTests.Safe_headers_…`, `ProjectAuthorizationCompositionTests.Default_configuration_…`, `HostFilteringTests.Production_with_an_explicit_host…`, `ProjectHttpIntegrationTests.ConcurrentUpdates_…`, `SessionSecurityApiTests.Logout_ends_one_session_…`.

Root cause (evidenced): `System.IO.IOException: The configured user limit (128) on the number of inotify instances has been reached` — the WSL default `max_user_instances` is 128 and the many `WebApplicationFactory` hosts each create file watchers. One failure shows the related `IServerAddressesFeature.Addresses cannot be modified after the server has started`. With `DOTNET_USE_POLLING_FILE_WATCHER=1`, two further runs passed 1856/1856. The same suite on exactly N0+N8 passed 1854/1854 (that scratch tree has fewer tests). No authentication, session, concurrency or persistence defect is indicated; the tests are unchanged. Frequency without the workaround: 2 of 4 runs affected. Recommended CI/dev setting: raise `fs.inotify.max_user_instances` or set the polling watcher variable.

## 5. Full-system integration and E2E (isolated, disposable)

A second portable stack was built from a clean `git archive` of backend HEAD `300dbda` using the committed `tools/portable` scripts with a separate project name, state directory, ports (API 15382, Mailpit 18227) and volumes, so the existing `bm-v3-int` stack and its database were not touched. The frontend production bundle was served on port 4320 behind the repository's same-origin loopback proxy. All containers were healthy; `/health/ready` reported MySQL, Python and RAG healthy; 223 routes registered; the migrator applied the schema.

| Suite (desktop-1280) | Result |
| --- | --- |
| `customer-live` (register, email OTP via Mailpit, sign-in, dashboard, projects, security, lifecycle, search, survey intake) | 3/3 passed |
| `integration-repair-live` (notifications, password change, survey worker extraction, first land revision create/validate/reload) | 3/3 passed |
| `planning-journey-live` (requirements, generation, plan selection, confirmation, report/drawing exports, reload persistence) | 1/1 passed |

Findings while getting there (none are product defects):
- The served `config.json` needs a non-empty same-origin API URL; an empty value correctly shows "not configured".
- The login rate limiter (10/min per IP) correctly returned 429 when suites ran back to back; suites were re-run with a pause. The limit was not changed.
- A fresh database has no published rules, so generation correctly refuses with `SETBACK_NOT_ESTABLISHED`. Seven **synthetic, labelled** test rules (the repository's own `tools/v3/register_synthetic_rules.py` fixture set) were registered by one disposable admin and published by a second (the two-person rule was enforced), in the disposable database only. No real UDA rules were used; STEP 8B is untouched. The stack used the `residential-v2` catalogue and policy, as the working stack does.
- Disposable test accounts were created via the public API; credentials were never printed or stored in the repository.

All disposable resources (containers, volumes, images tagged `disp`, scratch trees, state directory, credentials) were removed afterwards. The existing `bm-v3-int` stack is still running and unchanged.

## 6. Deferred, non-critical

- `mapbox-live` / `google-maps-live` need a public map token that is not configured locally (the earlier account refused satellite tiles); `survey-boundary-live` needs a `BOUNDARY_E2E_FIXTURE`. Not run.
- Capacity/feasibility and approved-regulation validation were verified by backend tests and by the planning journey; no separate browser suite exists for them.
- Disposable MySQL image digest differs from the CI pin (`sha256:8c233bad…` locally, 8.4.13, versus `sha256:a81d0439…`). Same major.minor line; this is **not** a claim of exact CI-environment equivalence.
- The corpus in the isolated stack was a read-only copy of the already approved staged corpus, required by the RAG container to start.
- Intermittent Infrastructure failures: WSL inotify limit (section 4).
- Frontend working tree still holds uncommitted portal, mock and evidence-image changes that were excluded earlier and are preserved.

## 7. Starting the completed system locally

Backend (existing portable stack, ports 5382 / Mailpit 8227): `wsl bash tools/portable/start.sh` from the backend repository. Frontend: `npm run build`, then `PORT=4320 BUILDMIND_API_PROXY=http://127.0.0.1:5382 node tools/serve-dist.mjs` with `dist/.../config.json` `api.mainBaseUrl` set to `http://127.0.0.1:4320`, or `npm start` with `public/config.json` pointing at `http://127.0.0.1:5382`. Publish the synthetic rule set on a fresh database before generating.

## 8. Branches and heads

- Frontend: `feature/regulation-driven-architectural-v3-ui`, six implementation commits `010ecff` … `53f3d14`, plus the documentation commit that contains this report.
- Backend: `feature/regulation-driven-architectural-v3`, HEAD `300dbda`.
