# Customer Experience V3.1: AI assistant capability matrix and backend integration gaps

Status: frontend branch `feat/premium-customer-experience-v3`. Backend inspected read-only at BuildMind-Platform `develop` `0cb1a84`. Nothing in this document is an existing API unless it says "exists".

## 1. AI capability matrix (backend, as inspected)

| Endpoint | Exists | Purpose | Request → response | Auth | Fit for the global assistant |
| --- | --- | --- | --- | --- | --- |
| `POST /api/v1/regulations/assistant` | Yes, **feature-flagged** (`AddRegulationRetrievalFeature`: needs its Enabled flag, authentication and the internal RAG service). It returns 404 when disabled. | BuildMind product help and Sri Lankan regulation evidence. Intent classification (greeting, product question, regulation query, out of scope, unsupported scope); OpenAI is used for classification when configured. | `{ question, jurisdiction?, documentIds?, maxResults? }` → `{ contractVersion, status, answer, citations[], warnings[], groundedOnly, legalStatusVerified (always false), answerGenerated, disclaimer }` | `RequireAuthorization` and the expensive-operation limit (429) | **Used.** It is the only conversational endpoint. Only the question text is sent. |
| `POST /api/v1/regulations/retrieve` | Yes, same flag | Cited passages, with no answer | `{ query, … }` → `{ passages[], … }` | Same | Not used by the chat. It returns evidence rather than an answer. |
| `POST /api/v1/projects/{id}/plans/{planId}/ai-edit/proposals` | Yes | Proposes a geometry edit for one plan | plan command proposal | Owner and the expensive-operation limit | **Not suitable.** It is a plan mutation proposal, so chat messages are never routed to it. It stays in the design studio. |
| Conversation history | No | — | — | — | **Missing.** The chat is stateless and kept only in memory for the signed-in session. |
| Streaming responses | No | — | — | — | **Missing.** The panel shows a waiting state. |
| Project-aware context | No | — | — | — | **Missing.** The endpoint accepts no project id, so the assistant gets no project data. |
| Usage and credit metering for chat | Only the expensive-operation concurrency limit | — | — | — | **Partial.** 429 is shown as "Too many questions at once" with a manual retry. |

## 2. What the frontend does

- **Global UI:** done. The launcher and panel are mounted once in `CustomerShell`, so they appear on every `/app` page and never on public pages.
- **Contextual local help:** done. Each screen has a guide written by BuildMind and labelled "Not an AI answer", plus route-specific suggested questions.
- **Real endpoint:** connected to `regulations/assistant`. A 404 is shown as "Live AI chat is not enabled on this BuildMind server yet", and sending is disabled. Nothing is simulated. The mock build answers 404 on purpose.
- **Retries:** after 429, 5xx, timeout or offline, the panel offers a manual **Try again**. It never retries automatically.
- **Session data:** the conversation lives only in memory and is cleared on sign-out (`AssistantStore.reset`). The store is per shell, so it is also discarded on an account switch. Nothing goes to localStorage.
- **No mutations:** the assistant cannot create, change, confirm, generate or transfer anything.

## 3. Proposed backend work for the assistant (proposals, not existing APIs)

| # | Responsibility | Proposed contract | Acceptance tests |
| --- | --- | --- | --- |
| A1 | Enable `regulations/assistant` in the customer environment | Configuration only (Enabled and RAG flags) | An authenticated `POST` returns 200 with `legalStatusVerified=false`; an anonymous one returns 401; 429 under load |
| A2 | Optional project context | Add `projectId?` to `AssistantQuestionHttpRequest`. The server checks ownership and reads only a stage summary. | Another customer's project → 404; no geometry or personal data in the provider prompt (log review) |
| A3 | Conversation persistence (optional) | `POST /assistant/conversations`, `GET …/{id}/messages`, retention limit | Cleared on account deletion; owner-scoped |
| A4 | Streaming (optional) | SSE `…/assistant/stream` | Can be cancelled; the same disclaimers are kept |

## 4. Land location and boundary findings

| Item | Finding |
| --- | --- |
| Location persistence | **Exists only with a boundary.** `PUT /projects/{id}/land` requires an exterior or a georeference, and `location` is part of that request. There is no endpoint that saves a location by itself. |
| What the frontend does | The confirmed pin is kept in memory for that visit and saved with the first boundary in the same PUT. The UI says "Kept for this visit … saved together with your boundary". Nothing is faked and nothing goes to localStorage. |
| Proposed L1 | `PUT /projects/{id}/land/location` to save `LandLocationHttpInput` before any boundary exists. Acceptance tests: the pin survives a reload with no boundary; `GeocodingProvider` source → 422; verification fields → 422. |
| Map-drawn boundary | **Supported by the backend.** `POST land/transform-preview` and `PUT land` with `georeference { sourceCrs: "EPSG:4326", sourceExterior: [{x: lng, y: lat}] }`. Python `land_frame.py` auto-selects EPSG:5235 inside Sri Lanka (`always_xy`). The frontend previews on the server before saving and labels the result an approximate planning boundary. |
| Confirm drops the location | **Fixed in the frontend.** `POST land/confirm` creates a new revision from the request, and the old body sent no `location` or `reportedArea`. Both are now carried over. |
| Boundary edits dropped the location | **Fixed.** Boundary saves now carry `surveyId`, `reportedArea` and `location`. |
| Mock `land/edges` 404 | **Fixed.** The mock now serves `land/edges`, `land/validate`, `land/confirm` and `land/transform-preview`. Its demo projection is a mock-only flat approximation; the live backend uses PROJ. |

## 5. Lifecycle mapping (presentation only)

| Stage | Done when |
| --- | --- |
| 1. Create | The project exists |
| 2. Locate | The land has a location; without land data, LAND_CONFIRMED counts |
| 3. Boundary | A land revision exists; without land data, LAND_CONFIRMED counts |
| 4. Confirm | LAND_CONFIRMED |
| 5. Requirements | REQUIREMENTS_COMPLETED (shown as "available now" early, because the backend has no land prerequisite for saving requirements) |
| 6. Generate | PLAN_GENERATED |
| 7. Compare, select and customise | PLAN_SELECTED and PLAN_CONFIRMED |
| 8. Regulation evidence and reports | REPORT_READY |
| 9. Architect review | ARCHITECT_REVIEW_REQUESTED, always optional |

Backend codes are never changed, and no percentages are shown.
