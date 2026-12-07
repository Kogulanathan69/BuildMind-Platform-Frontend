# Live geocoding authorization (NOT activated)

You answered "Not now". The port is disabled; only a mock is used. To activate, all of these must be agreed first:

- API: Google Geocoding API (reverse geocoding), server side only.
- Billing: pay-per-request under the project's Google Cloud billing; confirm current SKU price before enabling.
- Key: a separate server-side key restricted to the Geocoding API and to the server's IP; never in the frontend or repo.
- Cost control: daily request budget enforced in code (`BM_GEOCODING_DAILY_BUDGET`); requires `BM_GEOCODING_PROVIDER=google` plus the key.
- Data sent: one coordinate pair only. No survey content, name or document leaves the system.
- Retention (per Google terms as understood): place_id may be kept; latitude/longitude cache limited to about 30 days. Verify against current terms.
- Attribution: required when results are displayed.
- Mixing with Mapbox-derived data: unconfirmed; not mixed.
- The pin is never moved by the result.
