# Three.js asset and licence register

| Item | Version | Licence | Use | Shipped to |
| --- | --- | --- | --- | --- |
| three | 0.187.0 | MIT | WebGL renderer, geometry, materials | Home Page lazy chunk only |
| three/examples/jsm/lines (Line2, LineMaterial, LineSegments2) | 0.187.0 | MIT (part of three) | Wide, progressively drawn lines | Same chunk |
| gsap + ScrollTrigger | 3.15.1 | GSAP Standard "no charge" licence (https://gsap.com/standard-license) — free, **not open source** | Scroll-linked progress | Home Page lazy chunks only |
| @types/three | 0.187.0 | MIT | Types (dev only) | Not shipped |
| House, parcel, landscaping model | — | Original procedural geometry written for BuildMind (`house-model-data.ts`) | 3D scene and SVG fallback | Home Page |
| Textures, HDR maps, GLB/GLTF models, DRACO decoder | — | **None used** | — | — |
| Fonts in canvas labels | Poppins via @fontsource/poppins 5.3.0 | SIL OFL 1.1 | Dimension and room labels | Already self-hosted |

GLTFLoader and DRACOLoader were not needed: the model is procedural, so there are no external model files to load, compress or license.

**Action for the Team Captain:** confirm that the GSAP Standard licence terms are acceptable for BuildMind. If not, GSAP can be replaced by a small native scroll-progress observer without changing the scene.

## Auth screens photograph (branch feature/auth-photo-redesign)

| File | Source | Licence | Used in |
| --- | --- | --- | --- |
| `public/assets/marketing/buildmind-villa-pexels-28915352-1600.jpg` (1600 px wide derivative, 286,560 bytes, SHA-256 `CE21CFD9A4D032B53607B743B9DB779C107ECBAF4E73682DD9B66370F22733ED`) of the original `buildmind-villa-pexels-28915352.jpg` (819,429 bytes, kept) | Vero Benedini, [Pexels photo 28915352](https://www.pexels.com/photo/luxury-villa-with-pool-in-tropical-setting-28915352/) (source URL as recorded in `docs/cinematic-v2/ASSET-LICENSE-REGISTER.md`) | Pexels License | `AuthLayout` (`src/app/layouts/auth-layout/auth-layout.ts`): left panel on desktop and a short strip above the form on smaller screens. The original file is still used by the public home hero. |

## Land location map (branch feature/land-location-mapbox)

| Item | Version | Licence | Use | Shipped to |
| --- | --- | --- | --- | --- |
| mapbox-gl (JS + `dist/mapbox-gl.css`) | 3.36.0 (exact) | Mapbox Terms of Service ("SEE LICENSE IN LICENSE.txt") — **not open source**; use requires a Mapbox account and is billed per map load above the free tier | Satellite map with one draggable pin on the land page | Lazy chunk, fetched only when the land page shows a map; the CSS is copied to `vendor/mapbox/` and linked on first use |
| Mapbox Search Box API | v1 (suggest + retrieve) | Mapbox Terms of Service | Finding an area by name. Results only move the map and are never saved (temporary use) | Network calls from the browser with the public token only |

**Rules:** only a public, URL-restricted `pk.` token in `public/config.json` at deploy time — never an `sk.` token, never committed. The saved land location is the customer's own pin (`source: UserSelected`, never verified), so no permanent geocoding is stored.

**Action for the Team Captain:** confirm the Mapbox terms and the free-tier limits (map loads and temporary search requests per month) are acceptable, and set a URL restriction on the production token.

## Customer studio photographs (branch feat/premium-customer-experience-v3)

Three WebP crops of the same Pexels photograph already registered above (`public/assets/marketing/buildmind-villa-pexels-28915352.jpg`, Vero Benedini, Pexels License). No new source images.

| File | Crop of the 2400 × 1601 original (left, top, right, bottom) → size | Bytes | SHA-256 | Used by |
| --- | --- | --- | --- | --- |
| `public/assets/studio/villa-wide.webp` | 0, 90, 2400, 940 → 1600 × 567 | 190,648 | `d2f8a8b87e55f61efdca79bf3e055153f24b1be35d00dd72faab92456490044f` | Overview hero, project studio header |
| `public/assets/studio/villa-card.webp` | 420, 120, 2160, 1208 → 960 × 600 | 109,270 | `a7b4249b0b3a333111f02f6dc381a3c19e0ef3a55a1323678dca44e462da1bee` | Project cards, sidebar project tile |
| `public/assets/studio/villa-portrait.webp` | 1050, 0, 2250, 1601 → 720 × 960 | 113,984 | `668c25ad46468865f805e297ed1d0a81338594156522831a13a3a7880fa83475` | Create project panel, sidebar footer |

Every use is marked as an illustrative photo ("Illustrative photo" on project cards, a note on the overview). It is never presented as the customer's generated design.
