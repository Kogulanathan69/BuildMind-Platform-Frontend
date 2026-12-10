# BuildMind frontend final handover

Date: 2026-11-29
Branch: `feature/buildmind-full-frontend`
Requirements catalogue contract checkpoint: `6c8b77293c0da9365d06a4be51f7007d102c7110`

## Delivered application

- Protected static architectural public site and responsive product demonstrations.
- Registration, sign-in, recovery, verification, session rotation, logout and profile/security UI.
- Customer projects, survey intake/evidence, land interpretation, requirements, generation, layout selection, plan editing, history, confirmation, reports, AI instruction proposals and professional-review tracking.
- Consent-scoped architect portal with exact-report access, response, feedback and completion.
- Module-aware staff dashboard/tasks/proposals and server-authorized admin dashboard/accounts/tasks/monitoring/audit.
- Truthful regulation-evidence unavailable state when no approved corpus exists.

## Route inventory

| Area | Routes |
| --- | --- |
| Public | `/`, `/about`, `/contact`, `/privacy`, `/terms` |
| Authentication | `/auth/sign-in`, `/auth/register`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify` |
| Customer | `/app/dashboard`, `/app/projects`, `/app/start`, `/app/projects/:id`, `/edit`, `/survey`, `/survey/:surveyId`, `/land`, `/requirements`, `/generation`, `/plans/:planId`, `/reports`, `/review`, `/regulations`, `/app/profile` |
| Architect | `/architect`, `/architect/requests`, `/architect/requests/:requestId` |
| Staff | `/staff`, `/staff/tasks`, `/staff/proposals` |
| Admin | `/admin`, `/admin/users`, `/admin/tasks`, `/admin/system`, `/admin/settings`, plus project/survey/land/requirements/job/plan/validation/confirmation/report monitoring routes |
| System | `/forbidden`, `/session-ended`, wildcard 404 |

All application branches require the authenticated session guard. Privileged roles and module grants are enforced by the backend on every operation; the client does not infer absent JWT claims.

## Verification evidence

- `npm run verify`: typecheck and lint passed; token enforcement passed with 0 raw colours across 209 files; 56/56 WCAG contrast pairs passed; 264/264 unit/component tests passed; production and mock builds passed.
- Unit coverage: 67.34% statements, 73.35% branches, 43.91% functions, 71.82% lines.
- Complete Playwright matrix: 32/32 applicable public/auth/accessibility checks passed across 360, 768, 1024 and 1280 px; 24 live-only cases skipped without their runtime variables.
- Public Playwright: 6/6 selected desktop/mobile journeys passed, including seven responsive widths, navigation, no overflow, reduced motion and absence of cinematic runtime.
- Accessibility Playwright/axe: 10/10 public/auth checks passed at 360 px and 1280 px after correcting description-list semantics and warm-theme contrast.
- Live customer Playwright: 2/2 sequential journeys passed against disposable local accounts/data: register, sign in, dashboard, create/update/search/lifecycle, profile/session revocation and PDF/JPEG/PNG survey intake.
- Live planning Playwright: generation-to-PDF passed independently at desktop 1280×800 and mobile 360×780 using disposable projects, real alternatives, persisted selection, explicit warning acknowledgement, exact confirmation and authenticated PDF download.
- Portable backend: startup marker `BUILDMIND_PORTABLE_BACKEND_READY`; 148 routes registered; API, readiness, Swagger and Mailpit returned HTTP 200. RAG remained intentionally unavailable without an approved corpus.

Key evidence:

- `docs/cinematic-v2/evidence/static-home-contact-sheet.png`
- `docs/cinematic-v2/evidence/static-hero-desktop.png`
- `docs/cinematic-v2/evidence/static-mobile-navigation.png`
- `docs/cinematic-v2/evidence/static-reduced-motion.png`
- `docs/application-completion/evidence/customer-dashboard-live.png`
- `docs/application-completion/evidence/customer-project-live.png`
- `docs/application-completion/evidence/customer-security-live.png`
- `docs/application-completion/evidence/customer-survey-live.png`
- `docs/application-completion/evidence/planning-report-live-desktop-1280.png`
- `docs/application-completion/evidence/planning-report-live-mobile-360.png`

## Local startup

From the backend repository root:

```powershell
wsl.exe -d Ubuntu-24.04 --exec bash tools/portable/start.sh
```

From this frontend root, build and use the loopback-only same-origin preview proxy without committing an operator-specific origin:

```powershell
npm.cmd run build
# In ignored dist/buildmind-frontend/browser/config.json set api.mainBaseUrl to "/".
$env:BUILDMIND_API_PROXY='http://localhost:5182'
node tools/serve-dist.mjs
```

Preview: `http://127.0.0.1:4300/`  
Swagger: `http://localhost:5182/swagger/index.html`  
Mailpit: `http://localhost:8027`

## Evidence-based limitations

- No regulation corpus is approved; legal passages and compliance conclusions remain unavailable by design. STEP 8B stays on hold.
- A new customer architect request cannot safely be created until the backend exposes the authoritative current policy version. Existing requests remain visible.
- Architect, staff and admin live browser journeys require separately provisioned privileged identities. Customer credentials cannot and must not be elevated by the frontend.
- Staff policy/monitoring surfaces and admin catalogue/architect/staff administration are only partially surfaced; their backend contracts remain authoritative and unchanged.
- First-time catalogue-driven requirements creation is live verified. Richer nested-space modelling remains outside the current authoritative contract.
- Survey extraction review needs a synthetic document the local OCR service can successfully extract; invalid minimal files only verify intake/failure-safe behavior.
- Generation, alternative selection, plan handoff, explicit warning acknowledgement, confirmation and PDF reporting are live verified. Supported room-resize and AI-refinement mutation paths retain unit/API coverage but were not mutated in the disposable live journey.
- External SMTP, production hosting, approved regulation data and independent-PC acceptance remain external decisions. Local Mailpit is not real email delivery.

No backend source, dependency manifest, security setting, original checkpoint or remote branch was modified. No push was performed.


---

## Update 2026-11-30: branch `feature/frontend-completion`

Contract source for everything below: BuildMind-Platform `develop` at `cd99aef`, read from source.
Nothing here has been run against a live backend. Evidence is unit specs, a mock build with demo data
(labelled in the UI), and browser checks on that mock build. The earlier live evidence above is for the
code as it was before this branch.

### Delivered on this branch

| Slice | What |
| --- | --- |
| 1 | Photo sign-in layout (one sign-in page for every account type) |
| 2 | Access from `GET /users/me/access`, forced password change, role and module guards |
| 3 | Admin shell, accounts, staff (invitation, modules, temporary password) |
| 4a, 4b | Proposals, tasks, policies; requirement catalogue, architects, regulations review, entitlement grant |
| 5 | Staff portal (staff writes are proposals, never "saved") |
| 6a | Plan editor: eight edit commands, each previewed, validated, then explicitly applied or rejected |
| 6b | Design method, manual plan, compare alternatives |
| 7 | Plans and credits (test-mode checkout), archive/restore/transfer, area feasibility, TIFF and WebP survey upload, email code (register step 2 and a verify page), 402 on report download links to plans |
| 8 | Format sweep with `format:check` in `verify`, golden-rule journeys, these documents |

The full route list with its evidence is in `../FRONTEND-ROUTE-REGISTER.md`; the contracts are in
`FRONTEND-BACKEND-CONTRACT-MATRIX.md`; every gap is in `../FRONTEND-INTEGRATION-GAP-REGISTER.md`.

### Verification on this branch

- `npm run verify` (typecheck, lint, `format:check`, tokens, contrast, unit tests, production build, mock build): exit 0, 74 test files, 833 tests; 0 raw colours across 317 files; 56 of 56 contrast pairings. The suite was also run again plain and once in shuffled order for each slice.
- Axe (WCAG 2.2 A/AA), mock build, `--workers=1`, the whole `e2e/accessibility.spec.ts` at the final commit: 144 passed, 0 failed, 17.9 minutes. Earlier targeted runs: the register step 2, the reports page and every new customer route passed; admin and staff pages passed in their slices; the golden-rule journeys passed 20/20 (5 journeys at 4 widths).
- The production `dist` is searched for the demo account strings and the mock modules: no matches.
- `git diff --stat` against the branch's base shows changes only under `frontend/`.

### Not verified

- Anything against a live backend. In particular: checkout (needs a sandbox payment provider), email codes (need server configuration), the manual-plan starter layout (the live validator may refuse it), compare (alternative ids are assumed to match candidate ids), the admin, staff and architect browser journeys with real identities.
- Axe on the customer dashboard, project list, create and edit project, land, regulations, review, profile and notifications pages, and on the architect pages, was not run on this branch.
- The home page is untouched and is excluded from the formatting sweep by `.prettierignore`.
- Requirements catalogue read on develop (gap register item 12) stays open: the backend change was withdrawn, and the page shows a not-available state rather than inventing a catalogue.

### Live test against BuildMind-Platform `develop`

1. Start the portable backend as above (`tools/portable/start.sh`) and check `/health` and `/health/ready`.
2. Build this frontend (`npm run build`), set `api.mainBaseUrl` to `"/"` in the ignored `dist/.../config.json` and serve it with the same-origin proxy as above.
3. First admin: register an ordinary account in the app, then restart the API with the environment variable `CaptainIntegration__AdminBootstrap__Email` set to that account's email (the double underscores are how the setting `CaptainIntegration:AdminBootstrap:Email` is written as an environment variable). There is no admin sign-up screen by design. Sign in on the one sign-in page: you land on `/admin`.
4. Create a staff member at `/admin/staff` (an email code is sent; read it in Mailpit at `http://localhost:8027`). Staff with a temporary password must change it before reaching `/staff`.
5. To try test-mode checkout, start the API with `CaptainIntegration__Entitlements__Provider=sandbox-verified`. Without it the page correctly says payments are not available.
6. To try the email code, the server needs email OTP enabled (`EmailOtpOptions.Enabled`; check the backend's configuration for its exact key, which was not verified here). Without it the register step says verification may not be needed.
