# Google Maps provider (local development only, Production NO-GO)

Google Maps and Mapbox are separate providers. One is active at a time, chosen by `map.provider`.

## Setup

In Google Cloud:

1. Enable **Maps JavaScript API** and **Places API (New)** and allow both on the browser key.
2. Restrict the key to the site, locally `http://127.0.0.1:4310/*`.
3. Create a Map ID of type **JavaScript** (the draggable pin needs one).

On the machine:

```powershell
powershell -ExecutionPolicy Bypass -File tools\set-map-provider.ps1 -Provider google
```

The key is typed at a hidden prompt and saved to the git-ignored `public/config.local.json`. The Mapbox token stays in the file. `-Provider mapbox` switches back. Reload the page after switching.

Production and mock builds no longer copy `*.local.*` files from `public/`. A deployment must supply its own `config.local.json` or equivalent runtime configuration.

## What Google mode does

| Function | Google mode |
| --- | --- |
| Place search limited to Sri Lanka | yes, with "Google Maps" attribution |
| Satellite (with labels) and street map | yes |
| Pin by click, drag, current location or typed coordinates | yes |
| Save location, reload | yes, same API as before |
| Draw boundary on the map | disabled: Google's terms do not allow tracing from its maps |
| Upload survey, enter measurements, advanced coordinates | unchanged |

A search result only moves the map. The Google place name is not copied into the area name.

## Live check

`e2e/google-maps-live.spec.ts` runs only with `BUILDMIND_E2E_GOOGLE=1` plus the live customer variables (see `docs/application-completion/STARTUP-2026-12-05.md`), on `--project=desktop-1280 --workers=1`. It makes billed requests: two map loads, one autocomplete request and one place lookup per run. Screenshots from the passing run of 2026-12-06 are in `evidence/`.

## Limitations

- Without a Map ID the map is not shown; typed coordinates and search still work.
- The saved land record does not record which map vendor was used. A pin placed on Google would also be shown on Mapbox after switching providers; whether Google's terms permit that for a customer-placed pin has not been reviewed.
- The Admin System Health page still describes Google Maps as on hold.
- Address lookup from coordinates (geocoding) is not implemented; no screen uses it.
- Mapbox satellite imagery is still refused (429) by the Mapbox account.
- Only `127.0.0.1:4310` was verified. Another host needs its own key restriction entry.
- Google quotas, budget alerts and key restrictions are managed in Google Cloud and were not inspected.
