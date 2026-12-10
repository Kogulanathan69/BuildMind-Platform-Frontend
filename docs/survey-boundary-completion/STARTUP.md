# Startup

Frontend: `npm ci` then `npx ng serve --host 127.0.0.1 --port 4310`. Point `public/config.json` `api.mainBaseUrl` at the API.

Your stack (`bm-v3-int`, API 5382) now runs the `v3-draft` images with the draft table migrated; Save draft and Resume work there. Rollback images: `buildmind-api:v3-int-pre-draft`, `v3-survey` tags; database backups in `~/.local/share/buildmind-backups/`.

Disposable verification stack (`bm-v3-priv`, API 5482, image tag `v3-survey`, migrated): the disposable API rate-limits sign-in (429); restart it and wait about 45–50 s before a scripted run.

Tests (run one at a time; WSL has about 3.9 GiB RAM): `npm run verify`; `pytest` in `python-services`; `dotnet test` on the Application and Infrastructure projects.
