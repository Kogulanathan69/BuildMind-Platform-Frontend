# Planning journey live verification

Date: 2026-11-30 (Asia/Colombo)  
Environment: disposable portable local backend, existing images, no backend rebuild or source change

## Verified workflow

The Playwright journey `e2e/planning-journey-live.spec.ts` passed at desktop 1280×800, tablet 768×1024 and mobile 360×780. Each run created a new customer and project, then verified:

1. Customer registration and browser sign-in.
2. A persisted and explicitly confirmed 600 m² manual land boundary.
3. Owner-scoped requirements catalogue discovery.
4. First requirements revision using only catalogue identifiers and bounds.
5. Browser-triggered layout generation from exact land and requirements revisions.
6. Actual returned alternatives and selection of a non-blocking candidate.
7. Handoff to the persisted plan editor.
8. Server-validated room-resize preview, explicit warning acknowledgement and persisted revision creation.
9. A server-accepted instruction refinement with `RULE_BASED_LOCAL` provenance, explicit warning acknowledgement and persisted revision creation.
10. Explicit acknowledgement that regulation evidence is not verified.
11. Exact plan-revision confirmation.
12. Browser-triggered preliminary PDF report creation.
13. Ready report inventory and enabled download control.
14. Authenticated API download with `application/pdf` content and a non-trivial artifact body.

## Evidence

- `evidence/planning-report-live-desktop-1280.png`
- `evidence/planning-report-live-tablet-768.png`
- `evidence/planning-report-live-mobile-360.png`
- Playwright result: 1/1 passed independently for each viewport after correcting room-label hit testing and the backend-required warning acknowledgement on edit application.

## Important boundaries

- The generated layouts and reports are preliminary, not architectural, structural or regulatory approvals.
- Regulation evidence remained unverified because no approved corpus is configured. The browser required explicit customer acknowledgement; the test did not bypass it.
- Secure session state is memory-only. A full browser reload requires sign-in because the backend exposes no verified HttpOnly-cookie restoration contract. The supported in-app navigation journey passed.
- Architect-request creation remains blocked by the absent authoritative policy-version discovery contract. No policy version was guessed.
- No authorised representative Sri Lankan survey fixture exists in the repository. Only runtime-generated synthetic PDF/OCR tests are present, so representative OCR accuracy remains externally blocked and is not claimed.
- Portable service shutdown was verified: the repository stop script reported `BUILDMIND_PORTABLE_BACKEND_STOPPED`, and a subsequent filtered `docker ps` returned no running BuildMind containers.
