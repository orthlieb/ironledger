# Campaign Maps

A map-annotation surface — upload your own map image, drop labelled icons
on a square grid overlay. Users can have many maps and switch between
them via the dialog's map picker. Lives one click behind the **Map**
button in the Expeditions tab header. **Server-backed** — everything
syncs across devices via the same infra the entity portraits already use.

## Grid model

Fractional `(x, y)` world coordinates on a square grid. Each map stores
its own aspect ratio in `settings.aspect` (measured from the background
image at upload), and `gridDimsForAspect()` derives cols × rows to hit
`~TARGET_CELL_COUNT` (200) total cells at whatever shape:

- Landscape 16:9 → 20 × 11 = 220 cells
- Portrait 2:3 → 12 × 18 = 216 cells
- Square 1:1 → 14 × 14 = 196 cells

Each cell is 1 × 1 world unit; marker positions are floats in
`[0, cols] × [0, rows]`. Zoom introduces power-of-two sub-grid octaves:
at 100% only the base grid shows; at 200% each cell splits 2×2 (0.5
spacing); at 400% it's 4×4 (0.25 spacing); etc. Placement snaps to the
deepest visible intersection at the current zoom, so users get device-
independent sub-cell precision just by zooming in.

The canvas body sets its `aspect-ratio` inline from `{cols} / {rows}`,
so cells render exactly square regardless of the source image's exact
proportions (a very slight uniform stretch on the image is invisible).

## Files

### Web (`apps/web`)

| File                                                    | Responsibility                                                                                                                                                   |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/mapConstants.ts`                                   | Grid dims from aspect, zoom-octave helpers, marker defaults, color presets, `resolveMapIcon`.                                                                    |
| `lib/mapGeometry.ts`                                    | Pure geometry: snap-to-grid, sub-grid step, grid-line offsets, major-line test, a marker's angle, the ruler's length and its distance in map units. No Svelte.   |
| `lib/mapLabel.ts`                                       | A marker label's placement at its eight positions (`labelPlacement`) and its emphasis style (`labelStyleCss`, `LABEL_SIZE_MULT`). No Svelte.                     |
| `lib/mapImage.ts`                                       | `downscaleImage(file)` — canvas-based resize + JPEG re-encode.                                                                                                   |
| `lib/mapStore.svelte.ts`                                | `$state` list + active-map cache backed by `/api/session/maps*`; switch/create/rename/delete/CRUD.                                                               |
| `lib/mapExport.ts`                                      | `importMapZip` / `buildMapZipEntries` / `parseBundledMaps` / `applyMapImport` / `populateMap` (Everything nesting + owner re-link) + `exportMapPng`.             |
| `lib/mapEntityLinks.ts`                                 | Enumerate + resolve linkable entities (community / place / journey / site); parse `"kind:id"`.                                                                   |
| `lib/generated/mapIconManifest.ts`                      | **Auto-generated** icon manifest — do not hand-edit. Rebuilt by the Vite plugin.                                                                                 |
| `scripts/build-map-icons.mjs`                           | Scans `static/map/**/*.{svg,png}` → `mapIconManifest.ts` (kebab→Title Case; SVGs fill-stripped, PNGs wrapped in `<image>`).                                      |
| `static/map/<category>/<slug>.{svg,png}`                | Icon source files. First subfolder = category; kebab-case filename = slug + display label. See "Icon formats" below.                                             |
| `lib/components/MapDialog.svelte`                       | Map picker + toolbar + SVG canvas: gestures (select, drag, pan, place, measure), keyboard, the marker card, dialog sizing, and the styles shared across the map. |
| `lib/components/map/MapToolbar.svelte`                  | The toolbar: map switcher, + Marker, Edit, ruler, zoom, layers, options, and the background file input.                                                          |
| `lib/components/map/MapMarker.svelte`                   | One marker drawn on the canvas: icon (or fallback dot), selection square, label; its styles.                                                                     |
| `lib/components/map/MapMeasure.svelte`                  | The ruler's polyline, waypoints and running distance; its styles.                                                                                                |
| `lib/components/map/MapScaleBar.svelte`                 | The scale-bar overlay at canvas pixels; its styles.                                                                                                              |
| `lib/components/map/mapViewport.svelte.ts`              | The view: zoom, pan (the canvas scroll), their save and restore per map, Ctrl/Cmd + wheel and touch pinch.                                                       |
| `lib/mapView.ts`                                        | The view's arithmetic: zoom range, zoom-to-cursor scroll, pan fraction, the SVG's fitted size, the dialog's size.                                                |
| `lib/components/MarkerPropertiesDialog.svelte`          | The marker editor (label, icon, colour, angle, style, layer, link), with its own styles.                                                                         |
| `lib/components/MapIconPicker.svelte`                   | The icon grid the marker editor opens, with its own styles.                                                                                                      |
| `lib/components/MapPilePicker.svelte`                   | The pile-up menu: the markers at a crowded point, to pick one.                                                                                                   |
| `lib/components/MapOptionsDialog.svelte`                | Name / display prefs / scale bar / danger-zone (clear + delete).                                                                                                 |
| `lib/components/MapLayersMenu.svelte`                   | The toolbar's Layers popover: show / hide, add, rename, delete marker layers, and pick the one new markers go on.                                                |
| `lib/components/MapOwnerConflictDialog.svelte`          | Everything-import prompt: Replace vs Skip when a bundled map's owner already has a map.                                                                          |
| `routes/api/session/maps/+server.ts`                    | BFF: GET (list) / POST (create).                                                                                                                                 |
| `routes/api/session/maps/entity-markers/+server.ts`     | BFF: GET cross-map `{entityId → refs}` index for entity-card back-references.                                                                                    |
| `routes/api/session/maps/[mapId]/+server.ts`            | BFF: GET (detail) / PATCH (rename+reorder) / DELETE.                                                                                                             |
| `routes/api/session/maps/[mapId]/markers/+server.ts`    | BFF: PUT markers.                                                                                                                                                |
| `routes/api/session/maps/[mapId]/settings/+server.ts`   | BFF: PUT settings.                                                                                                                                               |
| `routes/api/session/maps/[mapId]/background/+server.ts` | BFF: GET bytes (ETag) / PUT / DELETE.                                                                                                                            |
| `tests/unit/mapGeometry.test.ts`                        | Unit tests for the geometry helpers.                                                                                                                             |
| `tests/unit/mapView.test.ts`                            | Unit tests for the view arithmetic.                                                                                                                              |

### API (`apps/api`)

| File                                    | Responsibility                                                                                      |
| --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `db/migrations/0019_user_maps.sql`      | Original single-map table (superseded by 0021).                                                     |
| `db/migrations/0020_user_map_settings…` | Added `settings` JSONB to `user_maps` (superseded by 0021).                                         |
| `db/migrations/0021_maps.sql`           | `maps` table (many per user); migrates existing single map → "Regional Map"; drops `user_maps`.     |
| `services/portraitService.ts`           | Extends `PortraitKind` to include `'map'`; entity_id is now the map's uuid (was a fixed `'MAP'`).   |
| `services/userMapService.ts`            | `listMaps` / `createMap` / `getMap` / `updateMap` / `deleteMap` + markers / bg / settings mutators. |
| `services/userDataService.ts`           | `SessionState.activeMapId` — server-persisted pointer so the same map opens on every device.        |
| `routes/userData.ts`                    | `/session/maps` + `/session/maps/:mapId/*` routes replacing the old `/session/map*`.                |

## Data model

Server table `maps` (see migration 0021):

```
id                UUID        PK          DEFAULT gen_random_uuid()
user_id           UUID        NOT NULL    REFERENCES users(id) ON DELETE CASCADE
name              TEXT        NOT NULL    DEFAULT 'Untitled Map'
sort_order        INT         NOT NULL    DEFAULT 0
owner_kind        TEXT        NULL        -- Phase 3: 'community' | 'place' | 'journey' | 'site'
owner_id          TEXT        NULL        -- Phase 3: entity id this map is attached to
markers           JSONB       NOT NULL    DEFAULT '[]'
background_hash   TEXT        NULL                    -- md5 of the background bytes (portrait_blobs.hash)
settings          JSONB       NOT NULL    DEFAULT '{}'
updated_at        TIMESTAMPTZ NOT NULL    DEFAULT now()

UNIQUE (user_id, owner_kind, owner_id)   -- one map per entity per user
INDEX ON (user_id, sort_order)
```

The image bytes live in `portrait_blobs` (dedupe by md5 within a user);
the pointer + client-side reference lives on `maps.background_hash` and
the row `(user_id, 'map', <mapId>)` in `user_entity_portraits`. Each map
gets its own portrait row keyed by the map's uuid — multiple maps per
user coexist without collisions.

**Active map.** `user_data.session_state.activeMapId` holds the map the
user last opened. Server-owned so the same map opens on every device.
When it's null / missing / points at a deleted map, the client falls
back to the first map in the list, creating a fresh "My New Map" if
the user has none — but only when the map dialog is actually opened
(gated on `initMap({ createIfMissing: true })`), so opening the Export
dialog or hitting the map-export bridge on a fresh account no longer
silently creates a phantom map behind the user's back.

**Cap.** `MAX_MAPS_PER_USER = 50` — pragmatic guardrail against a
runaway loop or accidental spam. Well above any real GM's needs.

Client shape (fetched from `GET /api/session/maps/:mapId`):

```json
{
  "markers": [
    {
      "id": "e2f7…",
      "x": 3.5,
      "y": 2,
      "label": "Driftwood",
      "icon": "settlement/village",
      "color": "#22c55e",
      "type": "both"
    },
    {
      "id": "b115…",
      "x": 6.25,
      "y": 4.75,
      "label": "Blood Thorn",
      "icon": "danger/skull-crossbones",
      "color": "#ef4444",
      "entityId": "place:abc123",
      "type": "icon"
    }
  ],
  "backgroundHash": "9c1a…",
  "settings": {
    "aspect": 1.778,
    "scale": { "enabled": true, "unit": "miles", "perHex": 5, "segments": 4 }
  },
  "updatedAt": "2026-01-15T12:00:00.000Z"
}
```

- **`markers`** — flat array. Multiple markers per `(x, y)` intersection
  are permitted at the store level. UI edits the first hit; a marker
  picker is Tier 2.
- **`icon`** — canonical form is `"<category>/<slug>"` matching a manifest
  entry (see below). Legacy bare-slug values (`"settlement"`) still
  resolve via `resolveMapIcon` — first exact match, then any category
  containing that slug.
- **`type`** — `"both"` | `"label"` | `"icon"`: what the marker draws. The
  marker keeps **both** its `icon` and `label` regardless — `type` only
  gates which renders — so toggling in the editor (the Both / Label / Icon
  radios) never loses the icon or the text. Absent is the implicit
  `"both"`: show each half that has content (an empty `icon` or blank
  `label` simply doesn't draw), which is how every pre-`type` marker keeps
  behaving. `markerShowsIcon` / `markerShowsLabel` fold `type` and content
  together, and are the one source the canvas, the marker card and the
  editor share. **Import backfills a `type`** (derived from what the marker
  has) on any older marker that lacks one, and **export always writes an
  explicit `type`** — so round-tripped data is never ambiguous.
- **`color`** — optional CSS color for the icon fill. Absent = fall back
  to `DEFAULT_MARKER_COLOR`.
- **`backgroundHash`** — content hash for cache-busting. Empty string
  when no background is set. Client's `<image href>` becomes
  `/api/session/maps/{mapId}/background?v={hash}`.
- **Fractional coordinates** (`x`, `y`) — world units on the square grid.
  Floats in `[0, cols] × [0, rows]`. Zoom in for sub-cell precision.
- **`settings.aspect`** — canvas aspect ratio (width/height). Set from
  the background image's aspect on upload; drives `gridDimsForAspect`
  and the canvas body's inline `aspect-ratio`. Absent = 16:9 default.
- **`settings.scale.perHex`** — legacy key name; represents distance per
  base cell at 100% zoom. Kept for backwards compat with pre-square-grid
  data.

The old `localStorage['ironledger:map']` payloads (Tier 1 painted terrain
and Tier 1a browser-only annotation) are unconditionally removed on
first `initMap()` call. Both pre-shipped inside this branch — nobody
has real data to migrate.

**Legacy marker sweep.** On the switch from axial `(q, r)` to fractional
`(x, y)`, any existing marker rows without valid `x`/`y` numbers are
dropped at load time by `loadMapInto()` and the pruned list is persisted
back. Pre-1.0 with no external users; a lossy geometric conversion
would place them at (0, 0) and cluster in the top-left, worse than a
clean reset.

## HTTP surface

Fastify routes under `/api/v1/session/maps*`, mirrored 1:1 by SvelteKit
BFF proxies at `/api/session/maps*`:

| Method | Path                              | Behaviour                                                              |
| ------ | --------------------------------- | ---------------------------------------------------------------------- |
| GET    | `/session/maps`                   | List summaries: `{ maps: MapSummary[] }`.                              |
| GET    | `/session/maps/entity-markers`    | `{ index: { entityId → EntityMarkerRef[] } }` — cross-map back-refs.   |
| POST   | `/session/maps`                   | Create a map: body `{ name?, ownerKind?, ownerId? }`. Returns UserMap. |
| GET    | `/session/maps/:mapId`            | Full detail: `{ id, name, markers, backgroundHash, settings, … }`.     |
| PATCH  | `/session/maps/:mapId`            | Rename / reorder: body `{ name?, sortOrder? }`. Returns UserMap.       |
| DELETE | `/session/maps/:mapId`            | Delete the map + its portrait pointer.                                 |
| PUT    | `/session/maps/:mapId/markers`    | Replace markers: body `{ markers: MapMarker[] }`.                      |
| PUT    | `/session/maps/:mapId/settings`   | Replace settings: body `{ settings: {…} }`.                            |
| GET    | `/session/maps/:mapId/background` | Raw image bytes with ETag; 304 revalidation supported.                 |
| PUT    | `/session/maps/:mapId/background` | Upload a fresh image: body `{ dataUrl }`. Returns `{ hash }`.          |
| DELETE | `/session/maps/:mapId/background` | Clear the background image + null the pointer.                         |

All routes require authentication (`authenticate` preHandler) and run
inside `withUserContext` so RLS confines each user to their own rows.

The active-map pointer is stored in `SessionState` and updated via the
existing `PATCH /session/state` route — no dedicated endpoint.

## Marker icons

Icons are file-driven. Drop SVGs into
`apps/web/static/map/<category>/<slug>.svg` and they show up in the
picker automatically:

- **Category** — the first subfolder segment. Files at the top level
  fall into an implicit `misc` bucket.
- **Slug** — the filename without extension. Kebab-case is expected
  (`hanging-spider`).
- **Display label** — auto-generated Title Case from the slug
  (`hanging-spider` → `Hanging Spider`).
- **Category label** — Title Case of the folder name.
- **Colorability** — during manifest generation the SVG's inner content
  is stripped of hardcoded `fill="…"` / `style="fill:…"` so the wrapper
  `<g fill={color}>` at render time controls the color. `fill="none"`
  is preserved so outline-only paths stay uncoloured.

### Icon formats — SVG, PNG and layered SVG

Three source formats are supported, all keyed the same way and rendered
through the same `<svg viewBox={ic.viewBox}>…{@html ic.inner}</svg>`
marker path:

- **SVG** (the default) — inner markup is inlined and fill-stripped, so
  the marker's chosen `color` paints the glyph. Best for simple,
  recolorable symbols.
- **PNG** (raster, e.g. the hand-drawn [Caeora](https://www.patreon.com/c/caeora/home)
  settlement icons) — wrapped at build time in an
  `<image href="/map/<category>/<slug>.png" …>` that references the
  served static file (**not** base64, so the manifest stays tiny and the
  browser lazy-loads each PNG only when drawn). `viewBox` is the raw
  pixel box; the render site's `preserveAspectRatio="xMidYMid meet"`
  fits non-square art into the square marker slot undistorted. These
  particular icons are **black line-art on transparent backgrounds**, so
  they still respond to the per-marker colour: `mapGlyphInner()`
  (mapConstants) tints them with an SVG `<filter>` that floods the marker
  colour and keeps only the source alpha (`feComposite … operator="in"`),
  which recolours the ink strokes while leaving the transparent interiors
  transparent — the hand-drawn detail survives. On the map canvas a white
  halo (dilated-alpha flood) is laid behind for legibility, matching the
  vector icons' `stroke` halo. At the default marker colour (black) a
  black-ink icon tints black — i.e. looks exactly as drawn.

- **Layered SVG** (the generated settlement kit) — multi-colour art with
  one `<path data-role="…">` per colour role (`sil`, `wall`,
  `wall-shade`, `wood`, `earth`, `water`, `roof`, `roof-shade`, `flag`,
  `ink`, plus the material-wall roles `wall-stone`, `wall-hedge`,
  `wall-reef`, `wall-wood`, `wall-earth`, `wall-bone` and their `-shade`
  variants, and a `<role>-line` outline layer per face role — `wall-line`,
  `roof-line`, … — drawn in a darker shade of that colour rather than ink;
  a roof's outline follows the marker colour as the roof does) and the
  culture's palette on the root
  (`data-palette="wall:#…;roof:#…;…"`). Detected by its `data-role`
  paths. These run to tens of KB each, so they are **not inlined**: the
  manifest keeps a tight `viewBox`, the `palette` and a `src` URL, and
  `mapIconCache.ts` fetches each file the first time it's drawn (a
  `SvelteMap`, so the template re-renders when it lands; nothing is drawn
  until then). `mapGlyphInner()` recolours by role via `mapLayered.ts`:
  everything keeps the icon's palette except the **roofs, which take the
  marker colour** (the default black marker keeps the icon's own roof
  colour); the halo goes on the `sil` layer only — a thin fixed-px edge (2
  px on the map, 3 px in the previews), since the icon has its own ink
  outline. Material walls draw
  through the kit's own `<pattern>` tiles (`settlement-kit/patterns.js`,
  ids scoped per rendered icon) in fixed material colours; an icon drawn
  too small for a texture to resolve — every ordinary map marker; callers
  pass `mapGlyphInner()` the rendered size — gets flat material colours on
  its walls instead, without its line-work texture (masonry courses, barn
  planks, the line-work round ring walls); an icon whose culture has
  Texture off draws flat walls at any size. Markers draw them at the raster scale
  (`RASTER_ICON_SCALE`). The files are _generated_ — see "Settlement kit"
  below; don't hand-edit them.

When both a `<slug>.svg` and a `<slug>.png` exist in the same category,
the **PNG wins** (a dropped-in raster supersedes the old vector glyph of
that name) — how the Caeora `castle` / `house` / `hut` / `village`
replaced their prior SVGs.

### Build pipeline

`scripts/build-map-icons.mjs`:

1. Walks `static/map/` recursively (`.svg` + `.png`).
2. For each SVG, extracts `viewBox` + inner markup, strips fills. For
   each PNG, reads pixel dims from the IHDR header and emits an
   `<image>` wrapper (no image library — the header parse is inline).
3. Writes `src/lib/generated/mapIconManifest.ts` — the app's source of
   truth for `MAP_ICONS` (keyed by `"<category>/<slug>"`),
   `MAP_ICON_LIST`, and `MAP_ICON_CATEGORIES`.

The Vite plugin in `apps/web/vite.config.ts` regenerates on every
`vite dev`/`vite build` **and** on any `.svg`/`.png` change under
`static/map/` while dev is running. The generator is a no-op when the
manifest would be byte-for-byte identical, so it's cheap to re-run.
The generated file is **gitignored** (`src/lib/generated/`); the
`precheck` / `pretest` npm scripts run `build:map-icons` first so
svelte-check and tests get a fresh manifest without executing Vite.

### Extension icons

An extension can contribute map icons in `extensions/<id>/map/<folder>/
<slug>.svg`. They're indexed as category `<id>-<folder>`, labelled
"<Folder> (<Extension name>)", tagged `source: <id>`, and copied into the
git-ignored `static/map/_ext/` so they're served. The icon picker only
offers them while that extension is enabled (`isSourceEnabled`); markers
already placed with one keep rendering when it's off.

### Settlement kit (generated icons)

The generator lives in `src/lib/settlement-kit/` (`geom`, `render`,
`pieces3d`, `layouts3d`, `ruins3d`, `patterns`; `generate.js` is the one
entry point: recipe + culture → layered SVG). Its README is the reference
for the drawing model (projection, perspective, towers, wall materials)
and every culture knob. It's used three ways:

- **Baked icons** — `scripts/build-settlement-icons.mjs`
  (`npm run build:settlement-icons -w apps/web`) writes, in the layered
  format above:
  - **Core icons** in `static/map/settlement/`, in the default culture and
    Parchment palette: single buildings (houses, towers, cathedral, clock
    tower, mill, mine, lighthouse, tents, pavilion, a stone wall…),
    settlements by size and wall, and ruins. Each replaces any old
    icon of the same slug; `RETIRED` lists the old hand-drawn buildings
    the kit drops outright. `settlement/` holds nothing else: the
    hand-drawn props that used to share it now live in the categories
    they fit (bridges and the aqueduct in Travel; anvil, masonry, pickaxe,
    plow, mine wagon in Profession; barrels, coal, planks, wheat, coins in
    Supply; campfire, brazier, tavern sign, crowns in Site — the crater,
    the one raster icon, was dropped).
    The Icons tab doesn't offer the Settlement category: the Buildings and
    Settlement builder tabs draw any of it, in any culture. The baked
    files stay for markers that already use them and as recipes' plain
    fallbacks (`fallbackIcon()`). Culture-styled settlements aren't
    baked: every culture is one pick away in the builder. Output is
    checked in; re-run the script after changing the kit.

- **The Buildings tab** — the Choose Icon dialog's second tab, between
  Icons and Settlement builder (`SettlementBuilder.svelte` with
  `kind="building"`). One building — any of 31 of the kit's single
  pieces (`SETTLEMENT_BUILDINGS`, from houses and towers to the
  cathedral and a market, an L-plan house, a town hall, octagonal,
  tiered and lookout towers, a tower house and a fenced farmstead) — in
  any culture. Walls (None by
  default) puts a small ring or square wall of that type round it (in
  the chosen wall shape) — or Fence, a low open post-and-rail one; On stilts sets it on a timber-post deck (its
  terrain — a market's square — stays on the ground). (The Wall is no
  longer a building: a marker that was one keeps its plain icon, the
  baked Stone wall, which the Icons tab still offers.) The tab lays itself out to
  fit the dialog (the preview takes whatever height the knobs leave, the
  knobs go two to a row on a phone), so "Use this" is always on screen.
  Ground (None by default, or Dirt, Grass, Farmland, Sand, Rock, Snow,
  Ice, Marsh, Lava, Water: a plane under it in its own colour and
  texture, a lagoon for water — the recipe's alone; no culture sets it, nor
  its walls or their shape) and Ruined + decay (optionally burned) as below
  — a building comes down by degrees (`ruinPiece()`): its roof opens from
  a gap at 0.1 and is gone by 0.4, then the walls break off lower and
  lower to foundations at 1, so it stays recognisable well past halfway;
  drawn at its scale and standing where it stood, not zoomed in.
  The reroll varies
  the building as a settlement varies its own — pitch, sweep, ornament,
  now and then the windows or doors, a tower's height — and a mixed
  culture's builder; a few fixed pieces (tent, pavilion, mine, witch hut)
  only change when ruined.
  Recents are kept apart (`il:recentBuildings`); opening Change Icon on a
  marker with a building recipe lands here.
- **The Settlement builder** — the Choose Icon dialog's third tab
  (`SettlementBuilder.svelte`). Just the essentials: size (tier, shown
  with its population; Freeport isn't offered — a culture with a high
  `variety` makes a freeport's mix of builders), culture, walls (None by
  default) and wall
  shape (Round by default, or Square), ground (as on the Buildings tab), on stilts, harbour, ruined +
  decay (optionally burned: scorch marks and sooty walls — the buildings
  come down by degrees as on the Buildings tab, each a little either side
  of the slider, and stone outlasting timber: the church, keep and towers
  stand while the timber houses fall; the walls breached more and wider as
  it rises), and a reroll
  for the layout seed, with a large preview in the marker's colour. "Use this" stores a **recipe** on the marker (see
  below). A Recent strip keeps the last 8 recipes per browser
  (`localStorage` `il:recentSettlements`, like the colour picker's
  swatches); clicking one reuses it at once. Opening Change Icon on a
  marker that already has a recipe lands on the builder, pre-filled.
- **The playground** — `tools/settlement-playground.html`, a standalone
  page with every knob (`npm run build:settlement-playground -w
apps/web`), also hosted at
  <https://orthlieb.github.io/ironledger/settlement-playground/>. Its presets are the culture plugins, baked in at build
  time. The header's d6 rolls a culture (its knobs), and the Colours
  panel's d6 rolls a palette: the marker any hue, with an ink darkened
  from it and a flag across the colour wheel from it, the other roles
  each varied within its own range (pale walls, brown wood and earth,
  blue-grey water, a parchment halo). Shift-click either d6 for the
  default. **Import culture** loads a `cultures/<key>.json` file to tweak
  (unknown or mistyped fields are ignored), and **Export culture**
  downloads the current knobs + colours as one, keeping the imported
  culture's key.

#### Cultures

A culture is extension content: `cultures/<key>.json` in an extension
(or `apps/api/data/cultures/` for the base game) holding `{key, name,
note, design, palette}` — `design` is any subset of the kit's `Design`
knobs (`pieces3d.js`), `palette` the eight colour roles — up to 44 knobs
(23 numbers, 14 choices, 7 switches) and 8 colours in all. The full knob
reference, with defaults and ranges, is in
`src/lib/settlement-kit/README.md` → "Cultures". They're served merged at
`/catalogue/cultures` (tagged with `source`) and loaded by
`cultureStore.svelte.ts`; `recipeDesign()` migrates retired spellings on
the way in (the legacy `towerRoof: "crenel"` becomes `"none"` +
`towerCrenel: true`). The builder offers the cultures of enabled sources,
minus any an enabled extension supersedes via `supersedesCultures` in its
`extension.json` (YRT: `{"elves": "verdani"}`).

Three knobs set the overall line: `join` (sharp / round / soft joins —
soft by default; Mososi alone keeps sharp), `towerBow` (straight / concave
/ convex tower walls — concave flares at the foot and narrows as it rises)
and `wallBow` (wall tops that dip or crest between towers), the two bows
sliders from −1 (convex) to +1 (concave). Elves and Verdani swoop both
inward. `perspective` (0.5 by default) sets how strongly the receding
faces of box-like buildings converge.

Towers are body + crenellated top + cap: `towerCorbel` widens the top of
the body on a 45° slope, `towerCrenel` adds a parapet band with its own
corbel, and `towerRoof` caps it (cone, onion, dome, lancet, or none — a
bare crenellated top). `steeple` makes the church, cathedral, clock and
bell towers square or round; either takes the same cap and top. The
recipe's walls pick the material (None by default) — never the culture or
the settlement's size — and every material draws in its own
colours whatever the palette: stone grey, hedges green and brown (a
bramble pattern), coral and bone white and grey (coral as a brain-coral
maze), palisades and earth banks brown (planks, speckled dirt).

| Source | Cultures                                                           |
| ------ | ------------------------------------------------------------------ |
| base   | Ironlanders (default), Elves, Giants, Varou, Trolls                |
| delve  | Merrow, Atanya                                                     |
| yrt    | Buralia, Freeport, Mososi, Nysis, Ostrea, Verdani (replaces Elves) |
| sample | Sample Culture (dev-only reference)                                |

#### Recipe markers

A marker with a generated icon carries `settlement: {tier, culture, seed,
walls?, wallShape?, ground?, stilts?, harbor?, ruin?: {decay, burned?},
building?}` (`settlementRecipe.ts`) — `building` (a Buildings-tab key)
draws that one building, enclosed by `walls`, in place of the settlement;

a culture **key**, never the culture definition. `icon` still holds the
plain fallback (`fallbackIcon(recipe)`, e.g. `settlement/town`) for older
clients and the moment before the custom icon is drawn. At render time
`resolveMarkerIcon(m)` (`settlementIcons.svelte.ts`) looks the culture up
(following supersession; a culture that's gone draws with the default),
generates the SVG in a Web Worker (`settlementWorker.ts`), primes
`mapIconCache` under a `gen:` src and returns a synthetic layered
`MapIcon`, so it draws through exactly the path a baked layered icon
does. Generation is deterministic, so the same recipe always draws the
same icon. Picking a plain icon clears the recipe. The API schema
(`mapMarkerSchema`) and the zip importer (`cleanSettlementRecipe`) both
validate the recipe — and the API schema strips any field it doesn't
list, so a new recipe field goes there too (`ground` and `stilts` were
once lost on save that way).

#### Picker lightbox

Hovering a tile on the Icons tab shows the icon enlarged beside it
(tiles are ~48 px, too small to judge a detailed settlement). A mouse on
a device that can hover (`(hover: hover) and (pointer: fine)`) only:
iOS can fire a mouse-type enter on a tap, or on the tile that lands
under the finger as the dialog opens, and with no hover to end it the
lightbox stuck over the grid. Touch keeps tap-to-pick
(`tests/e2e/map-icon-lightbox.spec.ts`).

### Data compatibility

Marker `icon` values are strings — no compile-time enum. `resolveMapIcon`
handles both the canonical `"<category>/<slug>"` form and legacy bare
slugs. Removing an icon file only affects markers that still reference
that slug; those render a fallback dot in the marker's color instead of
crashing.

### Color

Every marker also carries an optional `color` (any CSS color).
`mapConstants.MARKER_COLOR_PRESETS` seeds the toolbar's swatch strip
(12 hues that read on both light and dark backgrounds); users can pick
any color via the native `<input type="color">` sitting next to the
strip.

## Image ingest

A background comes from the hidden `#mp-file-input` (the empty map's "Add
background image" button, or Map options → "Replace background image…") or
from an image file dragged in from the desktop and dropped on the map
(`use:dropImage` on `.mp-body`; see
[ui-components.md → Image drop targets](ui-components.md#image-drop-targets--usedropimage)).
A drop on a map with a background replaces it, as the Map options button
does. Both reach `loadBackground(file)` in `MapDialog.svelte`, which calls:

`mapImage.downscaleImage(file: File) → Promise<DownscaledImage>`:

1. Reject uploads > `MAP_IMAGE_MAX_UPLOAD_BYTES` (20 MB) up front.
2. Decode via `Image` + `URL.createObjectURL`.
3. Draw onto a `<canvas>` at max longest side `MAP_IMAGE_MAX_DIMENSION`
   (2000 px), aspect ratio preserved.
4. Re-encode via `canvas.toDataURL('image/jpeg', MAP_IMAGE_QUALITY)`
   at quality 0.85.
5. Reject the result if it exceeds `MAP_IMAGE_MAX_STORED_BYTES` (2 MB).

Result: `{ dataUrl, width, height, aspect }`. Typically 200-500 KB
JPEG bytes for a scanned paper map or generated fantasy map.
`setBackground(dataUrl, aspect)` PUTs the bytes to the server, which
computes the content hash + stores them in `portrait_blobs`, and
patches `settings.aspect` so the next render fits the canvas to the
new image shape.

## Rendering

The image is the star: it fills the whole viewBox and the grid scales
to match. Canvas body aspect-ratio matches `gridDims.cols / gridDims.rows`
so cells render exactly square with no letterbox at zoom 1.

- **viewBox = `0 0 cols rows`** (world-unit space). One SVG user unit =
  one cell wide/tall. `preserveAspectRatio="none"` — the canvas body
  already matches the viewBox aspect, so there's no letterbox to fear.
- **SVG rendered size** = `canvasPxW × zoom` × `canvasPxH × zoom`. At
  zoom 1 the SVG fills the canvas 1:1; at zoom 2 it renders internally
  at 2× and the canvas div's `overflow: auto` handles the pan.
- **Layers**, drawn in order inside the single `<svg>`:
  1. **Background `<image>`** — spans the full viewBox
     (`x=0 y=0 width=cols height=rows`) with `preserveAspectRatio="none"`
     so the image tracks the grid exactly. Any residual stretch vs the
     source image is invisible because the canvas aspect matches the
     grid.
  2. **Grid lines** — one `<line>` per major (integer) offset + one per
     minor offset revealed by the current sub-grid octave (`0` at zoom
     1, `1` at zoom 2, `2` at zoom 4, …). Every line has
     `vector-effect="non-scaling-stroke"` so strokes stay a fixed
     screen weight regardless of zoom.
  3. **Click-capture `<rect>`** — one invisible rect covering the whole
     viewBox. Its `onclick` unprojects the pointer via
     `svgEl.getScreenCTM().inverse()`, snaps to the current sub-grid
     step, and routes to `activateExisting` / `placeAt`. Markers are
     `pointer-events: none` — hits are resolved via `markersAt()` on
     the snapped point so marker-adjacent clicks still select them.
  4. **Marker icons** — `<g transform="translate({m.x}, {m.y})">`
     wraps a colored fill with `paint-order="stroke" stroke="#fff"`
     for the halo. `ICON_SIZE = 0.75` world units (three-quarters of a
     cell) — scales with zoom because icons are part of the annotation.

### Label placement

Marker labels sit at one of eight compass positions around the icon
(top / bottom / left / right and the four diagonals), governed by
`labelPlacement()` in `lib/mapLabel.ts`. Every position keys off
`dominant-baseline: alphabetic` — unambiguously `y = y` in every
browser — with a cap-height-derived offset per position so the
visible glyph edges land at the intended anchor regardless of the
label's size (sm / md / lg / xl).

- **Top / diagonals-top:** baseline at `y = −straight` → visible
  bottom of caps lands on the gap boundary (descender letters like
  `g` hang a hair below on purpose — reads as top-anchored, not as
  clipping).
- **Bottom / diagonals-bottom:** baseline at `y = +straight + capHeight`
  → visible cap top lands on the gap boundary.
- **Left / right:** `text-anchor: end` / `start` at `x = ±(straight + hExtra)`
  → label's icon-facing edge lands on the standoff (mirror of top /
  bottom), rest of the label extends outward. Baseline at
  `y = capHeight/2` so the cap-height vertical center sits on the
  icon's y-axis. (`dominant-baseline: central` would center the em
  box instead, and EB Garamond's em is asymmetric around its caps —
  sTypoAscender 1.007, sTypoDescender 0.298 — so the visible caps
  would drift ~0.03·fontSize below y=0.)

`capHeight` is a per-font constant — `EB_GARAMOND_CAP_HEIGHT = 0.65`
in the source, matching `sCapHeight / unitsPerEm` for EB Garamond.
Change the label font family and this constant needs to change with
it.

See [`docs/label-standoffs.html`](./label-standoffs.html) for a
visual reference: both mobile and desktop viewports, all eight
positions, drawn at the exact world-unit offsets `labelPlacement()`
produces. Open it in a browser (or the published copy at
<https://claude.ai/artifact/RV3MKR2mCFZYxrWjuiz6pC>) when tuning the
constants.

## Interaction

The dialog stacks two toolbars above the map canvas: a file/export
toolbar and a persistent **selection toolbar** that switches state
depending on whether a marker is selected.

- **Upload image** — file picker opens for `image/*`; downscale + PUT
  in one step. Errors show in a red banner just under the toolbar.
- **Names toggle** — global show/hide of marker labels (icons always
  render).
- **Click the map** — with placing mode armed (`+ Add`), snaps to the
  deepest visible sub-grid intersection at the current zoom and drops
  a marker there. The selection toolbar switches to its editable state:
  label input, icon button (opens picker), color input + preset strip,
  entity-link dropdown, Duplicate, Delete, Done. Every change auto-saves
  through `updateMarker()` — no Save/Cancel.
- **Drag a marker** — pointerdown on a marker + move past ~6px engages
  drag; the icon snaps live between visible sub-grid intersections so
  the drop lands exactly where the preview is. Pointerup saves via
  `updateMarker()`. Static tap still routes as click; long-press (touch)
  still forces the editor open — drag threshold and long-press timer
  race, first to fire wins.
- **Duplicate** — clones the selected marker at `+0.5, +0.5` world units
  (clamped to the map bounds) and selects the copy. Toolbar button or
  Cmd/Ctrl+D.
- **Pile-up popover** — when a click resolves to a snap point with more
  than one marker (common at low zoom, where sub-cell placements
  collapse), a small floating menu lists each marker (icon + label + a
  glyph if it's linked to an entity). Click one to select it (and show its
  card).
  Outside click or Escape closes.
- **Cut / Copy / Paste** — Cmd/Ctrl+X, C, V (plus toolbar buttons).
  Clipboard is a single in-memory slot, so paste works across maps —
  copy on one map, switch, paste on another. Paste target is the last
  mouse-hover position on the map, falling back to the visual center.
  Cut = copy + delete; the marker's label / icon / color / entity link
  ride along.

### Marker card

The card shows only what's been written — nothing is generated
(`markerSummary.ts`): the linked entity's name, its kind, and its **Summary** (`shortDescription`, rendered as markdown). An unlinked marker
shows its label and its icon's name.

The card is a bits-ui Popover anchored to the marker's on-screen icon
(`customAnchor`, re-positioned every frame so it follows panning, zooming
and nudges). It hangs beside the marker (right, flipping left) when it
fits to one side, and below it (flipping above) when neither side has
room — a mid-screen marker on a phone — so it stays on screen; its
height is held to the room on that side and it scrolls past that
(`map-marker-card.spec.ts`). It takes no focus and ignores outside clicks and Escape: the
map owns selection, and the card shows whenever a marker is selected and
the editor isn't open, it isn't being dragged, and no placement or
measuring is armed.

### Marker layers

Markers sit on **layers**, so a group of them shows or hides together —
roads, dungeons, the GM's secrets. A map's layers live in its settings
(`settings.layers: {id, name, hidden?}[]`, plus `settings.activeLayer`,
the one new markers go on), so the list and what's shown are the same on
every device and come along in a zip export; each marker carries its
layer's id (`marker.layer`, listed in the server's `mapMarkerSchema`).
There's always a **default layer** (`DEFAULT_LAYER_ID`, "Default" until
renamed): markers with no layer — every marker from before layers — or
with a deleted one are on it, and it can't be deleted. Read the list
through `mapLayers()`, which cleans it and puts the default first.

- The toolbar's **Layers** button (`MapLayersMenu.svelte`) opens a
  popover listing them, each with an eye to show or hide it, its marker
  count, a pen to rename it (or double-click the name) and, but for the
  default, a bin to delete it. The highlighted row is where new markers
  go — click a name to choose it; **New layer** adds one, names it
  straight away and makes it the one. The button reads as filtered while
  any layer is hidden.
- A hidden layer's markers aren't drawn and can't be picked
  (`markersAt()` skips them, so clicks, drags and the pile-up picker all
  do); a selected marker whose layer is hidden is dropped from the
  selection. The PNG snapshot shows what's on screen, so hidden layers
  stay out of it.
- The marker editor's **Layer** field moves a marker to another layer.
  Moving it to a hidden layer, placing a marker on one, pasting one onto
  one, or being sent to one from an entity's "on map" chip shows that
  layer (`revealMarkerLayer()`), so a marker never vanishes in hand.
- Deleting a layer moves its markers to the default layer — nothing is
  lost — and new markers go there if they went on it.

Covered end to end by `map-layers.spec.ts`.

## Entity ↔ map integration (Phase 2)

Two coupled directions:

**Marker → entity (Tier 2a, already shipped).** A marker's `entityId`
can point at a Community / Place / Journey / Site. Bare-click jumps to
that entity in its area; shift-click (or long-press on touch) opens
the marker editor instead.

**Entity → marker (Phase 2, new).** Each entity card renders a
"📍 On map: {Map name} ({x}, {y})" chip strip below its header for
every marker across every map that references it. Click a chip →
`MapDialog.open({ mapId, markerId })` switches to that map and selects
the marker in one step.

The chip strip is powered by a cross-map index — `GET
/session/maps/entity-markers` returns `{ entityId → [refs] }` in a
single scan of the user's maps. The client caches it in
`entityMarkerIndexState`, loads lazily on first entity-card render, and
refreshes automatically after any local marker mutation (add / remove
/ link change) via `refreshEntityMarkerIndex()`.

**Entity-owned maps (legacy).** The database keeps `maps.owner_kind` +
`maps.owner_id` (migration 0021) so imported bundles can still round-
trip an ownership pointer, and the UNIQUE `(user_id, owner_kind,
owner_id)` constraint keeps at most one owned map per entity. The
per-entity "+ Map" / "Map" header buttons that used to create these
maps have been removed — the top-nav Map button is the sole UI entry
point now, and any map (owned or standalone) shows up in its picker.

- **Click "Change icon…"** — opens a nested picker dialog listing
  every manifest icon grouped by category with a search filter (all but
  the settlement kit's baked Settlement icons — the Buildings and
  Settlement builder tabs make those).
  Previews render at the marker's current color so the swatch matches
  what you'll see on the map.
- **Color** — the native picker button + a strip of preset swatches.
  Changing a swatch or picker value applies immediately.
- **Done** — clears the selection so the toolbar shows the hint
  again; the marker persists.
- **Delete** — removes the marker (server-side) and clears the selection.
- **Export PNG** — rasterises the current SVG (image + grid + markers +
  labels) to a 2× viewBox PNG (typically ~1600×1000) and downloads it.
  Honors the current Names toggle.
- **Export JSON** — writes a `{ manifest, data: { markers,
backgroundHash, backgroundUrl } }` envelope for backup or transfer.
  Full round-trip import is a Tier 2c concern.
- **Clear map** — wipes background + markers server-side via a
  ConfirmDialog. Disabled when the map is already empty.

Mutations are **optimistic** — the local `$state` updates immediately,
then a PUT fires. On failure the error surfaces in `mapState.error`;
the local state stays until the next successful sync. Tier 1a keeps
error UX minimal (banner only); a proper retry queue is a Tier 2
concern if the failure mode ever matters in practice.

## Exports

### Single-map zip (import only)

`importMapZip(file)` reads a single map's data as a `fflate`-built zip.
Iron Ledger no longer writes these on their own (maps travel in the
Everything zip, below, in the same layout under `maps/<id>/`), but older
exports still import. Layout:

```
map-<slugified-name>-<stamp>.zip
├── manifest.json     { app: 'Iron Ledger', version, exportedAt, type: 'map' }
├── map.json          { name, markers, settings }
└── background.jpg    raw image bytes (only when a background is set)
```

Zip over inlined JSON because the background image is typically
200-500 kB and base64 inflates that by ~33 %; raw bytes in a zip stay
compact. The importer is available via the map picker chip's
**⬇ Import map…** row, and the home page's import (Hamburger → Import…,
or a dropped file) recognises a map zip by its manifest.

The importer creates a fresh map (never overwrites), regenerates
marker ids to avoid collisions on re-import, and uploads the bytes
via the existing `PUT /session/maps/:id/background` endpoint.

`importMapZip()` throws `MapImportError` with a user-readable message
on any validation failure — bad envelope, wrong type, malformed JSON,
etc. The Import affordance surfaces these in the same red banner as
background-upload errors.

### Bundled in "All Maps" and "Everything"

`buildMapZipEntries()` returns the per-map `manifest.json` + `map.json`

- `background.jpg` as a `Record<path, bytes>` (no zip wrapper), so the
  same map layout can be **nested** inside a larger archive:

* **All Maps** (`type: "map"`, Zip format) — every map under
  `maps/<mapId>/…`, plus a top-level `maps.md` index.
* **Everything** — the same `maps/<mapId>/…` dirs sit beside
  `everything.json` in the full-backup zip, so a backup captures maps
  too (they are not in the JSON body).

`map.json` records the owner **by name** (`ownerKind` + `ownerName`) — ids
regenerate on import, names survive — so an owned map can re-link on the way
back in. Every marker goes in, those on hidden layers too, with the settings
as they are, so an imported map has the same layers, the same ones hidden,
and each marker on its own.

On import the pieces are:

- `populateMap(mapId, body, bg?)` — fill an existing map row (markers +
  settings + background). Shared by fresh-import and the Replace path.
- `applyMapImport(body, bg?, owner?)` — `createMap` (optionally owned) then
  `populateMap`. The single-map importer (`importMapZip`) calls it with no
  owner.
- `parseBundledMaps(entries)` — pure: groups `maps/<id>/…` and returns each
  `{ body, background }` without applying.

The Everything importer (`restoreBundledMaps` in `lib/campaignImport.svelte.ts`) runs
**after** the entity rows land: it resolves each map's `(ownerKind,
ownerName)` to the just-imported entity's new id, then — if the owner has no
map yet — creates it linked; if the owner already has a map, it prompts
**Replace** (overwrite in place via `populateMap`) or **Skip** (import
standalone) via `MapOwnerConflictDialog`; an owner that can't be matched
imports standalone.

### PNG snapshot

Map Options → **Export as PNG** downloads `map-<name>-<stamp>.png`: the map
as it's drawn — background, grid, markers and labels — at the background
image's own resolution. `exportMapPng(svgEl, name)` in `lib/mapExport.ts`:

1. Clone the live map SVG, and copy each element's computed drawing styles
   (fills, strokes, label fonts and sizes, halos, the grid's opacity) onto
   the copy. The map's look comes from stylesheets, which an SVG drawn as an
   image doesn't see; without this the labels come out at the default text
   size and the grid lines vanish.
2. Remove what only the editor draws: the click surface, the drag hint, the
   selection outline, the ruler and the loading placeholder.
3. Drop each marker's `scale(1/zoom)`, so markers come out at their size
   with the whole map in view, whatever the zoom.
4. Fetch the background and inline it as a data URL — a remote href doesn't
   survive the `<img> → canvas.drawImage` boundary.
5. Serialise, load into an `Image`, `drawImage` onto a canvas the size of the
   background, `toBlob('image/png')`, download.

Hidden layers aren't drawn, so they aren't in it; the scale bar is a
separate overlay and isn't either. Labels fall back to a system sans-serif:
an SVG drawn as an image can't reach the page's web fonts. The button is off
until the map has a background.

### Markdown (numbered map + legend)

☰ → Export… → **Markdown** writes each selected map as two files in the
bundle (`exportMarkdownZip` in `lib/campaignExport.svelte.ts`):

- `images/map-<name>.svg` — the background as a data URI under a numbered
  pin per marker, in the marker's colour with a legible number
  (`mapSvg` / `pinInk` in `lib/exportMarkdown.ts`). Vector, so it scales;
  no labels or icons.
- `maps/<name>.md` — the map's name, that image, then `## Markers`: the
  numbers in the order the markers were placed, each linked to its
  settlement, landmark or expedition page when that page is in the bundle
  too, else plain text.

**Markers on hidden layers** are left out of both, as they're off the map,
without a warning. Visibility is the map's own (`settings.layers`, read
through `lib/mapLayerRules.ts`, the same rules the map draws by). The Zip
export keeps them, on their layer, which stays hidden (see the Everything
zip below).

The rest of what's left out is a warning the export overlay lists at the
end (it then waits for Close rather than closing itself):

- **A map with no background**, or whose background can't be downloaded —
  there's nothing to draw the pins on, so it's skipped, and the README
  doesn't list it.
- A map, or the map list, that can't be loaded.

### Everything zip

The app-wide "Everything" export (`lib/campaignExport.svelte.ts`) now
folds every map in as a subdirectory:

```
ironledger-export-<stamp>.zip
├── characters.md
├── connections.md
├── expeditions.md
├── foes.md
├── session-log.md
├── maps.md                       ← summary table of all maps
├── maps/<mapId>/manifest.json
├── maps/<mapId>/map.json
├── maps/<mapId>/background.jpg   ← only if a background is set
└── images/<prefix>-<slug>.jpg    ← existing portrait files
```

Each map's `maps/<mapId>/*` payload is produced by the same
`buildMapZipEntries()` helper the per-map exporter uses, so both
paths ship the same bytes for the same map.

## Mobile

The dialog is `width: min(960px, calc(100vw - 2rem))` and `max-height:
88vh` per the CLAUDE.md iOS-safe dialog rules (`vh` not `dvh`, centred
via `top: 50% + transform`, no `display: flex` on the dialog element).
The SVG scales down to fit; the click-capture rect covers the whole
canvas so the tap target is the entire grid, not per-cell. The selection
toolbar wraps at narrow widths — the label input takes the full row and
the icon/color/entity controls sit on the next row so nothing gets
clipped. The icon-picker dialog uses the CLAUDE.md content-sized
pattern (`max-height` + inner scroll) so the grid scrolls independently
of the parent dialog.

## Entity-linked markers (Tier 2a)

A marker's `entityId` can point at a first-class entity from the rest
of the app. Format: `"kind:id"` where `kind` is one of `community` /
`place` / `journey` / `site` (NPCs and Foes are deliberately out —
NPCs live at communities/places, Foes are transient).

### Editor

The selection toolbar's **entity dropdown** lists every community +
place + journey + site, sorted kind-first then alphabetical, with a
small glyph prefix (`◈` community / `●` place / `↗` journey / `▲`
site). Selecting `— No link —` clears the link.

**Auto-fill label**: on selecting a link when the label is empty, the
marker adopts the linked entity's name. Explicit label edits are never
overwritten.

**Icon + color stay independent** — the annotator's choice, not the
entity's kind. A settlement can be flagged as a red `danger/skull` if
it's a hostile town.

### Click semantics

- **Click** a marker → select it (outlined; arrow keys nudge it) and show
  its **marker card** beside it (`MarkerCard.svelte`): a large view of the
  icon, its title and kind, and the linked entity's Summary. A linked marker's card has **Go To <Kind>**, which closes the
  map and focuses the entity in its natural area (on mobile the tab
  switches to Expeditions or Connections). Every card has **Edit**, and ✕
  hides it for that selection.
- **Double-click / Shift+click / long-press** → open the editor (which no
  longer has its own Go To button — the jump lives on the card).
- **Click** on empty grid outside placing mode → nothing. The `+ Add`
  button arms placing mode explicitly so a stray tap can't leave a
  marker behind.

### Broken links

When the linked entity is deleted, `resolveEntity(entityId)` returns
null. The marker stays on the map (label + icon + color intact) and
the selection toolbar shows a red **"Linked entity was deleted"**
banner prompting the user to pick a replacement or clear the link.
Bare-clicking a broken-link marker just selects it (no target to
jump to).

### Cross-component wiring

MapDialog dispatches `ironledger:focus-entity` with `{ kind, id }`.
Three listeners handle it:

- `/home/+page.svelte` — switches `mobileTab` (only when on mobile).
- `CommunitiesArea` — matches `community` / `place` / `npc`, sets
  `activeEntryId`, clears the type filter if it would hide the target.
- `ExpeditionsArea` — matches `journey` / `site`, sets `activeExpId`.

Each area owns its own focus response, so adding a new linkable
entity kind later is a two-file change: extend `mapEntityLinks.ts`
enum + add a listener in the target area.

## Growth path

Tier 2 nice-to-haves:

- **Multiple markers per intersection** in the UI — a picker when the
  user clicks a snap point that already has one.
- **Region tint layer** — translucent colour overlay for faction /
  kingdom / danger-zone grouping (a `regions: Region[]` array of
  cell-set + tint per map, rendered as `mix-blend-mode: multiply` so
  the map still reads through).

Tier 3:

- **Alignment controls** — offset (x/y) + scale + rotation so the grid
  can be nudged to fit an existing image's landmarks.
- **Fill / Path tools** — flood-fill regions with tint, draw roads and
  rivers as overlays.
- **Fog of war** — paint over explored/unexplored regions.
- **Map-per-entity** — Phase 3 wires `maps.owner_kind` + `owner_id`
  (already reserved on the schema) so a Site / Community / Journey /
  Place can own its own map, opened directly from the entity card.

## Tests

`apps/web/tests/unit/mapGeometry.test.ts` covers the pure geometry —
`snapToStep` rounding, `subGridStep` octave behaviour, `snapCoord`
zoom-aware snapping, `gridLineOffsets` sweep bounds, and `isMajorLine`.

Store + dialog + upload flow aren't unit-tested — jsdom doesn't
provide `<canvas>` and the server round-trip is best exercised in E2E.
Adding E2E coverage should land with Tier 2's entity-link and
import-full-map flows when the feature starts touching other entities.
