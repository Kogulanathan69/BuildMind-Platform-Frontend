# Regulation integration status (read-only inspection, 2026-12-06)

Scope: why land feasibility, requirement checks and layouts report `synthetic-captain-v1`, and what would connect the
real corpus. Nothing was activated, extracted, approved or changed. STEP 8B / G06 remain on hold.

## What exists
- **Real corpus, staged and hash-pinned** (`~/bm-captain/rag-corpus`, read-only files, `STAGING-RECEIPT.json`):
  UDA Gazette 2235/54 (2021, 155 pp), Maharagama Development Plan (568 pp), City of Colombo Development Plan 2022-2031
  (462 pp), with a ~50 MB lexical (BM25) index. All three carry `legal_status = not_verified`; amendments unchecked.
- **Retrieval** returns cited passages only (document id, page, offsets, excerpt); `legalStatusVerified=false`.
- **Extraction pipeline** (`rag-service/regulation_extraction`): always emits PENDING, unverified, inactive candidates.
- **Tables**: `regulation_extraction_jobs`, `regulation_rule_candidates`, `regulation_rule_versions`,
  `regulation_rule_publication_events`, `regulatory_constraint_sets`.

## What the integration stack (`bm-v3-int`) actually holds
| Item | State |
|---|---|
| RAG corpus mount (`~/.local/share/buildmind-v3-int/corpus`) | empty; `BUILDMIND_RAG_CORPUS_ROOT/MANIFEST/INDEX` are `""` in `deploy/portable/compose.yml`, so rag health is Degraded and retrieval fails closed |
| Extraction jobs / rule candidates | 0 / 0 (extraction never run here) |
| `regulation_rule_versions` | 7 rows, all `SYN-*`, `synthetic=1`, reviewer `synthetic-reviewer`, jurisdiction `SYNTH-AUTHORITY-1` |
| `regulatory_constraint_sets` (reviewed constraints) | 0 |
| Generation policy in use | `generation-policy.residential-v2.json`: `evidenceMode=synthetic-fixture`, `syntheticSetbackM=1.0`, `syntheticRuleSetVersion=synthetic-captain-v1` |

## Root cause of `synthetic-captain-v1`
1. The stack is configured with the synthetic-fixture generation policy, which stamps `synthetic-captain-v1` and a 1 m
   setback onto every feasibility and layout result.
2. The only published rules are synthetic. No real rule has ever been extracted, reviewed or approved in this database.
3. The alternative mode (`generation-policy.rag.json`, `evidenceMode=rag-constraints`) exists and fails closed: it needs
   a running, activated RAG corpus **and** reviewed rows in `regulatory_constraint_sets`. Neither exists.

No approved real rule exists, so there is nothing to wire into setbacks, coverage, height/floors, road access, per-selection
validation, layout generation or the Regulation Evidence / AI Agent answers yet. The consumers are already in place and read
whatever rule set is published (the frontend now also refuses to call a synthetic rule set "reviewed").

## Steps that need separate authorization
1. **Activate the staged corpus in the int stack** (STEP 8B scope): mount `~/bm-captain/rag-corpus` read-only at `/corpus`
   and set `BUILDMIND_RAG_CORPUS_ROOT=/corpus`, `BUILDMIND_RAG_MANIFEST=/corpus/approved_corpus_manifest.json`,
   `BUILDMIND_RAG_INDEX=/corpus/multi_document_index.json` (as `deploy/captain/rag.Dockerfile` already defaults).
2. **Run the existing extraction CLI** against the activated corpus to create PENDING candidates (no approval).
3. **Human review (G06)**: a named reviewer approves or rejects each candidate with page/clause evidence; only approved
   rules are published and only then written to `regulatory_constraint_sets`.
4. Switch the stack to the `rag-constraints` policy. Until then results must keep saying the setbacks are synthetic.

Open point: Colombo and Maharagama plans can conflict; the system surfaces this and never resolves it automatically.

## Update 2026-12-06 (authorized STEP 8B activation, local int stack only)
- Checkpoint taken; RAG internal token rotated (not printed); corpus `~/bm-captain/rag-corpus` mounted at `/corpus`,
  rag-service healthy, 3 approved documents hash-verified.
- Offline extraction produced **40 PENDING candidates** (Gazette 13, Maharagama 9, Colombo 18; 17 conflicts). None verified,
  none approved, none published. G06 human review is still mandatory.
- Ingesting the jobs through the Admin API and the Admin/Staff review check need an admin sign-in; no admin was created
  (a direct database role grant was refused and not worked around).
- Until a reviewer approves applicable rules, results keep saying the setbacks are synthetic (`synthetic-captain-v1`).
- Survey editor: reported-vs-calculated area differing by more than 5% now requires an explicit review tick before the
  boundary can be confirmed. Road frontage carry-over works by geometry; the land page numbers edges from a different
  start corner than the survey editor (survey Side 1, 30.00 m, is land E4).
- The `Could not load 'onion'` console message comes from Google's Maps script (not application code).
- Old `*.pre-rotation` secret copies in `~/.local/share/buildmind-v3-int/secrets` still hold the exposed token: delete them.

## Update 2026-12-06 (late): live integration verified in the local V3 database
- Dedicated review admin and a review staff account created through the supported API paths (credentials only in the
  local secrets folder, never printed). One existing admin password was reset by operator authorization.
- Extraction was run through the Admin API (the API now accepts the extra informational fields the real corpus emits):
  40 candidates stored as PENDING_REVIEW (none verified, none active, none published); 17 conflicts presented
  (13 Colombo, 1 Maharagama, 3 Gazette). Several candidates are plainly wrong table readings (for example a rear
  setback of "7680 percent"); a reviewer must reject them.
- Admin (job and candidate screens) and Staff (read-only list) review verified in a real browser; Staff cannot verify (403).
- Retrieval and AI Agent return cited passages (document, page, offsets); a Jaffna search returns
  INSUFFICIENT_JURISDICTION_EVIDENCE; off-topic searches return NO_MATCHING_EVIDENCE.
- Regulation Evidence page now has a live source search and no longer says retrieval is disabled.
- Rules still in force for layouts and feasibility remain the labelled synthetic ones until a reviewer approves real rules.
- The old `*.pre-rotation` secret copies were destroyed after the new token was verified.

## Update 2026-12-06 (final): remaining tasks
- AI Agent planning area now follows the open project's saved land location (Colombo and Maharagama map to the corpus
  labels; any other place such as Jaffna is passed as typed, so the server answers that the approved documents do not
  cover it). A typed planning area overrides it; screens outside a project use none.
- Candidate validation (advisory, nothing approved or rejected): `docs/regulation-review/candidate-validation-and-conflicts.md`
  plus `candidates-validation.csv` and `conflicts-review.csv`. Of 40 candidates 15 are flagged as extraction errors
  (wrong unit for the rule type, implausible values, value not in the quoted text) and 25 need a human to confirm.
  All 17 conflicts are listed and remain unresolved.
- Architect review verified end to end in a browser: customer confirms a revision, generates the drawing package,
  submits a review with consent; the architect sees the package, adds a requested change and closes it; the customer sees
  the result. The older "report sharing" request is not available (it needs a policy version the backend does not expose).
- Google Maps `Could not load 'onion'`: Google's script is reachable from this machine but slow (5 to 9 s per request) and
  sometimes closes the connection (`ERR_CONNECTION_CLOSED`); the lazily loaded sub-module then fails. No application
  defect was found.

## Survey boundary: estimated scale calibration

- The boundary editor now suggests a scale from the confirmed reported area and the traced polygon, cross-checked against the stated ratio (for example 1:500). Without a confirmed area, only the stated ratio is offered, as low confidence.
- "Use suggested scale" stores the estimate in the saved draft as a reference with an `estimated:` id (no schema change, no re-upload). Any distance the customer confirms replaces it.
- The estimate is labelled estimated, not independently verified, and needs an extra acknowledgement before the boundary is confirmed. Dimension annotations are never assigned to sides.
- Known gap: the land API has no field for calibration provenance, so the estimated status is recorded in the draft and the confirmation only, not on the land revision.
