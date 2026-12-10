# Frontend route register

Routes as they exist in the code on branch `feature/frontend-completion` (2026-11-30), read from
`app.routes.ts` and each area's routes file. Contract source for everything added on this branch:
BuildMind-Platform `develop` at `cd99aef`.

Evidence columns say only what was run on this branch:

- **Unit**: a spec renders or calls it (a spec that covers the whole area is named in the area heading).
- **Axe**: an axe WCAG 2.2 A/AA check of the route (mock build, four widths, `--workers=1`) passed.
- **Journey**: covered by a golden-rule e2e journey (`e2e/golden-rules.spec.ts`).
- **Live**: run against a real backend. Nothing on this branch has been run live; earlier live runs of
  the customer journey are recorded in `application-completion/PLANNING-JOURNEY-LIVE-VERIFICATION.md`
  for the code as it was before this branch.

Every `/app`, `/architect`, `/staff` and `/admin` route is behind `authGuard` plus a role guard.
Where a role holds the page but the staff member does not hold its module, `moduleGuard` or
`monitoringGuard` sends them to `/forbidden`. Roles and modules come only from `GET /users/me/access`.

## Public, auth and system

| Route | Screen | Guard | Unit | Axe | Journey |
| --- | --- | --- | --- | --- | --- |
| `/` | Home (cinematic) | — | yes | yes | — |
| `/about`, `/contact`, `/privacy`, `/terms` | Public pages (privacy and terms are drafts pending legal review) | — | yes | yes (`/about`, `/contact`) | — |
| `/auth/sign-in` | The one sign-in page for every account type | `guestGuard` | yes | yes | all four role journeys |
| `/auth/register` | Register, then step 2: six-digit email code | `guestGuard` | yes | yes (both steps) | — |
| `/auth/verify-code` | Verify an email with a six-digit code | — | yes | yes | — |
| `/auth/change-password` | Choose a new password (forced for temporary passwords) | `authGuard` | yes | yes | staff journey |
| `/auth/verify` | Email-link verification (the backend has no link flow; shown as unavailable) | — | yes | — | — |
| `/auth/forgot-password`, `/auth/reset-password` | Password recovery | — | yes | — | — |
| `/forbidden`, `/session-ended`, `**` | Access denied, session ended, not found | — | yes | — | `/forbidden` in two journeys |
| `/dev/**` | UI gallery and layout previews | — | — | — | Removed from production by file replacement |

## Customer (`/app`, role CUSTOMER)

| Route | Screen | Unit | Axe |
| --- | --- | --- | --- |
| `/app/dashboard` | Dashboard | — | — |
| `/app/projects`, `/app/start`, `/app/projects/:id/edit` | List, create, edit a project | — | — |
| `/app/projects/:id` | Project overview, lifecycle and project actions (archive, restore, transfer) | yes | yes |
| `/app/projects/:id/survey`, `/survey/:surveyId` | Survey upload (PDF, JPEG, PNG, TIFF, WebP, 6 MB) and extraction evidence | yes | yes (upload) |
| `/app/projects/:id/land` | Land interpretation | — | — |
| `/app/projects/:id/requirements` | Requirements and design method (AI or manual) | yes | yes |
| `/app/projects/:id/generation` | Area feasibility, generate alternatives, compare side by side | yes | yes |
| `/app/projects/:id/manual-plan` | Draw your own layout | yes | yes |
| `/app/projects/:id/plans/:planId` | Plan editor: eight edit commands, preview, validate, apply or reject | yes | yes |
| `/app/projects/:id/reports` | Reports; a 402 links to plans | yes | yes |
| `/app/projects/:id/review` | Architect review request | yes | — |
| `/app/projects/:id/regulations` | Regulation evidence | — | — |
| `/app/plans` | Plans and report credits (test-mode checkout) | yes | yes |
| `/app/profile`, `/app/notifications` | Profile and security, notifications | yes (notifications) | — |

## Architect (`/architect`, role ARCHITECT)

Unit: `architect-api.spec.ts` covers the API only. Axe: none on this branch.

| Route | Screen |
| --- | --- |
| `/architect` | Dashboard |
| `/architect/requests`, `/architect/requests/:requestId` | Requests and a request's review |

## Staff (`/staff`, role STAFF)

Unit: `staff-pages.spec.ts`, `staff-units.spec.ts`, `mock-staff.spec.ts`.

| Route | Screen | Extra guard | Axe |
| --- | --- | --- | --- |
| `/staff`, `/staff/tasks`, `/staff/tasks/:taskId`, `/staff/proposals` | Dashboard, assigned tasks, proposals | — | yes |
| `/staff/monitoring/:kind` | Read-only monitoring | `monitoringGuard` (module per kind) | yes (projects) |
| `/staff/policies` | Policies (writes are proposals) | module SYSTEM_POLICIES | yes |
| `/staff/regulatory-constraints`, `/staff/rule-candidates` | Regulatory constraints, rule candidates | module REGULATORY_CONSTRAINTS | yes |

Journey: a temporary-password account changes its password and sees only its assigned module's pages.

## Admin (`/admin`, role ADMIN)

Unit: `admin-*.spec.ts`, `mock-admin*.spec.ts`.

| Route | Screen | Axe |
| --- | --- | --- |
| `/admin` | Dashboard | yes |
| `/admin/accounts`, `/admin/accounts/:userId`, `/admin/customers` | Accounts (with entitlement grant), customers | yes |
| `/admin/staff` | Staff: invitation, modules, temporary password | yes |
| `/admin/proposals`, `/admin/tasks`, `/admin/tasks/:taskId` | Proposals (approve or reject), tasks | yes |
| `/admin/policies`, `/admin/catalogue`, `/admin/architects` | Policies, requirement catalogue, architect directory | yes |
| `/admin/regulations`, `/admin/regulations/extractions/:jobId`, `/admin/regulations/candidates`, `/admin/regulations/candidates/:candidateId` | Regulations review (synthetic data only until STEP 8B) | yes (list) |
| `/admin/audit`, `/admin/monitoring/:kind` | Audit chain, read-only monitoring | — |
| `/admin/users`, `/system`, `/settings`, `/projects`, `/surveys`, `/jobs`, `/exports` | Redirects to the pages above | — |

Journey: an admin signs in, lands on `/admin` and creates a staff member by email invitation.
