# Customer Side — frontend status

Scope: authentication and e-mail OTP, session persistence, survey processing, land intelligence, requirements, floor plan
generation, Design Studio, AI plan editing, the global assistant, voice, Viva Presentation, 3D view, Gallery, Reports,
drawing exports and regulation answers. Admin and Staff development is on hold. STEP 8B is on hold. Nothing here is a
production deployment.

## Running against a local backend

`public/config.json` is committed as a template. Set `api.mainBaseUrl` in your local copy (the development API uses
`http://127.0.0.1:5382`) and do not commit that change. The matching backend branch is
`feature/regulation-driven-architectural-v3` in `Kogulanathan69/BuildMind-Platform`.

## Checks on the committed tree (2026-12-08)

| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `npm test -- --watch=false` | Pass: 1377 tests in 140 files |
| `npm run build` | Pass with 3 budget warnings |
| `npm run check:contrast` | Pass |
| `npm run lint` | **Fails**: 1 error |
| `npm run format:check` | **Fails**: 12 files |
| `npm run check:tokens` | **Fails**: 10 raw colour values |

Playwright end-to-end suites were not re-run for these commits.

## Known issues

* Lint: `land/edge-thumbnail.ts` line 58 uses a `type` where the rule wants an `interface`.
* Formatting: Prettier reports files under `customer/boundary`, `customer/land` and `customer/survey`.
* Colour tokens: raw values in `assistant-widget.css`, `design-assistant.css`, `edge-thumbnail.ts`, `land-page.css` and
  `land-page.html`.
* Build budgets: the initial bundle is 12 kB over 500 kB; `design-assistant.css` and `survey-boundary-editor.css` are over
  6 kB.

## Not verified

* Voice: a physical microphone and speakers, Tamil pronunciation, Tamil or Tanglish speech transcription, and the browser
  speech recognition fallback. The speech provider returned HTTP 429 for a period on 2026-12-08.
* Exports: PDF, DXF and SVG output has not been checked in third-party CAD software or printed to scale. Two-storey gallery
  output is not verified live.
* Layout of the assistant panel at window heights around 600 px.

## Regulation limitations

Rule evidence in local projects is synthetic test data. Answers and checks are not official compliance advice. Text from
scanned sources can contain unreadable fragments, especially Sinhala.
