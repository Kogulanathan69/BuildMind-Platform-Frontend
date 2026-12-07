# Known limitations, 2026-12-05 (closure phase)

Production remains NO-GO. This is local-development evidence only.

## Blocked or on hold

| Item | State | Effect |
| --- | --- | --- |
| Mapbox satellite imagery | BLOCKED on the Mapbox account: satellite raster tiles answer 429 with a rate limit of -1 | the Satellite view and the satellite background of map drawing show roads and labels without imagery; street map, search, pin, saving and drawing work live |
| Signing in as the existing `bm-v3-int` Admin, Staff and Architect accounts | BLOCKED: their credentials are not known and were not reset | The five accounts were inspected read-only (role, state, grants, modules); their sign-in and screens were not exercised |
| Real UDA and council regulation ingestion | ON HOLD | RAG readiness reports Degraded; `/admin/regulations/documents` answers 503; DR-03 shows synthetic values without source passages |
| Google Maps, STEP 8B/G06 | ON HOLD | not started |
| 3D | frozen | unchanged |
| Paid AI and real payments | not activated | test-mode plan catalogue and entitlements only |

## Acceptance limits

- No locked screen is certified as pixel parity. Remaining differences are listed per screen in `LOCKED-SCREEN-COMPARISONS.md`.
- Screens show only data the API provides. Where a reference shows a status, measurement or category that has no API source, it was left out.
- Mapbox place search with the Sri Lanka filter returns towns (Kandy, Colombo) but returned nothing for some localities (for example Peradeniya). The pin can still be placed by hand or by coordinates.
- With satellite tiles refused, the satellite drawing map once failed to report that it had loaded within 45 seconds and showed "could not be loaded"; the next run showed it with the partial-imagery notice.
- The land page chooses its opening task after the saved land arrives, which can override a tab clicked while it is still loading.
- Manual Plan frames the whole parcel, so rooms read smaller than in the reference.
- On Home Requirements the layout-method choices sit below the section tabs.
- Admin, Staff and Architect screens and workflows were exercised on a disposable stack with new test identities.
- Live browser suites ran on the desktop-1280 project. Responsive coverage comes from the demo browser suite at all widths and from the five-viewport screenshots.
- Demo browser runs before the final one could skip a demo test under load, because the mock-build check did not wait for the page. The check now waits.
- The demo browser suite had one failure in an earlier closure run (tablet password change stayed on sign-in under load); it passed 3 of 3 on rerun, and the final full run had no failure.
- Live runs share a sign-in and sign-up rate limiter. Runs that hit it (HTTP 429) were repeated with pauses.
- A live run of `e2e/reset-link-live.spec.ts` failed before the link setting was applied to `bm-v3-int` and passed after it; both are in `evidence/reset-link-live.log`.
- The persistence suite was verified across two runs (481 of 481 listed tests have a passing run), not one uninterrupted run. Backend source did not change after the account-status fix, so backend and Python suites were not repeated in the closure phase.
- Expired-artifact download refusal was probed on the disposable stack by temporarily setting one artifact's expiry in the past and restoring it.

## Environment

- The Mapbox public token lives only in the git-ignored `public/config.local.json`. Angular copies `public/` into build output, so a locally built `dist` contains it; the demo suite was run after removing that copy. It is not in the repository or the archive.
- A dev server started before `config.local.json` existed does not serve it; restart the server after adding it.
- The `bm-v3-int` API was recreated with the reset-link setting and the residential-v2 requirement catalogue. The previous `api.env` is kept beside it as `api.env.before-public-base-url`.
- The account security status fix was made after the full persistence and backend unit runs. The affected persistence classes, the Infrastructure unit suite and the live customer suites were re-run.
- `BuildMind.Jc01.Isolated` targets net9.0 and was run rolled forward to the installed .NET 10 runtime.
- The WSL machine is memory constrained (3.8 GiB). `bm-v3-int-api-1` exited once with code 139 during heavy test load earlier and was restarted; the cause was not diagnosed.
- Some screenshot tests overwrite tracked PNGs under `docs/`; see the startup notes. Captures from before the screen corrections are in `evidence/before-closure/`.
- All backend and frontend changes are uncommitted. Nothing was pushed, merged or deployed.
