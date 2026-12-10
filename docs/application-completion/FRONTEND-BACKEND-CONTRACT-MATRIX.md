# Frontend/backend contract matrix

Evidence sources:

- Backend Docker-verified `openapi.enriched.json` and `buildmind-api.d.ts`.
- `FRONTEND-INTEGRATION-GUIDE.md`, customer, architect and admin integration guides.
- Backend HEAD `25309cd82417fb1e821a09f4e9fbc6084dfc0b2f`.

The exact TypeScript request/response type for every operation is available as
`ApiOperations["METHOD /api/v1/…"]` in the generated declaration. That generated declaration is the
source of truth where an OpenAPI body is inline rather than a named DTO. No contract below is inferred
from marketing content.

| Feature | Frontend route | Backend operation(s) | Request / response contract | Auth / policy | Success / expected errors | Runtime / integration |
| --- | --- | --- | --- | --- | --- | --- |
| Register | `/auth/register` | `POST /api/v1/auth/register` | `RegisterRequest` → auth/user response | anonymous; customer role only | 201; 400/429 possible | live browser verified with disposable accounts |
| Login | `/auth/sign-in` | `POST /api/v1/auth/login` | `LoginRequest` → access/refresh session response | anonymous | 200; 401 invalid credentials | live browser verified |
| Refresh/logout | application-wide | `POST /auth/refresh`, `/logout`, `/logout-all` | `RefreshTokenRequest`; rotated tokens / 204 | refresh anonymous; logout bearer | 200/204; 401 reused/invalid | live smoke passed; frontend single-flight rotation tested |
| Password recovery | `/auth/forgot-password`, `/auth/reset-password` | `POST /auth/forgot-password`, `/reset-password` | `ForgotPasswordRequest`, `ResetPasswordRequest` → 202/204 | anonymous, rate limited | 202/204; 400/429 | stopped / UI only |
| Current profile | `/app/profile` | `GET/PUT /profile`, `GET/PUT /users/me` | `UpdateProfileRequest` ↔ `ProfileResponse` | bearer, current account | 200; 400/401 | profile/security/session inventory live browser verified |
| Account security | `/app/profile` | `/users/me/password`, `/security`, `/security-events`, `/sessions` | generated `ApiOperations` contracts | bearer; current account | 200/204; 400/401/404/422/429 | status, password, sessions, revocation and safe event list UI implemented |
| Dashboard | `/app/dashboard` | `GET /dashboard/summary`, notification endpoints | generated dashboard and notification DTOs | bearer, owner scope | 200; 401 | guarded customer route registered; notification count integrated |
| Projects | `/app/projects`, `/app/projects/:id`, `/app/projects/:id/edit` | `GET/POST /projects`, `GET/PATCH /projects/{id}` | `CreateProjectRequest`, `UpdateProjectRequest`, generated project DTOs | bearer, owner scope | 200/201; 401/404/409 | searchable list/create/detail/edit UI; revision conflicts require reload; live create/list smoke passed |
| Lifecycle | `/app/projects/:id` | `GET /projects/{id}/lifecycle` | generated lifecycle DTO (`stage`, milestones, stale, nextActions) | bearer, owner scope | 200; 404 | known next-action codes map to human-readable owner-scoped routes; unknown future codes remain visible; live browser evidence pending |
| Survey upload | `/app/projects/:id/survey` | `GET/POST /projects/{id}/surveys` | multipart `file`, PDF/JPEG/PNG ≤6 MiB → 202 survey id; `SurveyListDto` | bearer, owner scope | 200/202; 404/413/415 | list/upload UI implemented with 6 MiB client gate and server revalidation; live browser evidence pending |
| Survey extraction | `/app/projects/:id/survey/:surveyId` | survey status/private file/extraction/review operations | generated extraction/review contracts | bearer, owner scope | 200/201; 401/404/409/422 | authenticated blob preview with revoked object URL, extracted evidence inspection and versioned confirm/correct/reject submission implemented; live successful OCR review pending |
| Land | `/app/projects/:id/land` | land GET/PUT/confirm/validate/frame/edges/revisions | generated land and geometry contracts; optimistic revision id | bearer, owner scope | 200/201/204; 400/404/409/422 | authoritative SVG boundary, points, coordinates, bearings/lengths, validation and revision-aware confirmation implemented; no statutory constraints shown without contract data |
| Requirements | `/app/projects/:id/requirements` | `GET /projects/{id}/requirements/catalogue`, requirements snapshot and full revision write | authoritative catalogue DTO plus generated requirement contracts; nullable `expectedRevisionId` | bearer, owner scope | 200; 401/404/409; catalogue 503/504 | exact catalogue schema, first-revision creation, bounded editing, current-version handling and conflict recovery implemented |
| Regulation evidence | `/app/projects/:id/regulations` | `POST /regulations/retrieve` | query/maxResults/jurisdiction/documentIds → evidence status/passages/disclaimer | bearer | 200; 401; service/corpus conditions | stopped; corpus not approved/configured |
| Generate layouts | `/app/projects/:id/generation` | generation job create/status/alternatives | generated contracts; land+requirements revisions; idempotency key | bearer, owner scope | 200/201; 404/409/422/503 | actual generation and alternatives passed in disposable desktop/mobile browser journeys |
| Compare/select | `/app/projects/:id/generation` | alternatives and select | backend geometry/metadata → saved plan/revision | bearer, owner scope | 200/201; 404/409 | side-by-side architectural candidates and blocking-warning-aware selection implemented |
| Plan editor | `/app/projects/:id/plans/:planId` | plan GET, candidates, validate, apply/reject, versions | command/candidate/version contracts; expected base revision | bearer, owner scope | 200/201; 401/404/409/422 | persisted geometry plus supported `resizeRoom` preview/apply live verified at three widths; unverified-evidence warnings require the exact server acknowledgement; unsupported arbitrary mutations remain disabled |
| Instruction refinement | `/app/projects/:id/plans/:planId` | `POST …/ai-edit/proposals`, candidate apply/reject | instruction + expected base revision → unapplied proposal and source | bearer, owner scope | 201; 404/409/422/503 | supported room-resize instruction returned `RULE_BASED_LOCAL`, remained unapplied until explicit customer action, and was live applied at three widths |
| Confirmation | project plan route | plan confirmation/confirm/revert | exact revision + geometry hash | bearer, owner scope | 200/201; 400/404/409/422 | confirmed ID is retained for the exact current plan and handed directly to report creation |
| Reports | `/app/projects/:id/reports` | report list/create/detail/download | generated report DTO / authenticated PDF blob | bearer, owner scope | 200/201; 404/409 | exact confirmation-to-report workflow, ready inventory and authenticated PDF download live verified |
| Customer architect review | `/app/projects/:id/review` | architect directory and project architect-request operations | generated request/conversation DTOs; explicit consent | bearer, owner scope | 200/201; 404/409/422 | verified directory and existing consented request tracking implemented; creation blocked because no current policy-version discovery operation exists |
| Architect portal | `/architect/*` | architect dashboard/request/respond/feedback/report/complete | generated architect portal contracts | bearer + active ARCHITECT + directory profile | 200/201; 403/404/409 | routes and consent-scoped UI implemented; dashboard, queue and consent-record load failures replace indefinite/false-empty states with the safe API error; live role workflow awaits an authorized provisioned identity |
| Staff portal | `/staff/*` | staff dashboard/tasks/proposals/policies/monitoring | generated staff contracts | bearer + active staff module grants | 200/201; 401/403/422 | dashboard/tasks/proposals implemented with explicit load/action failures; policy/monitoring UI remains partial and live role workflow is identity-gated |
| Admin portal | `/admin/*` | admin dashboard/accounts/staff/tasks/audit/catalogues/etc. | generated admin contracts with expected versions on writes | bearer + active ADMIN, re-read per request | 200/201; 400/401/403/409/422 | dashboard/accounts/tasks/monitoring/audit implemented with explicit load/action failures; catalogue/profile administration remains partial and live role workflow is identity-gated |
| Health | operational only | `GET /health` | health response | anonymous | 200 | live 200; readiness live 200 |

## Transport and security rules

- Access tokens stay in memory; refresh tokens rotate. Never log either token.
- Authenticated requests use bearer authorization. Existing frontend cookie support must not be
  mistaken for the backend's token contract.
- Refresh once after 401, never loop. Versioned writes must surface 409 and reload newer state.
- Owner-scoped 404 deliberately hides whether a resource exists; UI must not describe it as 403.
- Private responses are `Cache-Control: no-store`.
- The backend guide recommends a same-origin Angular proxy for local development. The current API
  runtime is stopped and no committed operator-specific CORS origin is authorized.


## Branch `feature/frontend-completion`: contracts read from develop `cd99aef`

Everything below was declared `VERIFIED` by reading the BuildMind-Platform `develop` source at
`cd99aef` (endpoint modules, request and response DTOs, validators), not by running that backend. The
evidence string on each contract in the code names the files. Runtime evidence for these operations
is the mock build only (unit specs that read the mock replies through the real response schemas, and
axe and journey checks in a browser). None of them has been run against a live backend yet.

Operations that develop does not provide are not built, and are recorded in
`../FRONTEND-INTEGRATION-GAP-REGISTER.md` (for example: no customer account lookup for ownership
transfer; the requirement catalogue read, item 12, stays open because the backend change was
withdrawn).

| Area | Method | Path | Contract id |
| --- | --- | --- | --- |
| Admin | GET | `/api/v1/admin/modules` | `admin.modules` |
| Admin | GET | `/api/v1/admin/dashboard` | `admin.dashboard` |
| Admin | GET | `/api/v1/admin/customers` | `admin.customers.list` |
| Admin | GET | `/api/v1/admin/accounts` | `admin.accounts.list` |
| Admin | GET | `/api/v1/admin/accounts/{userId}` | `admin.accounts.detail` |
| Admin | POST | `/api/v1/admin/accounts/{userId}/suspend` | `admin.accounts.suspend` |
| Admin | POST | `/api/v1/admin/accounts/{userId}/activate` | `admin.accounts.activate` |
| Admin | POST | `/api/v1/admin/accounts/{userId}/roles` | `admin.accounts.roles` |
| Admin | POST | `/api/v1/admin/accounts/{userId}/invitation` | `admin.accounts.invitation` |
| Admin | GET | `/api/v1/admin/staff` | `admin.staff.list` |
| Admin | POST | `/api/v1/admin/staff` | `admin.staff.create` |
| Admin | PUT | `/api/v1/admin/staff/{userId}/modules` | `admin.staff.modules` |
| Admin | POST | `/api/v1/admin/staff/{userId}/temporary-password` | `admin.staff.temporaryPassword` |
| Admin | GET | `/api/v1/admin/proposals` | `admin.proposals.list` |
| Admin | POST | `/api/v1/admin/proposals/{proposalId}/approve` | `admin.proposals.approve` |
| Admin | POST | `/api/v1/admin/proposals/{proposalId}/reject` | `admin.proposals.reject` |
| Admin | GET | `/api/v1/admin/tasks` | `admin.tasks.list` |
| Admin | POST | `/api/v1/admin/tasks` | `admin.tasks.create` |
| Admin | GET | `/api/v1/admin/tasks/{taskId}` | `admin.tasks.detail` |
| Admin | POST | `/api/v1/admin/tasks/{taskId}/status` | `admin.tasks.status` |
| Admin | GET | `/api/v1/admin/policies` | `admin.policies.list` |
| Admin | PUT | `/api/v1/admin/policies/{key}` | `admin.policies.set` |
| Admin | GET | `/api/v1/admin/catalogues` | `admin.catalogues.list` |
| Admin | GET | `/api/v1/admin/catalogues/{version}` | `admin.catalogues.detail` |
| Admin | POST | `/api/v1/admin/catalogues` | `admin.catalogues.create` |
| Admin | POST | `/api/v1/admin/catalogues/{version}/publish` | `admin.catalogues.publish` |
| Admin | POST | `/api/v1/admin/catalogues/{version}/retire` | `admin.catalogues.retire` |
| Admin | GET | `/api/v1/admin/architects` | `admin.architects.list` |
| Admin | POST | `/api/v1/admin/architects` | `admin.architects.create` |
| Admin | POST | `/api/v1/admin/architects/{recipientId}/verification` | `admin.architects.verification` |
| Admin | PUT | `/api/v1/admin/architects/{recipientId}/listing` | `admin.architects.listing` |
| Admin | GET | `/api/v1/subscriptions/plans` | `admin.entitlements.plans` |
| Admin | POST | `/api/v1/admin/users/{userId}/entitlements` | `admin.entitlements.grant` |
| Admin | GET | `/api/v1/admin/audit` | `admin.audit.list` |
| Admin | GET | `/api/v1/admin/audit/verify` | `admin.audit.verify` |
| Admin | GET | `/api/v1/admin/monitoring/{kind}` | `admin.monitoring` |
| Admin | GET | `/api/v1/admin/regulations/documents` | `admin.regulations.documents` |
| Admin | GET | `/api/v1/admin/regulations/extractions` | `admin.regulations.extractions.list` |
| Admin | POST | `/api/v1/admin/regulations/extractions` | `admin.regulations.extractions.start` |
| Admin | GET | `/api/v1/admin/regulations/extractions/{jobId}` | `admin.regulations.extractions.detail` |
| Admin | POST | `/api/v1/admin/regulations/extractions/{jobId}/retry` | `admin.regulations.extractions.retry` |
| Admin | GET | `/api/v1/admin/regulations/extractions/{jobId}/review-package` | `admin.regulations.extractions.reviewPackage` |
| Admin | GET | `/api/v1/admin/regulations/rule-candidates` | `admin.regulations.candidates.list` |
| Admin | GET | `/api/v1/admin/regulations/rule-candidates/{candidateId}` | `admin.regulations.candidates.detail` |
| Admin | POST | `/api/v1/admin/regulations/rule-candidates/{candidateId}/verify` | `admin.regulations.candidates.verify` |
| Admin | POST | `/api/v1/admin/regulations/rule-candidates/{candidateId}/reject` | `admin.regulations.candidates.reject` |
| Admin | POST | `/api/v1/admin/regulations/rule-candidates/{candidateId}/publish-proposal` | `admin.regulations.candidates.publishProposal` |
| Staff | GET | `/api/v1/staff/dashboard` | `staff.dashboard` |
| Staff | GET | `/api/v1/staff/tasks` | `staff.tasks.list` |
| Staff | GET | `/api/v1/staff/tasks/{taskId}` | `staff.tasks.detail` |
| Staff | POST | `/api/v1/staff/tasks/{taskId}/status` | `staff.tasks.status` |
| Staff | POST | `/api/v1/staff/tasks/{taskId}/notes` | `staff.tasks.note` |
| Staff | POST | `/api/v1/staff/tasks/{taskId}/project-review` | `staff.tasks.projectReview` |
| Staff | GET | `/api/v1/staff/proposals` | `staff.proposals.list` |
| Staff | POST | `/api/v1/staff/proposals` | `staff.proposals.submit` |
| Staff | POST | `/api/v1/staff/proposals/{proposalId}/withdraw` | `staff.proposals.withdraw` |
| Staff | GET | `/api/v1/staff/monitoring/{kind}` | `staff.monitoring` |
| Staff | GET | `/api/v1/staff/policies` | `staff.policies` |
| Staff | GET | `/api/v1/staff/regulatory-constraints` | `staff.regulatoryConstraints` |
| Staff | GET | `/api/v1/staff/regulations/rule-candidates` | `staff.regulations.candidates.list` |
| Customer | GET | `/api/v1/subscriptions/plans` | `customer.subscriptions.plans` |
| Customer | GET | `/api/v1/users/me/entitlement` | `customer.entitlement.get` |
| Customer | POST | `/api/v1/subscriptions/checkout` | `customer.subscriptions.checkout` |
| Customer | POST | `/api/v1/projects/{projectId}/feasibility` | `customer.feasibility.assess` |
| Customer | POST | `/api/v1/projects/{projectId}/archive` | `customer.projects.archive` |
| Customer | POST | `/api/v1/projects/{projectId}/restore` | `customer.projects.restore` |
| Customer | POST | `/api/v1/projects/{projectId}/transfer-ownership` | `customer.projects.transfer` |
| Customer | PUT | `/api/v1/projects/{id}/design-method` | `customer.requirements.design-method.save` |
| Customer | GET | `/api/v1/projects/{projectId}/generation-jobs/{jobId}/compare` | `customer.generation.compare` |
| Customer | POST | `/api/v1/projects/{projectId}/plans/manual` | `customer.plans.manual.create` |
| Auth | GET | `/api/v1/users/me/access` | `auth.access` |
| Auth | POST | `/api/v1/users/me/password` | `auth.changePassword` |
| Auth | POST | `/api/v1/auth/send-otp` | `auth.emailOtp.send` |
| Auth | POST | `/api/v1/auth/resend-otp` | `auth.emailOtp.resend` |
| Auth | POST | `/api/v1/auth/verify-otp` | `auth.emailOtp.verify` |

Notes that matter when going live:

- Plan edit commands are checked client-side against the same rules as develop's Pydantic models and
  .NET validator before they are sent (`src/app/shared/plan/`; 72 shared fixtures; the parity script
  `tools/check-plan-command-parity.py` ran them against the real Pydantic models, 72/72 agreed).
- Checkout works only when the server's payment provider is `sandbox-verified`; otherwise it answers
  503 `PAYMENT_PROVIDER_NOT_CONFIGURED` and the page says payments are not available.
- Email codes (`/auth/send-otp`, `/auth/resend-otp`, `/auth/verify-otp`) work only when the server has
  email OTP enabled. The authenticated 64-hex flow under `/users/me/email-verification` is a different
  endpoint and is used by the profile page.
