# Frontend Release Preparation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close all independently achievable frontend release gaps with contract-backed behavior, live evidence where authorized data exists, and an accurate PR-ready handover.

**Architecture:** Preserve the existing Angular route and API-service boundaries. Audit route behavior against the generated backend contracts, add failure-state coverage before minimal UI corrections, then exercise supported customer mutations against the disposable portable backend and record capability-specific evidence.

**Tech Stack:** Angular, TypeScript, Zod, Vitest, Playwright, existing portable ASP.NET/Python services.

**Spec:** `frontend/docs/application-completion/MASTER-COMPLETION-CHECKLIST.md`

## Global Constraints

- Frontend files only; no backend, migration, Docker, security, dependency, homepage implementation, remote push, or merge changes.
- Use only verified existing contracts and authorized disposable identities/data.
- Keep RAG STEP 8B on hold and report unavailable data or authorization truthfully.
- Use test-first changes and scoped local commits.

## Review Focus

- A failed privileged API call must show a recoverable error state rather than indefinite loading or silent failure.
- Conflict and validation responses during plan mutation must preserve the server-authoritative revision and avoid misleading success.
- Session expiry must clear local authority and route the user safely without retry loops.
- Mobile and tablet layouts must keep primary actions reachable without horizontal overflow.
- Live evidence must distinguish authorized execution from fixture-backed contract coverage.

---

### Task 1: Route, Contract, and UX Gap Audit

**Files:**
- Modify: `frontend/docs/application-completion/MASTER-COMPLETION-CHECKLIST.md`
- Modify: `frontend/docs/application-completion/FRONTEND-BACKEND-CONTRACT-MATRIX.md`

- [ ] Inventory production routes, interactive actions, schemas, loading/error/empty states, and existing tests.
- [ ] Classify gaps as frontend-fixable, identity-gated, data-gated, or unsupported by contract.
- [ ] Record the exact bounded implementation and verification targets.

### Task 2: Critical Failure-State Coverage

**Files:**
- Modify/Create: focused specs beside affected authenticated pages and services.
- Modify: only affected frontend components/services.

- [ ] Write failing tests for the highest-impact silent-loading, authorization, conflict, or misleading-success behavior found in Task 1.
- [ ] Run each focused test and confirm the intended failure.
- [ ] Implement the smallest contract-faithful correction.
- [ ] Run focused and full unit suites, then commit.

### Task 3: Live Plan Mutation and OCR Verification

**Files:**
- Modify/Create: `frontend/e2e/*-live.spec.ts` only when reusable automation is missing.
- Create/Modify: evidence and verification documentation under `frontend/docs/application-completion/`.

- [ ] Start existing portable services without rebuilding or modifying backend state definitions.
- [ ] Create disposable customer/project/land/requirements/layout data.
- [ ] Verify room-resize preview/apply persistence and AI proposal provenance/apply or record the exact server blocker.
- [ ] Locate a representative repository-owned survey fixture and verify OCR status/evidence, or record the absence/worker limitation precisely.
- [ ] Stop services and verify shutdown where host permissions allow.

### Task 4: Privileged and Cross-Cutting Audit

**Files:**
- Modify/Create: focused architect/staff/admin/auth specs and documentation.

- [ ] Reconcile Architect, Staff, and Admin UI actions/schemas with the existing contract inventory.
- [ ] Run live privileged browser checks only if authorized test identities are already available.
- [ ] Verify session expiry, authorization boundaries, loading/error/empty states, navigation, actions, and responsive behavior using fixture-backed tests where live identity is unavailable.
- [ ] Commit any frontend-only corrections with regression coverage.

### Task 5: Final Verification and PR Preparation

**Files:**
- Modify: `frontend/docs/application-completion/MASTER-COMPLETION-CHECKLIST.md`
- Modify: `frontend/docs/application-completion/FRONTEND-BACKEND-CONTRACT-MATRIX.md`
- Modify: `frontend/docs/application-completion/FINAL-HANDOVER.md`
- Create: scoped PR preparation notes if needed.

- [ ] Run the complete unit, type, lint, token, contrast, production/mock build, and Playwright matrix.
- [ ] Capture final desktop/tablet/mobile evidence without changing the approved homepage implementation.
- [ ] Review the full branch diff for frontend-only scope, secrets, generated artifacts, and misleading claims.
- [ ] Create final local commits and report the exact PR base recommendation without pushing or opening a PR.
