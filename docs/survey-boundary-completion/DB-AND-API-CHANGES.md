# Database and API changes

## Database (additive only)

- Migration `20261206053633_AddSurveyBoundaryDrafts`: creates the survey boundary draft table (versioned drafts; discard keeps the row). No existing table is altered or dropped. Created create-only.
- Earlier additive migration `20261206021221_AddSurveyIntelligenceLocationAndFieldReviews` (location results, field reviews).
- Applied to the disposable database (`bm-v3-priv`) and, with your approval on 2026-12-06 after a verified backup, to `bm-v3-int`. See FINAL-EVIDENCE-REPORT.md section 6.
- Reprocess needs no schema change (it creates a new survey record).

### Procedure that was followed on `bm-v3-int`
1. Take a verified backup (mysqldump of the whole schema), check the file is non-empty and restorable into a scratch container.
2. Apply the single pending migration through the stack's own `tools/portable/migrate.sh` (migrator image `v3-draft`), then recreate the api and python-services containers on the `v3-draft` images.
3. Verify the table exists and existing row counts are unchanged; restart the API.
4. Rollback: restore from the backup (the migration's `Down` also drops only the new table).

## API (additive)

- Draft: get, save (version-checked), discard for a survey boundary draft, under the existing planning endpoints (`SurveyIntelligenceEndpointModule`).
- Reprocess survey: creates a new survey from the stored original; original untouched; duplicates prevented.
- Location check: two new outcome values (`APPROXIMATE_CONSISTENT`, `GEOCODING_UNAVAILABLE`) added to the compute-client allow-list.
- No role or authorization changes. Ownership checks reuse the existing planning access service.
