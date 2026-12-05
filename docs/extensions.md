# Extensions

Iron Ledger's game content — moves, oracles, foes, assets — is organised into
**extensions**: self-contained content packs discovered at build time. Adding an
expansion is dropping a folder under `extensions/`; **no code changes are
needed**. Its content merges into the catalogue, a toggle appears in Settings →
Expansions, its icons register, and its foe portraits are served.

> Curated only. Extensions ship with the app (they're in the repo) — there is no
> runtime user upload. See [extensions-migration.md](extensions-migration.md) for
> the design history.

---

## Anatomy of an extension

Everything an extension owns lives in one folder. `extensions/sample/` is a
reference extension that exercises every surface:

```
extensions/sample/
  extension.json          # metadata → registry + Settings toggle
  moves/moves.json        # a move ("Sample Gambit")
  oracles/gizmo.json      # an oracle ("Sample – Gizmo")
  foes/
    foes.json             # a foe ("Test Golem")
    overrides.json        # patches a BASE foe (addendum, name, scale, or hides it)
    images/test-golem.webp# the foe's portrait
  assets/assets.json      # an asset ("Sample Widget")
  icons/sample-widget.svg # an icon the asset references by slug
  cultures/sample.json    # a settlement culture ("Sample Culture")
```

Enable **Sample** in Settings → Expansions to see all of it appear; disable it
and everything filters out — nothing else changes.

### `extension.json` — metadata

```jsonc
{
  "id": "sample", // must equal the folder name; also the source tag
  "name": "Sample", // label shown on the Settings toggle
  "description": "…", // shown in the registry
  "defaultEnabled": false, // on/off until the user toggles it
  "order": 99, // display + catalogue-merge order (also wins supersession ties)
  "dev": true, // optional — dev/test only, stripped from production (see below)

  // Optional — hide these oracle keys from the picker while enabled. Pure hides
  // (no keyed replacement). See "Oracle supersession" below.
  "suppressesOracles": ["location"],

  // Optional — base-key → replacement-key rewrites this extension applies while
  // enabled. Auto-hides the base key from the picker. See "Oracle supersession".
  "supersedesOracles": { "region": "sampleRegion" },

  // Optional — base-culture → replacement-culture rewrites for the map's
  // settlement builder while enabled (YRT: { "elves": "verdani" }). The base
  // culture is hidden from the builder; markers that name it draw with the
  // replacement.
  "supersedesCultures": { "elves": "sample" },

  // Optional — move / oracle categories introduced by this extension (picker
  // order + icon + tint). Merged client-side across enabled extensions. See
  // "Category records" below.
  "moveCategories": [
    { "key": "Widget", "icon": "sample-widget", "color": "#8a2be2", "order": 200 },
  ],
  "oracleCategories": [
    { "key": "Sample", "icon": "dice-d100-solid", "color": "var(--text-muted)" },
  ],

  // Optional — one wiki / documentation pointer that lands in the Hamburger →
  // Info submenu while this extension is enabled. See "Info-menu link" below.
  "infoLink": {
    "label": "Sample",
    "url": "https://example.com/wiki",
  },

  // Optional — fields this extension adds to every character, and the
  // heading over them on the sheet. See "Character fields" below.
  "fields": [
    { "id": "sampleRank", "label": "Rank", "type": "radio", "options": [ … ], "default": "" },
  ],
  "fieldsHeading": "Sample", // or false for none; left out: `name`

  // Optional — rules this extension adds to the change pipeline, and the
  // rules it replaces while on. See "Rules" below.
  "rules": [
    { "id": "twist-offer", "on": "roll", "if": "strong & match", "offer": "[Ask the Oracle](/move ask-the-oracle)" },
  ],
  "supersedesRules": ["yrt/escalating-harm"],
}
```

### Content files

| Folder                 | File(s)                            | Becomes                   | Schema                                                                                       |
| ---------------------- | ---------------------------------- | ------------------------- | -------------------------------------------------------------------------------------------- |
| `moves/`               | `*.json` (`{category, moves:[…]}`) | `/catalogue/moves`        | [data-schema.md § Moves](data-schema.md#moves)                                               |
| `oracles/`             | `*.json` (one table each)          | `/catalogue/oracles`      | [data-schema.md § Oracles](data-schema.md#oracles)                                           |
| `foes/foes.json`       | `{foes:[…]}`                       | `/catalogue/foes`         | [data-schema.md § Foes](data-schema.md#foes)                                                 |
| `foes/overrides.json`  | `{source, overrides:{…}}`          | patches base foes         | [data-schema.md § Foe overrides](data-schema.md#foe-overrides-expansion-extension-mechanism) |
| `moves/overrides.json` | `{source, overrides:{…}}`          | hides/replaces base moves | mirror of foe overrides (`{ "<move id>": { "present": false } }`)                            |
| `assets/assets.json`   | `{assets:[…], rarities?:[…]}`      | `/catalogue/assets`       | [data-schema.md § Assets](data-schema.md#assets)                                             |
| `cultures/`            | `<key>.json` (one culture each)    | `/catalogue/cultures`     | [campaign-map.md § Cultures](campaign-map.md#cultures)                                       |

Every content item carries a `"source"` tag equal to the extension id (the
build stamps it if absent). The web filters by that tag through the extension
toggle — an item whose source is disabled is hidden from pickers, but existing
saved records that reference it still render (`find*` lookups are never
filtered).

### Authoring prose — markdown + link DSL

All authored game text — move outcomes/triggers/notes, asset preambles and
ability text, oracle values — is written in **markdown with command links**,
not raw HTML:

- **Formatting** is mini-markdown: `**bold**`, `*italic*`, `-` / `*` bullets,
  `1.` ordered lists, blank-line paragraphs.
- **A link's target is a command** in the
  [command language](command-language.md) —
  `[Pay the Price](/move pay-the-price)`, `[+1 momentum](/momentum++)`,
  `[Mana Backlash](/oracle manaBacklash)`, `[mark menace](/vow.menace++)`.
  Name things by id or keyword, never by display name. The forms are in
  [data-schema.md → Links are commands](data-schema.md#links-are-commands);
  the lint (`npm run lint:dsl`) checks each one. Oracle values also take
  `[label](roll:…)` blanks, filled by rolling another oracle.
- **Context spans** `[…]{.log-only}` / `[…]{.dialog-only}` show text in only the
  log or only the dialog.
- **Condition spans** `[…]{if="health > 0"}` mark text that applies only when
  its condition holds for the character who rolled: an option, a sentence, a
  single link. When it doesn't, at the roll, the log dims it and its links
  stop working; a whole option shows the reason after it. Spans nest (a
  debility link's condition inside a conditional sentence, a condition inside
  a `{.log-only}` list). The condition is written as a move's
  `preconditions` are, and the build checks it the same way. See
  [data-schema.md → Conditional options](data-schema.md#conditional-options-if)
  for the markup and examples.
- **Oracle substitution blanks** use the `roll:` scheme —
  `[Site Name](roll:siteName)`, `[roll again](roll:self?times=2)`. See
  [oracles.md → Template blanks](oracles.md#template-blanks--the-roll-dsl).

Raw HTML is not allowed in DSL content — the build-time lint
(`scripts/lint-dsl.mjs`) rejects it and validates every link's command or
`roll:` target and args; any other target is rejected, as it would show as
written. Foe and delve-table text is plain: a link there is rejected too. A single item that genuinely needs raw HTML can set `"html": true` to
opt out of `renderRich` (and the lint); avoid it unless a construct truly can't
be expressed in the DSL.

### Oracle supersession

Two related mechanisms — pick the one that matches what the extension does.

#### `suppressesOracles: string[]` — hide from the picker

For oracles the extension **replaces at a different layer** (e.g. Lodestar's
Core: Descriptor / Focus supersede Delve's `featureAspect` / `featureFocus`
through the character-concept resolver in `characterConcept.ts`, not through
a keyed rewrite). Just list the base keys to hide:

```jsonc
// extensions/lodestar/extension.json
"suppressesOracles": ["featureAspect", "featureFocus", "charDisposition"]
```

`expansionStore.suppressedOracleKeys()` unions these keys from every enabled
extension; `getVisibleOracles()` filters them out. Suppression only removes the
oracle from the **picker** — a saved roll or a direct `rollOracle(key)` call
still resolves it.

#### `supersedesOracles: Record<string, string>` — hide + rewrite

For oracles the extension **replaces with a same-shape table under a different
key**. The extension declares the base-key → replacement-key map; when the
extension is enabled, `resolveOracleKey(baseKey)` returns the replacement key,
and the base key is auto-hidden from the picker (union'd into
`suppressedOracleKeys()`).

```jsonc
// extensions/yrt/extension.json
"supersedesOracles": {
  "region":              "yrtRegion",
  "storyRegion":         "yrtStoryRegion",
  "settlementType":      "yrtSettlementType",
  "settlementCondition": "yrtSettlementCondition",
  "location":            "yrtCityTownLocation"
}
// extensions/lodestar/extension.json
"supersedesOracles": {
  "location":             "overlandLandmark",
  "coastalWatersLocation": "coastalWatersLandmark"
}
```

Client code that used to write `isSourceEnabled('yrt') ? 'yrtRegion' : 'region'`
now writes `resolveOracleKey('region')`.

**Priority when two enabled extensions supersede the same key**: the lower
manifest `order` wins. Example: both YRT (order 20) and Lodestar (order 30)
supersede `location`; with both on, YRT's `yrtCityTownLocation` wins.

### Category records — `moveCategories` / `oracleCategories`

Each extension owns the picker order + icon + tint colour for the move / oracle
categories it introduces. There's no app-side hardcoded MOVE_CAT_ICON /
CATEGORY_COLORS map; each entry is a `CategoryDef`:

```ts
interface CategoryDef {
  key: string; // exact string on move.category / oracle.category
  icon?: string; // slug in #lib/icons/ or extensions/<id>/icons/
  color?: string; // CSS colour token or literal
  order?: number; // move-picker sort slot; missing → sorts last
}
```

Extensions declare only the categories they **introduce** — an extension that
adds moves to an existing category (e.g. Lodestar adding Face Danger to base's
Adventure) doesn't redeclare it. Duplicate `key` across extensions: first-
declared wins.

```jsonc
// extensions/lodestar/extension.json
"moveCategories":   [{ "key": "Scene",    "icon": "hourglass-clock-solid-full", "color": "#7E57C2", "order": 25 }],
"oracleCategories": [{ "key": "Encounter", "icon": "dice-d100-solid",            "color": "#2A9D8F"             }]
```

`extensionCategories.svelte.ts` merges them across enabled extensions on
demand (reactive on the enabled-map), so pickers re-render the moment an
expansion is toggled. Moves consume `moveCategoryOrder()`; both pickers +
detail headers read `moveCategoryMeta(key)?.icon` / `oracleCategoryMeta(key)?.color`.

### Icons

Icons an extension bundles go in `extensions/<id>/icons/*.svg` and are
referenced from assets/foes by **slug** (the filename without `.svg`, e.g.
`sample-widget`). `iconRegistry` merges a second build-time glob over
`extensions/*/icons/`, so bundled icons resolve exactly like the app's own.
Missing slugs degrade gracefully (empty render + category fallback).

### Settlement cultures

A culture styles the map's generated settlement icons:
`cultures/<key>.json` = `{key, name, note, design, palette}`, where `design`
is any subset of the settlement kit's 44 knobs (reference:
`apps/web/src/lib/settlement-kit/README.md` → "Cultures") and `palette` its
eight colour roles. The easiest way to author one is the playground
(`tools/settlement-playground.html`, or online at
<https://orthlieb.github.io/ironledger/settlement-playground/>): Import an existing culture (or start
from a preset), set the knobs and colours, then **Export culture** and drop
the file in. Markers store only the culture's
`key`, so a culture that disappears draws with the default. Cultures aren't baked into icons — the map's Settlement builder
generates them on the fly. See
[campaign-map.md § Settlement kit](campaign-map.md#settlement-kit-generated-icons).

### Foe images

Foe portraits go in `extensions/<id>/foes/images/*.webp` and are referenced from
a foe's `images: ["name.webp"]`, served at `/foes/name.webp`. Because those are
static files (nginx/adapter serve them directly), the build **copies** every
extension foe image into `apps/web/static/foes/` and writes
`apps/web/static/foes/.gitignore` recording the copies. The copies are build
artifacts (gitignored); the source of truth is the extension folder.

A foe can have several images, listed in order, the primary first, and a
caption for each in `captions`:

```json
"images": ["locus-azure.webp", "locus-crimson.webp", "locus-gray.webp"],
"captions": ["An Azure locus …", "A Crimson locus …", "A Gray locus …"]
```

- **One caption serves every image.** `"captions": ["A fandi skarab …"]` puts
  the same caption under each picture.
- With two or more captions, image _n_ takes caption _n_. A missing or blank
  entry leaves its image uncaptioned.
- With two or more images, the portrait (the foe picker, the foe roll and the
  Foes card) shows a tracking dot per image and steps on a left or right
  swipe; the picker and the roll also show ‹ › arrows. A click opens the
  lightbox at the image shown: arrows, dots, ← → keys, swipe, and the caption
  under the image. See `FoeImageCarousel.svelte` and `Lightbox.svelte`;
  `foeImageCaption` / `foeGallery` in `foePortrait.ts` resolve the captions.

### Info-menu link — `infoLink`

An extension can optionally declare **one** pointer to its reference wiki
or documentation. When the extension is enabled, the app's Hamburger → Info
submenu adds an item that opens `url` in a new tab, labelled `label`.

```jsonc
{
  "infoLink": {
    "label": "Sample", // short, ≤ ~12 chars — appears in the submenu row
    "url": "https://example.com/wiki", // must start with http:// or https://
  },
}
```

The field is validated at build time by `scripts/gen-extensions-manifest.mjs`
(non-empty `label`, `url` matches `^https?://`); everything else about the
menu is data-driven — no per-extension code lands in the app. The Info
submenu only renders when at least one enabled extension carries an
`infoLink`. Base ships one for the Ironsworn wiki, so the submenu is
effectively always on; YRT ships one for `yrt.iron-ledger.org` that
appears when YRT is enabled.

Exactly one entry per extension: two links would drift into a
per-extension "menu" and the UI budget doesn't have room for that. If
a pack really needs a hub, point `url` at a landing page and branch
from there.

### Fields — `fields` / `fieldsHeading`

An extension can add fields to every character, of the same types as an
asset's custom fields (dropdown, radio, counter, switch, string, markdown),
shown on the sheet's Details tab and in New
Character (with a d6 when it rolls from an oracle), stored in
`character.fields`, and readable as precondition keys. The core rules declare
Region of origin (from the Region oracle, which YRT supersedes with its own
regions); YRT declares Religion, Touched and Animal, and its Touched assets
need `{ "key": "touched", "min": 1 }`. The fields sort by extension `order`, then
in the order declared, under a heading: the extension's `name`, the
`fieldsHeading` text, or none when it's `false` (the core rules,
Delve and Lodestar). The build checks every field (ids unique across extensions and
clear of built-in precondition keys, options, defaults, the oracles named).
The full reference is [character-fields.md](character-fields.md).

### Rules — `rules` / `supersedesRules`

A rule is something that follows from a change or a roll, as the app's own
rules do (a debility lowering momentum's top, the end of a fight; see
[change-rules.md](change-rules.md)). It runs while its extension is on,
after the built-in rules and earlier extensions' (by `order`), in the order
declared.

```jsonc
"rules": [
  // On a roll: after an action or progress roll (or a burn's new outcome)
  // whose `if` holds. Offers an entry with links to click.
  {
    "id": "twist-offer",
    "on": "roll",
    "if": "strong & match",
    "title": "A positive twist",
    "offer": "Something unexpected and good: [Ask the Oracle](/move ask-the-oracle)."
  },
  // Or does its commands at once: YRT's escalating foes, on every miss.
  {
    "id": "escalating-harm",
    "on": "roll",
    "if": "miss & foe.escalates",
    "title": "Escalating Harm",
    "do": ["/foe.harm++"]
  },
  // On a change: when a value of its owner changes and its `if` goes from
  // false to true. Does its commands at once.
  {
    "id": "momentum-resolve",
    "on": "change",
    "owner": "character",
    "if": "momentum >= 10",
    "title": "Full momentum",
    "do": ["/sampleResolve++"]
  }
]
```

| Key     | Required        | What it is                                                                                                                                                                                                                                                                               |
| ------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`    | yes             | Kebab-case, unique in the extension. The rule is known as `<extension>/<id>` (`yrt/escalating-harm`).                                                                                                                                                                                    |
| `on`    | yes             | `"change"` or `"roll"`.                                                                                                                                                                                                                                                                  |
| `owner` | a change rule's | Whose change it looks at, and whose values its `if` reads: `character`, `foe`, `journey`, `site`, `scene`, `vow` or `asset`.                                                                                                                                                             |
| `if`    | yes             | A condition ([command-language.md → Conditions](command-language.md#conditions)). A change rule's names are its owner's values, as commands name them (`momentum`, a field's id, a foe's `vanquished`); it acts only when the change makes the `if` true. A roll rule's names are below. |
| `offer` | `offer` or `do` | Markdown with command links: logged as an entry for the player to act on (the default kind of rule). Its links are bound to the owner (a change rule) or to the roll's character and foe.                                                                                                |
| `do`    | `offer` or `do` | Commands made at once, through the rules: value changes (`/foe.harm++`, `/me.momentum+=1`), whose owner a keyword names (`me`, `foe`, `vow`, `companion`, …), not a name. Each is logged, with the rule's title as its reason: "Resolve: 2 → 3 (Full momentum)".                         |
| `title` | no              | The offer's log title, and a `do` change's reason; the extension's `name` if left out. `{character}`, `{foe}` and `{name}` (the owner's) fill in.                                                                                                                                        |

A roll rule's `if` reads:

- the roll's own names, each true or false: `strong`, `weak`, `miss`,
  `hit` (strong or weak), `match`, `action`, `progress`, and a move's id
  (`move/face-danger`: the roll was that move);
- the roller's values, by name (`health`, `wounded`) or as `me.health`;
- `foe.*`: the foe in the fight (the one the roll was made against, or the
  active one, if it isn't vanquished). Its values (`foe.progress`,
  `foe.harm`, `foe.rank`: 1 to 5, after its quantity), else a flag its data
  carries for this extension under `extras.<extension>` (YRT's
  `foe.escalates` reads `extras.yrt.escalates`), with the variant its
  encounter chose laid over them (the Tainted's Crimson taint makes
  `foe.escalates` true). With no foe in the fight, every `foe.*` is false.

`supersedesRules` lists rules this extension replaces while it's on, by id:
a built-in one's (`fight-ends`; [change-rules.md](change-rules.md#the-built-in-rules))
or another extension's (`yrt/escalating-harm`).

The build checks every rule: its keys, `on` and `owner`; each name in its
`if`, and that each comparison fits what it names; `offer` or `do`, one of
the two; each `do` command a value change of a value its owner has; and
each id in `supersedesRules`. Then it checks that no chain of rules' `do`
changes, built-in rules' and every extension's together, runs in a circle:
"rules make a cycle, each change setting off the next: a → b → a". The
content linter checks an offer's links as it does a move's outcome. The web
side is `#lib/changes/packRules.ts`; the sample extension has one rule of
each kind (a change rule that offers and one that does, a roll rule that
offers and one that does).

---

## IDs — authored, never derived

Filenames drop the extension id (the folder namespaces them), but **ids and
oracle keys keep an extension prefix** and are authored by hand, never derived
from the folder:

- Foes: `sample/test-golem` — a namespace slot alongside base `ironsworn/bear`.
- Assets: `combat-talent/sample-widget` — base category kept, extension name in
  the leaf.
- Oracle keys: `sampleGizmo` — camelCase.

Two reasons ids are authored: (1) ids are **persisted in the DB** (a character's
asset references, saved encounters), so they must be stable; (2) an extension
legitimately **references other ids** — `overrides.json` is keyed by _base_ foe
ids (`ironsworn/bear`), and move/oracle DSL links reference ids across the catalogue.
A "prefix everything in this folder" rule would corrupt those references. The
prefix _is_ the cross-extension collision namespace — keep it, and match it to
the extension id.

---

## How it's wired

A build step turns the folders into a manifest the API loads:

```
extensions/<id>/            scripts/gen-extensions-manifest.mjs      apps/api/src/routes/catalogue.ts
   extension.json  ───────▶   scans folders, assigns content,   ───▶   reads the manifest, merges the
   moves/ oracles/            emits apps/api/data/                     listed files per type, serves
   foes/ assets/ icons/       extensions.manifest.json +               /catalogue/{moves,oracles,foes,
   foes/images/               copies foe images into static/           assets,delve,extensions}
```

- **Generator** (`scripts/gen-extensions-manifest.mjs`) runs on `predev` /
  `prebuild`. It scans each `extensions/<id>/`, records a repo-relative `root`
  and the content files it provides, copies foe images into the served static
  dir, and emits the deterministic `apps/api/data/extensions.manifest.json`.
  `node scripts/gen-extensions-manifest.mjs --check` fails if the manifest or
  the foe-image `.gitignore` is out of date (wire it into CI). Both also fail
  on a move's or asset's precondition whose key names nothing: not a built-in
  key, a character field that isn't text, or an asset id (an asset named by
  its display name is caught, with its id in the message). See
  [data-schema.md § Preconditions](data-schema.md#preconditions).
- **Loader** (`catalogue.ts`) reads the manifest and merges the listed files. It
  serves `GET /catalogue/extensions` (the metadata registry) alongside the
  content endpoints. Content resolves relative to each extension's `root`
  (`extensions/<id>` for self-contained extensions, `apps/api/data` for the
  legacy base/delve content that hasn't been relocated yet).
- **Registry** (`apps/web/src/lib/expansionStore.svelte.ts`) hydrates from
  `/catalogue/extensions` on load. `isSourceEnabled(id)` gates content; the
  Settings Expansions tab renders one toggle per registered extension; the
  choice is kept on the user's account (`/api/session/extensions`), so it
  follows them across devices — see [expansion-toggles.md](expansion-toggles.md).

---

## Add an extension (checklist)

1. `mkdir extensions/<id>` and write `extension.json` (`id` == folder name).
2. Drop content into `moves/`, `oracles/`, `foes/`, `assets/` as needed. Prefix
   the ids with `<id>` (see above).
3. Bundle any `icons/*.svg` (reference by slug) and `foes/images/*.webp`
   (reference by filename).
4. `npm run gen:manifest` (or just `npm run dev` — `predev` runs it).
5. That's it. The toggle appears in Settings → Expansions; enable it to see the
   content. Verify with `npm run gen:manifest -- --check` in CI.

No TypeScript, route, store, or type edits — the whole surface is data.

---

## Dev-only extensions

An extension with `"dev": true` in its `extension.json` ships in **dev and
test** but is **stripped from production builds** — it never appears as a toggle
or contributes content in prod. The mechanism lives entirely in the generator:
the committed manifest is the full form (all extensions, so dev + CI `--check`
agree), and a `NODE_ENV=production` build regenerates the manifest with dev-only
extensions filtered out. Their bundled icons/foe images may still ship as
harmless unused artifacts. Use it for reference/fixture extensions (like
`sample`) you don't want in front of real users.

---

## Current extensions

| id         | Layout                                  | Notes                                                                         |
| ---------- | --------------------------------------- | ----------------------------------------------------------------------------- |
| `base`     | legacy (`apps/api/data`)                | Core Ironsworn. Always on, not toggleable.                                    |
| `delve`    | self-contained (`extensions/delve/`)    | Ironsworn: Delve. Also drives some bespoke UI (sites, themes, domains).       |
| `lodestar` | self-contained (`extensions/lodestar/`) | The Lodestar guide: bonus moves, scenes, settlement oracles.                  |
| `yrt`      | self-contained (`extensions/yrt/`)      | Yrt homebrew: mana, Touched, cantrips, its bestiary and character fields.     |
| `sample`   | self-contained (`extensions/sample/`)   | **Dev-only** reference extension exercising every surface; not in production. |

Only `base` still lives under `apps/api/data/` (the loader reads it via that
root); relocating it is future work.
