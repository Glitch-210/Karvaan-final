# Karvaan MapLibre Integration & Setup Guide

Karvaan uses **MapLibre GL JS** (`maplibre-gl`) on the web and **MapLibre Native** patterns on iOS/Android, powered exclusively by OpenStreetMap-based data (no Google Maps, no Mapbox, and no direct `tile.openstreetmap.org` usage in production).

---

## 1. Config-Driven Tile Provider (`MAP_STYLE_URL`)

All tile providers are configured via server environment variables in `.env` (see `.env.example`) so you can switch providers with **zero code changes**:

| Variable | Purpose | Default / Example |
| :--- | :--- | :--- |
| `MAP_STYLE_URL` | Primary Light style JSON URL | `https://api.maptiler.com/maps/streets-v2/style.json?key=YOUR_KEY` |
| `MAP_DARK_STYLE_URL` | Optional Dark style JSON URL | `https://api.maptiler.com/maps/streets-v2-dark/style.json?key=YOUR_KEY` |
| `MAPTILER_API_KEY` | Server-side MapTiler credential | Kept out of client bundle via `/api/map/proxy` |
| `ORS_API_KEY` | OpenRouteService directions key | Used by `POST /api/routes` |
| `PHOTON_BASE_URL` | Geocoding autocomplete endpoint | Defaults to hosted Photon instance via `GET /api/geocode` |

### Switching to Self-Hosted Vector Tiles (Protomaps / OpenMapTiles)

1. Host your `.pmtiles` archive or OpenMapTiles tile server on Cloudflare R2, S3, or Nginx.
2. Update `MAP_STYLE_URL` (and optionally `MAP_DARK_STYLE_URL`) to point at your hosted `style.json`.
3. Karvaan automatically applies its warm paper palette (`karvaan-paper-light`) and dark nocturne palette (`karvaan-nocturne-dark`) via `/src/config/mapStyles.ts`, and falls back to the bundled minimal offline style (`"Map limited"`) if external tiles are unreachable.

### Locking Down API Keys Before Production

- **MapTiler Cloud Dashboard**: Restrict `MAPTILER_API_KEY` by **HTTP Referer / Allowed Origins** (web) and **Bundle ID / Package Name** (iOS/Android).
- **OpenRouteService**: Restrict `ORS_API_KEY` and enforce server-side rate limiting on `POST /api/routes`.
- **Never commit `.env` or real keys** into source control.

---

## 2. Offline Maps & Retention Policy

- **Web**: Uses browser **Cache API** (`karvaan-offline-tiles-v1`) + **IndexedDB** (`karvaan_offline_packs_db`) for trip bounding boxes (+ 3 km buffer, zooms 10–16).
- **Important**: Ensure your configured `MAP_STYLE_URL` provider allows offline tile caching (e.g., paid MapTiler plan or self-hosted Protomaps/OpenMapTiles). Never point `MAP_STYLE_URL` at `tile.openstreetmap.org`.
- Packs automatically delete **3 days after trip end** unless the traveler enables **"Keep offline map"** in the Itinerary or Profile Settings screen.

---

## 3. Native iOS & Android Widget Snapshots

Because home-screen widgets (`WidgetKit`, `ActivityKit`, `Jetpack Glance`) cannot mount live interactive WebGL/Metal map views:

- **iOS (`/native/ios/TodayHeroHandoffView.swift`)**: `KarvaanMapSnapshotProvider` uses MapLibre Native `MLNMapSnapshotter` (`MAP_STYLE_URL` from `Info.plist`) to render and disk-cache PNG previews.
- **Android (`/native/android/KarvaanGlanceWidget.kt`)**: `KarvaanMapSnapshotStore` caches bitmaps produced by MapLibre Native `MapSnapshotter` (`BuildConfig.MAP_STYLE_URL`) inside the foreground app process, then refreshes `KarvaanGlanceWidget`.

---

## 4. Legal & Licensing Checklist

Karvaan exposes required attributions inside `<TravelMap />` and **Profile → Settings → Licenses & Map Attributions**:

- **© OpenStreetMap contributors** (ODbL 1.0)
- **MapLibre GL JS / MapLibre Native** (BSD-3-Clause)
- **MapTiler / Protomaps / OpenMapTiles** (via `MAP_STYLE_URL`)
- **OpenRouteService** (Directions)
- **Photon (Komoot)** (Search autocomplete)

---

## 5. Manual & E2E QA Checklist

- [ ] **Itinerary Map**: Numbered markers (`1, 2, 3...`), category colors, visited checkmark + seal, skipped dashed outline, closed amber `!`, route casing + directional arrows, clustering at `>= 8` dense markers.
- [ ] **Two-Way Sync & Bottom Sheet**: Carousel card tap flies camera smoothly (`400–700ms`); map pin tap opens bottom sheet (name, time, hours, user travel time, Navigate, Check in) and scrolls carousel.
- [ ] **Rerouting**: Closed stop displays amber badge; 2–3 nearby alternatives render as translucent ghost pins; selecting/applying animates old-route fade-out & new-route draw-in (`~600ms`).
- [ ] **150m Arrival & Location Privacy**: Contextual permission banner; denied permission hides blue dot and shows manual Check in cleanly.
- [ ] **Tribe Picks**: `"Show tribe picks"` loads viewport-filtered picks (`N stamped here`), tip sheet, and `"+ Add to itinerary"`.
- [ ] **Offline Pack**: Size estimate + progress bar before download; offline mode shows `"Offline"` label and straight-line distance estimates.
- [ ] **Today Card & Destination Spots**: Both render lightweight static snapshots that open interactive MapLibre views on tap.
- [ ] **Passport / Stamps / Badges Untouched**: Verify Passport, Stamp check-in overlay, and milestone badges remain visually & functionally unchanged.
