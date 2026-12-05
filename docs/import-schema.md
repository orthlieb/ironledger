# Iron Ledger Import / Export Schema

This document describes the **`.zip` archives** Iron Ledger produces
from the **Hamburger → Export…** dialog and accepts via
**Hamburger → Import…**. It covers the export of **characters**,
**expeditions**, **connections** (communities + NPCs + places), the
**session log**, and the combined **everything** bundle.

> This is the **user-data** format. For the read-only **catalogue/content**
> data (moves, assets, oracles, foes, delve tables) shipped under `data/`,
> see [data-schema.md](data-schema.md).

The export lives in
[`apps/web/src/lib/campaignExport.svelte.ts`](../apps/web/src/lib/campaignExport.svelte.ts)
(with the Markdown pieces in
[`exportMarkdown.ts`](../apps/web/src/lib/exportMarkdown.ts)), the import in
[`apps/web/src/lib/campaignImport.svelte.ts`](../apps/web/src/lib/campaignImport.svelte.ts),
and what both share (portraits, containment refs) in
[`campaignTransfer.ts`](../apps/web/src/lib/campaignTransfer.ts). The import
hardening + zip decompression lives in
[`apps/web/src/lib/importSanitizer.ts`](../apps/web/src/lib/importSanitizer.ts).
The home page (`routes/home/+page.svelte`) only wires the dialogs to them.

---

## The bundle

Every export (except the **Session Log JSON** — no images, so it stays a
plain `.json` file — and the **Markdown** flavours) is a `.zip` with
three top-level entries:

```
<content>-<stamp>.zip
├── manifest.json      { app, version, exportedAt, type, count, body }
├── <type>.json        the payload — same JSON envelope this doc describes
└── images/            portraits pulled out as raw JPEG/PNG bytes
    ├── portrait-1.jpg
    └── portrait-2.png
```

Zip over inlined JSON because portraits (typically 200–500 kB per image)
would otherwise pay a ~33 % base64 tax if inlined into the JSON body.
Raw bytes packed alongside stay compact and match the "Everything"
Markdown export's layout.

**Inside the zip, `<type>.json` is a wrapper object with two top-level
keys** — same shape you'd expect if this were a single JSON file:

```json
{
  "manifest": {
    "app": "Iron Ledger",
    "version": "1.0.0",
    "exportedAt": "2026-06-18T15:04:05.000Z",
    "type": "everything",
    "count": 42
  },
  "data": { "...": "shape depends on manifest.type" }
}
```

The manifest inside `<type>.json` mirrors the top-level `manifest.json`
file — they're kept identical so a tool that only reads the body still
sees the same envelope.

### Manifest fields

| Field        | Type   | Notes                                                                                                            |
| ------------ | ------ | ---------------------------------------------------------------------------------------------------------------- |
| `app`        | string | Always `"Iron Ledger"`.                                                                                          |
| `version`    | string | Export-format version. Currently the literal `"1.0.0"` (not the app version).                                    |
| `exportedAt` | string | ISO-8601 timestamp (`new Date().toISOString()`).                                                                 |
| `type`       | string | Selects how `data` is shaped and routed on import (see table below).                                             |
| `count`      | number | Item count — informational only; import does not rely on it.                                                     |
| `body`       | string | Optional. Points at the body filename inside the zip when it's not one of the standard `<type>.json` candidates. |

Import dispatches **solely on `manifest.type`**.

### Export types

| `type`           | Export menu item  | `data` shape                                                                                   | Body filename           | Zip filename                    |
| ---------------- | ----------------- | ---------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------- |
| `character`      | Current Character | `{ name, data }`                                                                               | `character.json`        | `<slug-of-name>.zip`            |
| `all-characters` | All Characters    | `Array<{ name, data }>`                                                                        | `characters.json`       | `all-characters-<stamp>.zip`    |
| `communities`    | Connections       | `{ communities: Community[], npcs: Npc[], places: Place[] }`                                   | `communities.json`      | `communities-<stamp>.zip`       |
| `expeditions`    | Expeditions       | `Array<Expedition>` (Journey \| Site \| Scene)                                                 | `expeditions.json`      | `expeditions-<stamp>.zip`       |
| `everything`     | Everything        | `{ characters, log, communities, npcs, places, expeditions, encounters, extensions, session }` | `everything.json`       | `ironledger-export-<stamp>.zip` |
| `log`            | Session Log       | `Array<LogEntry>` (oldest-first)                                                               | _(no zip — plain JSON)_ | `session-log-<stamp>.json`      |

`<stamp>` is local time formatted `YYYY-MM-DD_HHmm` (e.g. `2026-06-18_1504`).

This document covers the **zip / JSON body** format only — the zip
exports are the re-importable form and the contract this doc defines.
Separate human-readable **Markdown** exports exist in the UI (the Session
Log alone as `session-log-<stamp>.md`, or anything selected as a Markdown
zip); these are one-way (not re-importable) and out of scope here. How
maps come out in the Markdown zip (a numbered SVG and a legend; markers on
hidden layers and maps with no background left out) is in
[campaign-map.md → Markdown](campaign-map.md#markdown-numbered-map--legend).

> **Maps.** Campaign maps ride along inside `everything` as nested
> `maps/<mapId>/` dirs (`manifest.json` + `map.json` with the marker list +
> optional `background.jpg`), so a full backup captures them. `map.json` also
> records the map's owner **by name** (`ownerKind` + `ownerName`) so import can
> re-link it to the owning community / place / journey / site after entities
> land (ids regenerate, names don't). A map's **layers** travel too — the
> layer list (`settings.layers`, each layer's `hidden` flag with it) and every
> marker's `layer` id are in `map.json`, markers on hidden layers included, so
> a round-tripped map keeps its layers, which of them are hidden, and which
> marker sits on each (a marker whose layer id no longer resolves falls back
> to Default). Each
> marker's **display `type`** (`both` / `label` / `icon`) travels as well;
> export always writes one, and import backfills a derived `type` on any older
> marker that predates the field, so imported markers are never ambiguous about
> whether they show their icon, their label, or both. On a
> merge import where that owner
> already has a map, the user is prompted **Replace** (overwrite it) or
> **Skip** (keep the existing map; the incoming one isn't imported); an owner
> that can't be matched imports standalone. Each `maps/<id>/` dir has the
> single-map zip's layout, which older versions also exported on its own and
> which still imports — see [campaign-map.md § Exports](campaign-map.md#exports).
> The Markdown export draws each map as a numbered SVG instead.

---

## Characters

A character is exported as `{ id, name, data }`, where `id` is the one it had
when exported, `name` is the display name
and `data` is the full per-character saved state (stats, momentum/health/
spirit/supply, experience, initiative, vows, owned assets, debilities, etc.).
The `id` isn't kept (an imported character always gets a new one); it's how
the log's entries for the character are re-pointed at it (see
[Session log entries point at the rows as they landed](#collision-resolution)).
Older exports have no `id`, and import takes them as they are.
The inner `data` object is the character's persisted blob; its fields mirror
the runtime `Character.data` type (see `apps/web/src/lib/types.ts`).

**Current Character** (`type: "character"`):

```json
{
  "manifest": {
    "app": "Iron Ledger",
    "version": "1.0.0",
    "exportedAt": "…",
    "type": "character",
    "count": 1
  },
  "data": {
    "id": "…",
    "name": "Mr. Pibbles",
    "data": { "stats": { "edge": 2, "heart": 2, "iron": 2, "shadow": 3, "wits": 1 }, "...": "…" }
  }
}
```

**All Characters** (`type: "all-characters"`) — `data` is an array of the same
`{ name, data }` entries.

On import each entry is created as a **new** character (a fresh id is
allocated; nothing is overwritten) unless its name collides and the player
picks Replace (see [Collision resolution](#collision-resolution)). Imported
character data is run through `reconcileImportedCharacter()`
(`apps/web/src/lib/character.ts`) so stale/unknown
fields are normalized before save, on both paths:

- `globalValues` goes through `reconcileGlobalValues` (unknown counter ids
  and non-numeric values dropped, counts clamped).
- `fields` (the character fields: Region of origin and the extensions' —
  see [character-fields.md](character-fields.md#storage)) goes
  through `cleanFieldValues`. A dropdown or radio given by its label
  (`"Oray Hills"`) or any case of its id is stored as the id; one that names
  no option keeps its text. A counter is clamped to its maximum, a switch
  becomes `"1"` / `"0"`, and numbers and booleans become text. A value that's
  an object or a list is dropped. A field id no extension declares is
  **kept**: the extension may be off or missing on this install.
- Then `moveLegacyYrtFields` moves an older export's YRT values into
  `fields`: the `**Region of origin:**` and `**Religion:**` lines New
  Character wrote into `background`, the touched level and animal from the
  Touched asset's `customValues` or the old `data.touched` /
  `data.touchedAnimal`. Loading a character does the same, but Replace
  writes the imported data straight onto the existing character.
- A `data` with no `name` takes the entry's `name`. The sheet shows
  `data.name`, and loading would otherwise fill it with "New Character".

```json
{
  "name": "Ivy",
  "data": {
    "fields": {
      "origin": "oray-hills",
      "religion": "puritan",
      "touched": "second",
      "touchedAnimal": "Heron"
    },
    "...": "…"
  }
}
```

The Markdown export lists the same fields on each character's page, under
`## Details`, each extension's under its heading.

---

## Expeditions

`type: "expeditions"` — `data` is an array of `Expedition` objects,
discriminated by their own `type` field into three kinds:

- **Journey** — `name`, `difficulty`, `ticks` (progress track), and the usual
  notes/complete/portrait fields.
- **Site** (Delve) — a Journey plus `theme`, `domain`, a `denizens` array, and
  the rolled `currentFeature` / `currentDanger`.
- **Scene** (Lodestar Scene Challenge) — a Journey plus `objective`,
  `consequences`, and `countdownFilled` (0–4 filled countdown segments).

See the `Journey`, `Site`, and `Scene` interfaces in
`apps/web/src/lib/types.ts` for the full field list. As with connections, the
whole object round-trips — the `"…"` below is the rest of each kind's field
set, not dropped fields.

```json
{
  "manifest": { "…": "…", "type": "expeditions", "count": 3 },
  "data": [
    {
      "id": "…",
      "type": "journey",
      "name": "To Whitebridge",
      "difficulty": "dangerous",
      "ticks": 8,
      "...": "…"
    },
    {
      "id": "…",
      "type": "site",
      "name": "Frozen Cavern",
      "theme": "…",
      "domain": "…",
      "denizens": ["…"],
      "...": "…"
    },
    {
      "id": "…",
      "type": "scene",
      "name": "Escape the Collapsing Vault",
      "difficulty": "dangerous",
      "ticks": 8,
      "objective": "…",
      "consequences": "…",
      "countdownFilled": 2,
      "...": "…"
    }
  ]
}
```

---

## Connections (communities + NPCs + places)

The **Connections** deck exports under `type: "communities"`. The payload
holds all three lists side by side. `places` is optional on import so
older exports (which pre-date the Place entity) still load — a missing
`places` field is treated as `[]`.

```json
{
  "manifest": { "…": "…", "type": "communities", "count": 4 },
  "data": {
    "communities": [
      {
        "id": "…",
        "name": "Stonehall",
        "region": "",
        "location": "",
        "trouble": "",
        "notes": "",
        "...": "…"
      }
    ],
    "npcs": [
      {
        "id": "…",
        "name": "Bayara",
        "role": "",
        "goal": "",
        "relationship": "neutral",
        "deceased": false,
        "...": "…"
      }
    ],
    "places": [
      {
        "id": "…",
        "name": "The Silver Fish",
        "region": "Ragged Coast",
        "location": "Tavern",
        "locationDescription": "waterfront, second door on the left",
        "withinRef": { "kind": "community", "name": "Whitehaven" },
        "notes": "",
        "...": "…"
      }
    ]
  }
}
```

Field lists for `Community`, `Npc`, and `Place` are in `apps/web/src/lib/types.ts`.
A **Community** captures a people bound to a settlement (Hobbiton — a
Community named for its Hobbits); a **Place** captures a fixed location worth
remembering, whether inside a community (a specific tavern) or out in the
world (Mt. Doom). See [communities.md](communities.md) for the full
distinction.

> **The whole entity round-trips — the JSON above is abridged, not a
> whitelist.** Export takes a full `$state.snapshot()` of each row and import
> stores the row as-is (minus the poison keys), so every field a live entity
> carries survives, including any this doc doesn't spell out. The `"…"` in the
> examples stands in for the rest of the field set, not for fields that get
> dropped.

The examples above show only the always-present core. The following
**extension fields are optional** — populated when the owning extension is
enabled, absent (or empty) otherwise — and, per the round-trip rule above,
they export and import exactly like any other field:

| Entity        | Extension        | Optional fields                                                                                                                                                    |
| ------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Community** | Lodestar         | `type`, `condition`, `firstLook`, `disposition`, `projects`, `culturalTouchstones` (six)                                                                           |
| **Community** | (always)         | `locationDescription`, `situationalNotes`, `shortDescription`, `within` / `withinRef`                                                                              |
| **NPC**       | Lodestar / Delve | `firstLook`, `activity`, `disposition`, `situationalNotes`, `within` / `withinRef`                                                                                 |
| **Place**     | (always)         | `locationDescription`, `situationalNotes`, `shortDescription`, `within` / `withinRef` (modern), `withinSettlementId` / `withinSettlementName` (legacy, place-only) |

Characters carry their extension fields (YRT's religion, touched level and
animal; the core Region of origin) in one map, `data.fields`; see
[Characters](#characters) for how import tidies it.

`Place` currently shares the `Community` field set (it renders in the same
card), but is stored as its own entity kind so future place-specific fields
don't need a schema shuffle. `Place.trouble` is deprecated (kept for
back-compat, shown only if populated).

> **Containment — nested entities round-trip by name + kind.** Live, every
> Community, NPC, and Place carries an optional `within` ref of shape
> `"kind:id"` (e.g. `"community:9b2c-…"`, `"place:7af3-…"`) naming its single
> parent in the containment tree. Ids are minted per-user, so the raw ref
> isn't portable. On export the ref is rewritten to a portable
> **`withinRef: { kind, name }`** pair and the live `within` is dropped;
> `region` on a nested entity is flattened to the tree root's region so a
> standalone reader sees the inherited value.
>
> On import, every row is persisted with `withinRef` still on it (parents
> may not have landed yet), then a second **relink pass** (`relinkContainment()`)
> runs once all three kinds are present. It resolves each `withinRef` by
> looking up the current entity of that kind by normalised name, rebuilds
> `within = "kind:fresh-id"`, and strips the transport field. Rows whose
> parent name can't be resolved (not in the archive, typo, cycle) land
> top-level — never silently glued to the wrong parent. A `sanitizeContainment`
> step then enforces the model's rules so a hand-edited archive can't inject
> an illegal shape:
>
> - a settlement inside a settlement → broken
> - two settlements on one chain → one drops
> - cycles → broken
> - NPC as a container → child drops to top-level
>
> **Legacy place-only transport.** For back-compat, a Place may still carry
> **`withinSettlementName`** (the raw-id side was `withinSettlementId`) in
> place of `withinRef`. The relink pass accepts either; new exports always
> write `withinRef` so NPCs and nested Communities can round-trip too. Both
> transport fields are stripped once resolved and are never persisted on a
> live entity.

Two fields are worth calling out:

- **`deceased?: boolean`** — alive when absent or `false`, deceased when `true`.
  Drives the alive/deceased status toggle on the NPC card and the red
  **Deceased** pill in the Connections list. Communities have no equivalent
  flag.
- **`portraitEtag?: string`** — references the NPC's portrait held in the blob
  store (the image's content hash); the portrait is no longer inlined. The
  legacy **`imageUrl`** base64 data URL is **deprecated** and accepted only for
  back-compat when importing older exports.

---

## Session log

`type: "log"` — `data` is an array of `LogEntry` objects. The store keeps
entries **newest-first**; the export **reverses** them so the file reads
**oldest-first** (chronological). An export carries the **whole** log the
server keeps (up to 1000 entries, read with `GET /session/log?limit=1000`),
not just the newest 200 the page loads; if that read fails, it carries what
the page has and the export overlay says so.

```json
{
  "manifest": { "…": "…", "type": "log", "count": 2 },
  "data": [
    {
      "id": "uuid",
      "title": "FEATURES: FORTIFIED + FROZEN CAVERN",
      "html": "<div>…</div>",
      "ts": "2026-06-15T…Z"
    },
    {
      "id": "uuid",
      "title": "Strike",
      "html": "<div class=\"roll-outcome\">…</div>",
      "ts": "2026-06-15T…Z",
      "note": "optional user note",
      "source": "optional markdown source",
      "roll": {
        "moveId": "move/strike",
        "actionScore": 7,
        "c1": 3,
        "c2": 9,
        "charId": "…",
        "stat": "iron",
        "foeId": "…",
        "expeditionId": "…"
      }
    }
  ]
}
```

`LogEntry` fields: `id`, `title`, `html`, `ts` (required); `note`, `source`,
`roll` (optional). See `apps/web/src/lib/log.svelte.ts`. Each entry's `html` is
sanitized on import (see [Import sanitization](#import-sanitization)).

`roll` (present only on action-roll entries) carries `moveId`, `actionScore`,
the two challenge dice (`c1`/`c2`), and `charId`, which a later burn of momentum
reads. `stat` is the stat rolled, so a burned Delve the Depths opens its
weak-hit oracle on that stat's column; a roll saved without it still burns, but
its oracle link names no column. It also carries `foeId` /
`expeditionId` when the move's title references `{foe}` / `{expedition}` (combat
and journey/delve rolls) — these let the AI-story preface scan match those
entities exactly instead of by name.

`source` has **two shapes** depending on the entry:

- **Note entries** (`title === "Note"`) — the raw Markdown the user typed; the
  rendered output is stored in `html`.
- **Story entries** (AI-generated prose) — a JSON string
  `{ "kind": "story", "user", "md" }` holding the exact user prompt (so the entry
  can be regenerated against the active companion) and the raw Markdown (so it can
  be exported). The system prompt and model are **not** stored — they come from
  the current server-side provider config at regeneration time. Story entries are
  identified by this payload, not by their title, so a user-chosen title still
  works.

> **Story section markers are not part of the export.** The ▲ / ▼ marker ids
> that define a live story-selection (see
> [log.md § Story sections](log.md#story-sections-----markers)) are UI state
> stored in `localStorage['ironledger:ai:section']`, not on the log entries. A
> selection pinned in one browser doesn't cross-import with the log — a
> re-imported log arrives with no markers set, ready for a fresh selection.

---

## Everything

`type: "everything"` bundles all of the above plus session UI state:

```json
{
  "manifest": { "…": "…", "type": "everything", "count": 42 },
  "data": {
    "characters": [{ "name": "…", "data": { "…": "…" } }],
    "log": [{ "id": "…", "title": "…", "html": "…", "ts": "…" }],
    "communities": [{ "id": "…", "name": "…" }],
    "npcs": [{ "id": "…", "name": "…" }],
    "places": [{ "id": "…", "name": "…" }],
    "expeditions": [{ "id": "…", "type": "journey" }],
    "encounters": [{ "id": "…", "foeId": "ironsworn/bear", "customName": "…", "ticks": 12 }],
    "extensions": [{ "id": "yrt", "name": "YRT", "enabled": true }],
    "session": { "activeCharId": "…", "activeFoeId": "…", "activeExpeditionId": "…" }
  }
}
```

`count` is the sum of `characters + log + communities + npcs + places + expeditions + encounters`
lengths. `places` is optional on import — legacy exports without it load as `[]`. `session` records which entities were active at export time (not
re-applied on import).

> **Maps ride alongside the body.** Campaign maps are **not** in `data` — they
> sit beside `everything.json` in the same zip as nested `maps/<mapId>/` dirs
> (`manifest.json` + `map.json` with the marker list + optional
> `background.jpg`), exactly as in the standalone **All Maps** export. Import
> reassembles each and re-links it to its owner entity by name (Replace/Skip
> prompt when the owner already has a map; standalone when unmatched). They are
> omitted from `count`. See
> [campaign-map.md § Exports](campaign-map.md#exports).

> **Foes.** `encounters` holds the foes picked in the dialog's Foes section,
> each a `FoeEncounter` (`id`, `foeId` — the catalogue foe, e.g.
> `ironsworn/bear` — `quantity`, `effectiveRank`, `ticks`, `notes`,
> `customName`, `vanquished`, `variant` (a foe's chosen variant, the Tainted's
> taint), and YRT's `currentHarm` / `currentDefense`),
> copied whole. Import needs a non-empty `foeId`; the catalogue foe needn't
> be enabled on the importing account (the foe imports anyway, and shows once
> that content is on). Older exports have no `encounters`; the Markdown
> export also lists the foes, as `foes.md`.

> **Content packs.** `extensions` lists every content pack but core
> (`base`, always on) with whether it was on, whatever the dialog had picked:
> what's in the file may need them to show. Import switches on each pack that
> was on, before any rows, and never switches one off; the done stage's
> summary names the packs it switched on ("Switched on the YRT content
> pack."). A pack that was on but that this app doesn't have (a dev-only
> pack, say) is named under **Worth knowing** on the done stage, and the
> import goes on: everything in the file still imports, and what comes from
> that pack is kept but doesn't show. A pack that was off is ignored. Rows
> that aren't `{ id, name, enabled }` with an id the account's choices take
> are skipped. Older exports have no `extensions`, and nothing is switched.
> The rules live in `#lib/packChoices.ts`; the choices themselves are the
> account's ([expansion-toggles.md](expansion-toggles.md)).

> **Nothing goes quietly.** A picture, a map, or a map's background that
> can't be downloaded at export time is left out with a warning in the export
> overlay, which then waits for Close. So is the list of content packs, if it
> can't be read.

---

## Field reference & populating oracles

Every field below round-trips through export/import (a whole-object copy,
per the round-trip rule in [Connections](#connections-communities--npcs--places)).
The **Oracle** column names the catalogue oracle that fills a field when the
user rolls it during creation or on the card — by **Title** (`key`) — and its
**source**: **base** (Ironsworn classic, always on), **Delve**, **Lodestar**,
or **YRT**. Fields marked **—** are user-entered, mechanical, or generated
(uuids, timestamps), never oracle-rolled. `resolveOracleKey` means an enabled
expansion can supersede the base oracle; that's noted inline. The oracle
wiring lives in
[`CommunitiesArea.svelte`](../apps/web/src/lib/components/v2/CommunitiesArea.svelte)
and [`ExpeditionsArea.svelte`](../apps/web/src/lib/components/v2/ExpeditionsArea.svelte);
the concept→oracle resolution in
[`characterConcept.ts`](../apps/web/src/lib/characterConcept.ts).

### Community (`communities[]`)

| Key                   | Contains                                                                    | Oracle                                                                                                                                                            |
| --------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                  | uuid                                                                        | — (generated)                                                                                                                                                     |
| `name`                | Settlement name                                                             | **Settlement: Name** (`settlementName`) or **Settlement: Quick Name Generator** (`settlementNameQuick`), base                                                     |
| `region`              | Ironlands region (Flooded Lands, Havens…)                                   | **Location: Region** (`region`), base; YRT replaces with its own **Location: Region** (`yrtRegion`)                                                               |
| `location`            | The settlement's setting / landmark                                         | **Location** (`location`) or **Location: Coastal Waters** (`coastalWatersLocation`); Lodestar supersedes with **Overland Landmark** / **Coastal Waters Landmark** |
| `locationDescription` | Descriptive detail of the location                                          | **Location: Descriptor** (`locationDescriptor`), base                                                                                                             |
| `trouble`             | The settlement's current trouble                                            | **Settlement: Troubles** (`settlementTrouble`), base                                                                                                              |
| `type`                | Settlement size / kind                                                      | **Settlement: Type** (`settlementType`), **Lodestar** (YRT `yrtSettlementType`)                                                                                   |
| `condition`           | Current condition                                                           | **Settlement: Condition** (`settlementCondition`), **Lodestar**                                                                                                   |
| `firstLook`           | At-a-glance impression                                                      | **Settlement: First Look** (`settlementFirstLook`), **Lodestar**                                                                                                  |
| `disposition`         | Disposition toward the party                                                | **Settlement: Disposition** (`settlementDisposition`), **Lodestar**                                                                                               |
| `projects`            | What the settlement is working on                                           | **Settlement: Projects** (`settlementProjects`), **Lodestar**                                                                                                     |
| `culturalTouchstones` | Cultural flavor                                                             | **Settlement: Cultural Touchstones** (`settlementCulturalTouchstones`), **Lodestar**                                                                              |
| `notes`               | Long-form description (Description tab)                                     | —                                                                                                                                                                 |
| `situationalNotes`    | Short situational notes (Core tab)                                          | —                                                                                                                                                                 |
| `shortDescription`    | A line or two of markdown — the map marker card's summary (Description tab) | —                                                                                                                                                                 |
| `within`              | Parent ref `"kind:id"` (live only)                                          | — (link)                                                                                                                                                          |
| `withinRef`           | Parent `{ kind, name }` — export / import only                              | — (relink bridge)                                                                                                                                                 |
| `portraitEtag`        | Portrait content-hash (blob store)                                          | —                                                                                                                                                                 |
| `imageUrl`            | _@deprecated_ inline base64 portrait (import)                               | —                                                                                                                                                                 |
| `createdAt`           | creation timestamp                                                          | —                                                                                                                                                                 |

The six Lodestar fields (`type` … `culturalTouchstones`) are the "Lodestar
settlement suite" — each backed by a `Settlement: …` Lodestar oracle.

### NPC (`npcs[]`)

| Key                         | Contains                                                                      | Oracle                                                                                                                  |
| --------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `id`                        | uuid                                                                          | —                                                                                                                       |
| `name`                      | Character name                                                                | **Character: Name** sets — Ironlander (`namesIronlander`, default) + Elf / Giant / Varou / Troll (`namesOther_*`), base |
| `role`                      | Community role / occupation                                                   | **Character: Role** (`characterRole`), base                                                                             |
| `goal`                      | Current goal                                                                  | **Character: Goal** (`characterGoal`), base                                                                             |
| `descriptor`                | Revealed details / trait                                                      | **Character: Revealed Details** (`characterDescriptor`), base                                                           |
| `firstLook`                 | At-a-glance impression                                                        | **Character: First Look** (`characterFirstLook`), **Lodestar**                                                          |
| `activity`                  | What they were doing when met                                                 | **Character: Activity** (`charActivity`), **Delve**                                                                     |
| `disposition`               | Disposition toward the party                                                  | **Character: Disposition** — `lodestarCharacterDisposition` (**Lodestar**) or `charDisposition` (**Delve**)             |
| `relationship`              | friendly / neutral / hostile (UI toggle)                                      | —                                                                                                                       |
| `location`                  | Where they're found                                                           | —                                                                                                                       |
| `notes`                     | Long-form description; YRT **Touched** (`yrtTouched`) writes a breakdown here | (YRT, when rolled)                                                                                                      |
| `situationalNotes`          | Short situational notes                                                       | —                                                                                                                       |
| `deceased`                  | alive (absent / false) vs deceased                                            | —                                                                                                                       |
| `within`                    | Parent ref `"kind:id"` (live only; community or place)                        | — (link)                                                                                                                |
| `withinRef`                 | Parent `{ kind, name }` — export / import only                                | — (relink bridge)                                                                                                       |
| `portraitEtag` / `imageUrl` | portrait (blob / _@deprecated_ inline)                                        | —                                                                                                                       |
| `createdAt`                 | timestamp                                                                     | —                                                                                                                       |

### Landmark (`places[]`)

_UI name is "Landmark"; the stored kind + body key stay `place` / `places`._

| Key                          | Contains                                                  | Oracle                                                                                                                                                                                                                                                          |
| ---------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                         | uuid                                                      | —                                                                                                                                                                                                                                                               |
| `name`                       | Place name                                                | — (user-entered)                                                                                                                                                                                                                                                |
| `region`                     | Region                                                    | **Location: Region** (`region`); **inherited from parent settlement** when nested                                                                                                                                                                               |
| `location`                   | The landmark — _what it is_                               | Freestanding: **Location** (`location`) / **Location: Coastal Waters** (`coastalWatersLocation`), Lodestar → **Overland Landmark** / **Coastal Waters Landmark**. Nested: YRT **Location: Settlement Landmark** (`yrtCityTownLocation`), else base **Location** |
| `locationDescription`        | Landmark detail                                           | **Location: Descriptor** (`locationDescriptor`), base                                                                                                                                                                                                           |
| `within`                     | Parent ref `"kind:id"` (live only; community or place)    | — (link)                                                                                                                                                                                                                                                        |
| `withinRef`                  | Parent `{ kind, name }` — export / import only            | — (relink bridge; modern transport, covers any kind)                                                                                                                                                                                                            |
| `withinSettlementId`         | _@deprecated_ Parent Community id (live, back-compat)     | — (link)                                                                                                                                                                                                                                                        |
| `withinSettlementName`       | _@deprecated_ Parent settlement name — export / import    | — (legacy relink bridge, place-only)                                                                                                                                                                                                                            |
| `trouble`                    | _@deprecated_ — Places no longer roll Settlement Trouble  | —                                                                                                                                                                                                                                                               |
| `notes` / `situationalNotes` | descriptions                                              | —                                                                                                                                                                                                                                                               |
| `shortDescription`           | A line or two of markdown — the map marker card's summary | —                                                                                                                                                                                                                                                               |
| `portraitEtag` / `imageUrl`  | portrait                                                  | —                                                                                                                                                                                                                                                               |
| `createdAt`                  | timestamp                                                 | —                                                                                                                                                                                                                                                               |

### Expeditions (`expeditions[]`)

**Journey** (`type: "journey"`) — `id`, `name` (user-entered), `difficulty`,
`ticks`, `notes`, `complete`, `portraitEtag` / `imageUrl`, `createdAt`. No
oracle-driven fields.

**Site** (`type: "site"`, Delve):

| Key                                           | Contains                                                                                                              | Oracle                                                            |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `name`                                        | Site name                                                                                                             | **Delve Site: Name (Template)** (`siteName`), base                |
| `theme`                                       | Delve theme                                                                                                           | **Delve Site: Theme** (`siteNatureTheme`), base                   |
| `domain`                                      | Delve domain                                                                                                          | **Delve Site: Domain** (`siteNatureDomain`), base                 |
| `currentFeature`                              | last-rolled feature                                                                                                   | Combined **Feature** table for the site's theme + domain (Delve)  |
| `currentDanger`                               | last-rolled danger                                                                                                    | Combined **Danger** table for theme + domain (Delve)              |
| `denizens[]`                                  | 12-row denizen matrix: each a catalogue foe's `id` (picked from the list, e.g. `ironsworn/bear`) or the text typed in | Delve **denizen** tables (theme + domain), via the Denizen dialog |
| `objective`                                   | the site's objective                                                                                                  | —                                                                 |
| `difficulty` / `ticks` / `notes` / `complete` | mechanical                                                                                                            | —                                                                 |

**Scene** (`type: "scene"`, Lodestar Scene Challenge) — `name`, `objective`,
`consequences`, `countdownFilled` (0–4), `difficulty` (rank), `ticks`,
`notes`, `complete`. All user-entered or mechanical; no per-field oracle.

### Character (`{ name, data }`)

`name` comes from the **Character: Name** oracles; `data` is the full
persisted blob (stats — point-buy, not rolled; momentum / health / spirit /
supply; experience; initiative; vows; owned assets; debilities;
`globalValues`; `fields`; portrait). Stats and tracks are mechanical, not
oracle-populated. Full field list mirrors `Character.data` in `types.ts`.

`fields` holds the character fields, keyed by field id. Those with a d6 in
New Character roll from an oracle:

| Key (`fields.…`) | Contains                               | Oracle                                                                                                   |
| ---------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `origin`         | Region of origin (option id)           | **Location: Region** (`region`), base; YRT replaces with its own **Location: Region** (`yrtRegion`)      |
| `religion`       | Religion (option id)                   | **Character: Religion** (`yrtReligion`), **YRT**                                                         |
| `touched`        | Touched level: `pure` … `feral`        | **Character: Touched** (`yrtTouched`), **YRT**                                                           |
| `touchedAnimal`  | The animal (text), shown from Prime on | **Character: Touched Aspect** (`yrtAnimal`), **YRT**                                                     |
| _(other ids)_    | another extension's fields, kept as-is | per that extension's `extension.json` (see [character-fields.md](character-fields.md#declaring-a-field)) |

### Session-log entry (`log[]`)

`id`, `title`, `html`, `ts`, `note?`, `source?`, `roll?` — these are the
**recorded results** of oracle / move rolls, not fields an oracle fills. See
[Session log](#session-log) for the shape.

### Foe (`encounters[]`)

`id`, `foeId`, `quantity`, `effectiveRank`, `ticks`, `notes`, `customName`,
`vanquished`, `variant?`, `currentHarm?`, `currentDefense?`: a foe being fought, not an
oracle result. See [Everything](#everything).

---

## Import behavior

Import dispatches by `manifest.type` (see the export-types table). Every
section that carries user-visible rows participates in collision detection
(see below); only the session log entries are always added (each keeping its
own id, so one already in the log is left as it is).

### The import dialog

Import runs behind the **`ImportDialog`** (`#lib/components/ImportDialog.svelte`),
which the Hamburger → Import… action opens and `CampaignImport.run()`
(`#lib/campaignImport.svelte.ts`, which also holds the dialog's state) drives
through a small set of stages:

| Stage         | When                                                    | What the user sees                                                                                                                  |
| ------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **idle**      | Dialog just opened.                                     | Drop zone + "choose a file".                                                                                                        |
| **importing** | Reading + applying the archive.                         | Spinner.                                                                                                                            |
| **review**    | The validate pass dropped one or more rows (see below). | ⚠ list of unreadable rows + "Import the _N_ valid items?".                                                                          |
| **done**      | Finished (cleanly, or with skipped rows).               | ✓ summary; a warn badge + issue list when rows were skipped, and a **Worth knowing** list for a content pack this app doesn't have. |
| **error**     | A structural `ImportError` aborted the whole archive.   | ⚠ the readable error message; "Choose another file".                                                                                |

A drag-and-drop onto the page and the starter-seed both feed the same
`CampaignImport.run()`; the seed path runs **silently** (no dialog), importing whatever
is valid and logging the rest.

### Validate, then confirm (partial import)

Before anything is applied, every incoming row is **shape-checked without
mutating state**: a row is valid when it is an object with a non-empty
`name` (expeditions also need a `type`). Invalid rows are collected with a
reason and dropped from the incoming arrays.

- If **no** rows were dropped, import proceeds straight to collision handling.
- If **some** rows were dropped, the dialog pauses on the **review** stage,
  lists what could not be read, and offers to import the remaining valid rows.
  Choosing **Cancel** applies nothing; choosing **Import _N_ valid items**
  continues with just the valid rows and reports them as skipped on the
  **done** stage.

This is distinct from a structural `ImportError` (see [Limits and
filters](#limits-and-filters)): a bad row is skippable and the rest can still
import, whereas a structural failure aborts the whole archive with no mutation.

Errors that occur **while applying** an individual row (a store call throwing)
are likewise caught per row, collected, and reported on the **done** stage —
one failed entity never aborts the others.

### Link resolution (name-based re-linking)

Entity ids are minted **per account**, so a raw id inside one export is
meaningless on another ledger (and even on the same ledger after a merge
regenerates ids). Every cross-entity link is therefore exported **by name**
and re-resolved to the current id on import — matching lower-cased + trimmed,
the same way collisions match. Four links use this scheme:

| Link                                     | Field on the live entity          | Exported as                   | Re-resolved on import                                                                                                                                    |
| ---------------------------------------- | --------------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Community / NPC / Place → parent**     | `.within = "kind:id"`             | `withinRef: { kind, name }`   | `relinkContainment()` — after all three kinds land, resolves `{kind, name}` → the parent's current id, then runs `sanitizeContainment` on the whole tree |
| **Place → parent settlement** _(legacy)_ | `Place.withinSettlementId`        | `withinSettlementName`        | Same relink pass accepts this for back-compat; place-only                                                                                                |
| **Map → owner entity**                   | map `ownerKind` + `ownerId`       | `ownerKind` + `ownerName`     | matched to the owner's current id; unmatched → the map imports standalone                                                                                |
| **Marker → entity**                      | `marker.entityId` (`"kind:uuid"`) | `entityId` **+** `entityName` | `(kind, entityName)` → the entity's current id; unresolved → the link is dropped and the pin stays as a plain annotation                                 |

Notes:

- The **importing account must already hold the target entity** (by name) for
  the link to reconnect — which is why the Everything bundle re-links after all
  entities are applied. A partial import that brings a map/marker without its
  target leaves the pin unlinked (never dangling at a foreign id).
- `withinRef`, `withinSettlementName`, `ownerName`, and the marker `entityName` are
  **export/import-only** — they are stripped once resolved and never persisted
  server-side.
- A **legacy export** (no `entityName` on a marker) keeps the raw `entityId`
  only when it still resolves to a live entity — i.e. a same-account restore
  where ids were preserved; otherwise the stale link is dropped.
- The re-link runs on both the **Everything** restore and a **standalone map**
  (`type: "map"`) import.

### Collision resolution

Imports are scanned up front against the current data, **matching by
lower-cased, trimmed `name`** (not by `id`). Matching by name lets a file
exported from one user be imported by another — IDs are minted independently
per user, so an `id`-based match would never fire on a cross-user transfer.

The collision dialog covers eight categories:

| Category        | Detected against                                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Characters**  | existing `Character.name`                                                                                                |
| **Communities** | existing `Community.name`                                                                                                |
| **NPCs**        | existing `Npc.name`                                                                                                      |
| **Places**      | existing `Place.name`                                                                                                    |
| **Journeys**    | existing `Expedition.name` where `type === "journey"`                                                                    |
| **Sites**       | existing `Expedition.name` where `type === "site"`                                                                       |
| **Scenes**      | existing `Expedition.name` where `type === "scene"`                                                                      |
| **Foes**        | its `customName`; one with none matches another of the same catalogue foe (`foeId`), listed under the name it shows here |

If **any** incoming row's name matches an existing row's name (in the same
category), the **`ImportCollisionDialog`** opens, lists the colliding names
grouped by category, and asks for one strategy that applies to every
collision in the file:

| Strategy    | Effect on a **colliding** row                                                                                                                                          | Effect on a **non-colliding** row |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| **Skip**    | Keep the existing row; drop the incoming one.                                                                                                                          | Added.                            |
| **New**     | Give the incoming row a fresh `id` and add it as a copy (both kept).                                                                                                   | Added.                            |
| **Replace** | The existing row's `id` is preserved; its content is overwritten with the incoming payload. (Characters: via `persistCharacterNow`; everything else: via `updateXxx`.) | Added.                            |
| **Cancel**  | Abort the entire import — nothing is changed.                                                                                                                          | Nothing is changed.               |

Non-colliding rows are always added regardless of strategy. When there are
no collisions at all, the dialog is skipped and every row is simply added
(the implicit `new` path). The strategy is chosen once and applied
uniformly across every category in the file.

A row whose **id** is already in use here but whose name isn't (renamed
since the backup, say) gets a fresh id and comes in beside the other: an
import only ever replaces by name, as asked.

Session log entries never trigger the collision dialog. Each keeps its own
`id`, `ts` (so it lands in its place in the log, not at the top), `note`,
`source` and `roll`, and goes up in batches through
`POST /session/log/batch` (`importLogEntries` in `lib/log.svelte.ts`); an id
already in the log is left as it is, so importing the same backup twice adds
no entries the second time. The log keeps its newest 1000 entries either way.
An entry with a malformed `id` gets a new one, and one with an unreadable
`ts` gets the import's time.

**Session log entries point at the rows as they landed.** An entry names the
character, foe and expedition it was rolled with by id: in its `roll`
(`charId`, `foeId`, `expeditionId`, which Burn momentum reads) and on its
links (`data-char-id` on "+1 failure" or "+1 momentum", `data-foe-id` on a
foe's progress, `data-exp-id` / `data-expedition-id` on a journey's or a
site's), with its own id on each link (`data-entry-id`,
`data-roll-entry-id`). An import gives some of those rows new ids: a
character always gets one, and a foe or expedition does on **New**, or when
its id is taken here. So the import records, per kind, the id each row
landed with (or, on **Skip** and **Replace**, the id of the one here it
matched), imports the log **last**, and re-points each entry's ids through
those first (`#lib/logRemap.ts`). An id the file has nothing for is left as
it is.

### Backwards compatibility

**No JSON-file import.** Only `.zip` archives are accepted. Older
plain-`.json` exports (from before the zip switchover) no longer
import; anyone with such a file can re-export from the previous
session or hand-wrap the JSON into a
`{ manifest.json + <type>.json + images/ }` zip.

---

## Mini-markdown fields

A handful of free-form user-authored fields are rendered through Iron
Ledger's lightweight Markdown renderer (`apps/web/src/lib/markdown.ts`).
On export the raw Markdown source is stored verbatim in the JSON; on
import the same source is preserved and the app re-renders it on read.
**No other field is parsed as Markdown** — string fields like
`Community.region` or `Npc.role` are treated as literal text.

The supported syntax is documented in [`notes.md`](notes.md#markdown-support):
`**bold**`, `*italic*` / `_italic_`, `# / ## / ### heading`, `- item` /
`* item`, `1. item` ordered list, blank line for paragraph break.

The fields that accept it:

| Entity                 | Field              | Notes                                                                                                                                                     |
| ---------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Character` (`data`)   | `background`       | Character sheet → Background tab — origin, upbringing, major traits                                                                                       |
| `Character` (`data`)   | `bondsFormed`      | Character sheet → Core → the note button at the end of the Bonds track (a dialog)                                                                         |
| `Character` (`data`)   | `lessonsLearned`   | Character sheet → Core → the note button at the end of the Failures track (a dialog)                                                                      |
| `Vow` (in `data.vows`) | `notes`            | Per-vow notes block                                                                                                                                       |
| `Community`            | `notes`            | Long-form description of the place (Description tab)                                                                                                      |
| `Community`            | `situationalNotes` | Conditions / aspects of the current trouble (Core tab)                                                                                                    |
| `Npc`                  | `notes`            | Background — origin, upbringing, major traits (Background tab)                                                                                            |
| `Npc`                  | `situationalNotes` | Actions taken by or things that have happened to this NPC in your story (Core tab)                                                                        |
| `Place`                | `notes`            | Physical features, atmosphere, notable details (Description tab)                                                                                          |
| `Place`                | `situationalNotes` | Events that have happened here, current state (Core tab)                                                                                                  |
| `Journey`              | `notes`            | Per-journey notes block                                                                                                                                   |
| `Site`                 | `notes`            | Per-site notes block                                                                                                                                      |
| `LogEntry`             | `note`             | Optional per-entry note appended below an entry                                                                                                           |
| `LogEntry`             | `source`           | Note entries: Markdown source (rendered output in `html`). Story entries: a JSON story payload (`{kind:"story", user, md}`) — see the Session Log section |

> **NPC `descriptor`** is _not_ mini-markdown — it's a one-line plain-text
> field for the NPC's short physical likeness (e.g. `tall, gaunt, scarred`)
> rendered on the Core tab.

In a character's `data.assets[].customValues`, any value keyed by a
`customField` whose `type` is `"markdown"` (see
[data-schema.md → CustomFieldDef](data-schema.md#customfielddef-schema))
is also rendered as Markdown. The catalogue defines the field type; the
import format just preserves the stored string. The same goes for a
character field (`data.fields`) whose `extension.json` declaration has
`"type": "markdown"`, such as the sample extension's Notes.

---

## Portraits

Portraits (community / npc / expedition `imageUrl`, character `data.portrait`)
are **not** stored inline in the live data. The bytes live in a
content-addressed blob store on the server and the entity carries only a
lightweight reference:

- **`portraitEtag?: string`** on `Community`, `Npc`, `Journey`, `Site`, and in a
  character's `data` — the portrait's content hash (md5). The card renders
  `<img src="/api/.../portrait?v=<etag>">`; an absent/empty value means no
  portrait.

The zip export/import format is **self-contained and portable** by
extracting portraits as raw files inside the zip:

- **Export.** For each entity that has a portrait, `exportZip()` fetches
  the raw bytes from the blob endpoint and writes them to
  `images/portrait-N.<ext>` inside the zip (extension preserved via MIME
  sniff, so PNG stays PNG). The corresponding entity field in the
  `<type>.json` body carries a **file reference** — `imageUrlFile` for
  community / npc / place / expedition rows, `portraitFile` inside a
  character's `data` — instead of a base64 data URL. `portraitEtag` is
  dropped from the exported copy.

  ```json
  {
    "id": "abc123",
    "name": "Driftwood",
    "imageUrlFile": "images/portrait-1.jpg"
  }
  ```

- **Import.** `parseImportZip()` walks the reassembled body, resolves
  each `imageUrlFile` / `portraitFile` reference to its bytes in
  `images/`, encodes them as a `data:image/…;base64,…` URL, and writes
  them back onto the entity under the original field
  (`imageUrl` / `data.portrait`). The rest of the import flow then
  uploads that inline data URL to the blob store via
  `PUT /api/session/:kind/:id/portrait` (or `/api/characters/:id/portrait`),
  sets the entity's `portraitEtag` to the returned hash, and strips
  the inline field before the row is saved. A file reference that
  doesn't resolve is silently dropped — the entity just imports
  without a portrait, matching the pre-zip behaviour when a data-URL
  fetch returned empty.

Because the blob store is keyed by content hash, importing the same image
across several entities — or re-importing an export — **stores the bytes once**
and the duplicates collapse to references. The markdown (`.md` zip) export is
unaffected in shape: it also writes each portrait as a separate file under
`images/`, fetching the bytes from the blob endpoint.

---

## Import sanitization

Every imported file is run through `parseImportZip()` in
`importSanitizer.ts` **before any data is applied** — the raw file is
never trusted. An uploaded `.zip` (whatever its `manifest.type`) goes
through this pipeline:

1. **Outer size check** — reject the `.zip` up front if the raw byte
   payload exceeds the file-size limit.
2. **Decompress** — `fflate.unzipSync`. A malformed archive is reported
   as a friendly import error, not a crash. Total decompressed size is
   also capped (`MAX_DECOMPRESSED`) so a zip bomb — small compressed size,
   enormous unpacked payload — is rejected.
3. **Locate the body** — read `manifest.json` (must exist and be valid
   JSON), find the body file (`manifest.body` pointer or the first
   match in the standard candidate list), and enforce the same size
   cap on the body itself.
4. **Parse + reassemble portraits** — `JSON.parse` the body, then walk
   it swapping each `imageUrlFile` / `portraitFile` reference for the
   inline `imageUrl` / `portrait` data URL rebuilt from the zip's
   `images/*` entries.
5. **Recursive sanitize** — walk the reassembled structure, enforcing
   the depth / array-length / string-length limits and stripping
   prototype-pollution keys at every level. The result is the
   `{ manifest, data }` envelope the rest of the import flow consumes.
6. **Log-HTML scrub** — each log entry's `html` is passed through
   `sanitizeLogHtml()` (`lib/sanitize.ts`, DOMPurify with the same tag and
   attribute allowlist the log is shown through) before it's added, so no
   active content is stored. Code that reads stored log HTML for text (the
   Markdown export, the Story dialog) parses it with `inertBody()`
   (`lib/inertHtml.ts`), never `innerHTML` on a page element.
7. **Type coercion** — an imported character's numbers and true/false values
   are given those types (`reconcileImportedCharacter`), since dialogs build
   HTML from them. Entity ids that aren't letters, digits, `_` and `-` get a
   fresh id (the API refuses others on create).

### Limits and filters

| Guard                   | Limit / behavior                                                                                                             |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Outer file size         | **20 MB** max (`MAX_BYTES`) on the raw `.zip` bytes.                                                                         |
| Total decompressed size | **40 MB** max (`MAX_DECOMPRESSED`) — zip-bomb guard.                                                                         |
| Body file size          | **20 MB** max (`MAX_BYTES`) on the unpacked `<type>.json`.                                                                   |
| Nesting depth           | **12** levels max (`MAX_DEPTH`).                                                                                             |
| Array length            | **1000** items max per array (`MAX_ARRAY_ITEMS`).                                                                            |
| String length           | Capped at the file-size limit (`MAX_STR_LEN = MAX_BYTES`, 20 MB) — large enough for a single re-embedded portrait.           |
| Prototype pollution     | Keys `__proto__`, `constructor`, `prototype` are stripped from every object (the `POISON_KEYS` set).                         |
| Missing portrait file   | Silently dropped — the entity imports without a portrait rather than aborting the whole zip.                                 |
| Log HTML                | `sanitizeLogHtml()` (DOMPurify) keeps only the log's tags and attributes; scripts, event handlers and `javascript:` URLs go. |
| Character numbers       | Stats, resources, XP, tracks and vow ticks become numbers (anything else → 0); debilities become true/false.                 |
| Entity ids              | Anything outside `[A-Za-z0-9_-]{1,64}` is replaced with a fresh UUID, and references follow it.                              |

Any violated limit throws an `ImportError`. That is caught at the import call
site, surfaced on the dialog's **error** stage as a readable message, and
**aborts the import with no mutation of existing state** — a malformed or
hostile file can never partially apply. (This is a whole-archive abort;
individual rows that merely fail the shape check are handled by the
[validate-then-confirm flow](#validate-then-confirm-partial-import), which can
import the rest.)

The end-to-end behavior here (happy-path round-trips, collision strategies,
and the security limits) is covered by
[`apps/web/tests/e2e/import-export.spec.ts`](../apps/web/tests/e2e/import-export.spec.ts)
and [`apps/web/tests/e2e/import-collision.spec.ts`](../apps/web/tests/e2e/import-collision.spec.ts).
