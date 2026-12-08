# Git working-tree audit — 2026-12-07

Branch `feature/regulation-driven-architectural-v3-ui`. Nothing here has been committed, pushed, stashed, reset, cleaned or deleted.
The full per-file list (status, category, proposed commit group, size) is `working-tree-inventory-2026-12-07.csv` in this folder.

## Counts

`git status` reported 206 modified files and 373 untracked entries. Most untracked entries are folders; expanded to files the tree is
**213 modified + 1,572 untracked = 1,785 files** (this includes the two files in this folder and later edits).

| Category                      | Modified | Untracked | Notes                                                                                                  |
| ----------------------------- | -------: | --------: | ------------------------------------------------------------------------------------------------------ |
| Production source code        |      154 |        40 | `src/**`, `public/**` (excluding config)                                                               |
| Test files                    |       40 |        41 | `*.spec.ts`, `e2e/**`, plan fixtures                                                                   |
| Configuration / tooling       |        5 |         1 | `.gitignore`, `.prettierrc`, `angular.json`, `playwright.config.ts`, `public/config.json`, tool script |
| Documentation                 |        0 |        27 | markdown under `docs/` and repo root                                                                   |
| Generated artifacts / caches  |       14 |     1,462 | `.angular/` (incl. a source backup), `.impeccable/`, source archives, evidence screenshots and logs    |
| Potentially sensitive / stray |        0 |         1 | the file named `0` (see below)                                                                         |

"Unrelated previous changes" are earlier-session work still uncommitted on this branch (admin, architect, staff, auth, layouts, mock auth,
survey, GIS). They are grouped separately below rather than mixed with this task's files. 66 of the modified files are in
admin/architect/staff/auth/layouts; they are real content changes, not only line endings (`git diff --ignore-cr-at-eol` gives the same size).

## Sensitive-file review

- Pattern scan over every text file for provider-token and private-key shapes (`AIza…`, `pk.eyJ…`, `sk.eyJ…`, PEM private keys, GitHub and Slack tokens): **no hits**.
- Test constants named `PASSWORD`/`DEMO_PASSWORD` exist in `mock-auth.ts` and several e2e/spec files; they are demo/test values that were already part of the project's mock mode. Not copied here.
- `public/config.json` (tracked) now contains `api.mainBaseUrl = http://127.0.0.1:5382`, longer timeout and `upperFloors: true`. This points the shipped config at the local integration stack. **Do not commit as is** (hold, or commit only the intentional feature-flag changes after your decision). `map.publicToken` is empty.
- `.gitignore` additions (`/public/config.local.json`, `*.local.json`, `*.local.html`) are protective and safe to commit.
- `tools/set-map-provider.ps1` reads a key from a hidden prompt and writes only to the git-ignored `public/config.local.json`; no secret is stored in the script.
- `docs/application-completion/evidence/final-persistence-regression.log` contains the word `token` in a test about a wrong token; no credential value found.

### The untracked file named `0`

Repo root, 39 bytes, created 2026-12-06 21:06. It holds two lines: the names of two environment variables
(`BM_ADMIN_EMAIL`, `BM_ADMIN_PASSWORD`) each followed by a number. The numbers are character lengths (19 and 10), not values. No credential is
stored. It looks like the leftover output of an earlier shell command that redirected to a file called `0`. Recommendation: do not commit it;
delete it only with your approval.

## Scoped commit plan (proposal, nothing executed)

Rule: stage with explicit pathspecs from the CSV, one group at a time (`git add -- <paths>`). Never `git add .` or `git add -A`.
Review each group with `git diff --cached --stat` before committing.

| #   | Commit (suggested message)                                                          | Modified | New | Notes                                                                                             |
| --- | ----------------------------------------------------------------------------------- | -------: | --: | ------------------------------------------------------------------------------------------------- |
| 1   | `chore: formatting config, ignore local config files, e2e project settings`         |        4 |   1 | `.gitignore`, `.prettierrc`, `angular.json`, `playwright.config.ts`, `tools/set-map-provider.ps1` |
| 2   | `feat(requirements): lock requirements to land capacity`                            |        4 |   4 | requirements page, `requirement-fit`, spec, `docs/requirements-capacity-locking.md`               |
| 3   | `fix(plans): open generated layout in manual editor, floor tabs, export road edge`  |       24 |   9 | `customer/plans/**`, `shared/plan/**`, new seed/export-roles files and their specs                |
| 4   | `feat(land): provider-independent GIS and runtime config`                           |       18 |  10 | `core/gis`, `core/config`, `customer/land`                                                        |
| 5   | `feat(survey): survey intelligence and boundary editor`                             |        7 |  36 | mostly new files                                                                                  |
| 6   | `feat(customer): generation, review, projects, API client updates`                  |       63 |  17 | review separately: large                                                                          |
| 7   | `feat(portals): admin, architect, staff, auth, layouts, mock auth`                  |       71 |   8 | earlier work, unrelated to this task                                                              |
| 8   | `test(e2e): live suites and fixtures`                                               |        7 |  10 | includes the lint/format-only edits made in this round                                            |
| 9   | `docs: status, limitations and audit notes`                                         |        0 |  14 | markdown only                                                                                     |
| —   | **Decide**: evidence screenshots and logs under `docs/**/evidence` and images       |       14 | 701 | large binary churn; suggest committing a small curated set, or keeping out of git                 |
| —   | **Exclude**: `.angular/`, `.impeccable/`, `*.zip`, `*.tar.gz`, `public/media/`, `0` |        0 | 762 | add `.angular/` to `.gitignore` (only `.angular/cache` is ignored today)                          |
| —   | **Hold**: `public/config.json`                                                      |        1 |   0 | environment-specific change, see above                                                            |

Backend repository (WSL `~/bm-v3-int/backend`) is separate and has its own uncommitted changes; this round changed exactly one file there:
`src/BuildMind.API/Endpoints/Planning/PlanningEndpointModule.cs` (notice constant and class comment, authorised).
