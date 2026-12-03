# Expansion Toggles (Delve / YRT)

Iron Ledger ships content from three sources:

| Source  | Content                                                                                                                                      |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `base`  | Core Ironsworn — always on                                                                                                                   |
| `delve` | Ironsworn: Delve supplement (sites, themes, domains, rarities, the Stone Lizard companion, monstrosity & feature/danger oracles, Delve foes) |
| `yrt`   | Yrt homebrew expansion (Touched assets, mana, Conclave rituals, freeport denizens, YRT foes & oracles)                                       |

Each user can toggle every extension (Delve, Lodestar, YRT, …) independently. The choices are kept **on the user's account**, so every device and browser they sign in on agrees: in `user_data.session_state.extensions`, a map of extension id → `true` / `false`, read and written through

```
GET   /api/v1/session/extensions   → { extensions: { yrt: true, delve: false } }
PATCH /api/v1/session/extensions   { extensions: { yrt: true, lodestar: null } }
```

An extension with no choice takes its manifest `defaultEnabled` (Delve and Lodestar on, YRT off). A PATCH sets only the ids it carries; `null` clears one back to its default. `PATCH /session/state` (the active selection, the open map) merges into the same column, so it never wipes the choices. There is no toggle for `base`.

Choices made before they moved to the account were kept per browser in `localStorage` (`ironledger:expansion:<id>`, `'on'` / `'off'`). On its first load signed in, a browser carries any of those up for extensions the account has no choice for, then removes them. Signed out (or the API unreachable), a browser still holding them uses them for that page.

> **Where is the UI?** Settings dialog → **Expansions** section, alongside the 3D Dice toggle.

---

## Design Contract

The toggles are a **picker filter**, not a content firewall.

1. **Pickers and catalogues** filter by enabled source. Disabled-source items don't appear in `MovesDialog`, `OraclesDialog`, `FoePickerDialog`, `AssetPicker`, or the rarity slot.
2. **Render-time `findX(id)` lookups are never filtered.** A log entry, owned asset, populated denizen, or active site referencing a now-disabled source still resolves and displays.
3. **User-created data is never deleted** when a toggle flips. Existing sites, encounters, communities, NPCs, and assets remain untouched. The toggle gates _new_ acquisitions and _new_ picker visibility only.
4. **Defaults come from each extension's manifest** (`defaultEnabled`: Delve and Lodestar on, YRT off) until the user makes a choice.

This means a player can disable YRT before a session, run an Ironsworn-only game without distraction in the pickers, and re-enable YRT later with all of their prior YRT data intact.

---

## Store API

`apps/web/src/lib/expansionStore.svelte.ts`

```typescript
import type { CatalogueSource } from '#lib/types.js';
// CatalogueSource = string — any extension id (see @ironledger/shared).

/** Single predicate used by every catalogue filter. Consumers pass the
 *  extension id ('delve', 'yrt', 'lodestar', or a third-party id). */
export function isSourceEnabled(source: CatalogueSource | string | undefined): boolean;

/** Set the on/off state for one extension by id. Stored on the user's
 *  account (PATCH /api/session/extensions, sent keepalive so a reload
 *  right after still saves). */
export function setExtensionEnabled(id: string, on: boolean): void;

/** Human-readable label for a source — 'base' → 'Core', otherwise the
 *  extension's `name` from its manifest. Used for picker chips. */
export function sourceLabel(source: CatalogueSource | string): string;

/** Ordered list of registered extensions (manifest `order`), for building
 *  the settings panel and any generic source-order UI. */
export function getExtensions(): ExtensionInfo[];

/** Every toggleable extension ({ id, name, enabled }), for a Zip backup. */
export function packChoices(): PackChoice[];

/** Switch on the given extensions that are here and off, awaiting the
 *  account's save (a restore). Never switches one off; throws if the save
 *  fails. Returns those switched on. */
export function enableExtensions(ids: string[]): Promise<ExtensionInfo[]>;
```

> **Backups.** A Zip export records the choices (`extensions` in
> `everything.json`), and importing it switches on the packs it had on, never
> switching one off; a pack this app doesn't have is named on the import's
> done stage while the rest imports. See
> [import-schema.md § Everything](import-schema.md#everything).

Hydration is synchronous on first import (with a `typeof window` guard for SSR). The state uses Svelte 5 module-level `$state`, so any component reading `isSourceEnabled('<id>')` re-runs reactively when a toggle flips.

> The earlier per-extension wrappers (`isDelveEnabled` / `isYrtEnabled` / `setDelveEnabled` / …) were dropped in favour of `isSourceEnabled('<id>')` / `setExtensionEnabled('<id>', on)` so adding a new extension needs no code edit here.

`isSourceEnabled` deliberately defaults unknown sources to enabled — a future expansion added before its toggle exists won't silently disappear.

---

## What Gets Hidden

### Delve OFF

| Surface                         | Effect                                                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `MovesDialog`                   | Hides Delve & Rarity category chips and their moves (`delve.json`, `rarity.json`)                           |
| `OraclesDialog`                 | Hides 25 Delve oracles (site-_, threat-_, monstrosity-_, feature-_, char-disposition, combat-event\*, trap) |
| `FoePickerDialog`               | Hides ~45 entries from `foes_delve.json`                                                                    |
| `AssetCard` (rarity slot)       | Hides the acquire-rarity affordance                                                                         |
| `ExpeditionsArea` switcher      | Leaves out **+ New Site…** (Journey creation still works)                                                   |
| `SheetCore` (Core tab)          | Hides the Failures track                                                                                    |
| `VowCard`                       | Hides the Threat + Menace controls; `ProgressTrack` is rendered with `dangerCount: 0`                       |
| `MovesDialog` outcome rendering | Suppresses the `+1 failure` link on a miss                                                                  |

### YRT OFF

| Surface           | Effect                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| `MovesDialog`     | Hides Yrt chip and `yrt.json` (Cast Conclave Ritual, etc.)                                      |
| `OraclesDialog`   | Hides freeport-denizen, mana-backlash, touched-features, yrt-animal, yrt-region, yrt-touched    |
| `FoePickerDialog` | Hides Mana Wraith, Verdant Crawler (and every other YRT foe)                                    |
| `AssetPicker`     | Hides Touched chip and YRT assets (2 Touched, 4 Ritual, 2 Path from `assets_yrt.json`)          |
| Connections       | Region rolls from the base Region oracle (YRT's `yrtRegion` supersedes it only while YRT is on) |

### Always preserved

- Existing `Site` records and the `/api/v1/catalogue/delve` endpoint (so `ExpeditionsArea` still resolves a site's themes/domains, and its feature/danger rolls and Roll Denizen keep working)
- `mana` global counter on existing characters — toggling YRT off doesn't strip globals; only new YRT asset acquisitions are gated
- `touched` / `rarityCount` / `mana` precondition handlers continue to evaluate against character data so existing assets don't break
- The base `mystic-backlash` oracle (`source: base`, not YRT)
- All `find*` lookups: `findMove`, `findOracle`, `findFoe`, `findAsset`, `findRarity`

---

## Source Tagging in Data

Catalogue entries carry a `source` field with normalized values `'base' | 'delve' | 'yrt'`.

| Catalogue            | Tagged at                                     | Notes                                                                                                     |
| -------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Moves                | per move + per file                           | `rarity.json` is `'delve'` even though the category is "Rarity"                                           |
| Oracles              | per oracle (was `group`, renamed to `source`) | Values normalized: `"Core Ironsworn"` → `"base"`, etc.                                                    |
| Foes                 | per foe                                       | `foeStore.foeSource()` reads the field, with id-prefix fallback for un-migrated entries                   |
| Assets               | per asset                                     | Per-file would be insufficient — `Touched` vs. base `Ritual` only differs at the category level otherwise |
| Rarities             | per rarity in `assets_delve.json`             | All `'delve'`                                                                                             |
| Delve themes/domains | implicit (`'delve'`)                          | No per-entry tag; loaded unconditionally so existing sites resolve                                        |

See [data-schema.md](data-schema.md) for the catalogue schemas.

---

## Foe Overrides

A second mechanism, independent of the picker filter, lets an active extension **exclude, decorate, rename or rescale base foes**. Each extension may ship `foes/overrides.json`:

```json
{
  "source": "yrt",
  "overrides": {
    "ironsworn/basilisk": {
      "addendum": "In Yrt, a basilisk's gaze is bound Stone mana: a walking focus."
    },
    "delve/blood-thorn": {
      "name": "Sangodorn",
      "scale": { "heading": "Size", "tiers": ["Plant", "Patch", "Stand"] }
    },
    "ironsworn/troll": { "present": false }
  }
}
```

Overrides apply **only while their owning expansion is enabled**. The resolvers in `foeStore.svelte.ts` walk all loaded override files and skip disabled-source files: `resolveFoeDescription()` concatenates active addenda, `resolveFoeName()` and `resolveFoeScale()` take the first active `name` and `scale` / `solitary`. Vetoes (`present: false`) are additive across active expansions. Existing `FoeEncounter` records resolve regardless. See [data-schema.md § Foe Overrides](data-schema.md#foe-overrides-expansion-extension-mechanism) for the file format.

---

## Cross-Expansion References

Audited at the time of the toggles' introduction:

- No `base` move references Delve or YRT content
- `move/cast-conclave-ritual` (YRT) references `move/pay-the-price` (base) and the `manaBacklash` YRT oracle — moot, since the move isn't offered when YRT is off
- `Community.region` may hold `'yrt'` regions — preserved as-is when YRT is off; the region label still renders, only the picker radio is hidden

---

## Adding a New Expansion

If a fourth source is added (say `'foo'`):

1. Tag every new catalogue entry with `"source": "foo"`.
2. Add `foo` to `CatalogueSource` in `apps/web/src/lib/types.ts`.
3. Add `_fooEnabled` state, getter, setter, and a case in `isSourceEnabled()` in `expansionStore.svelte.ts`.
4. Add the toggle row to `SettingsDialog.svelte`.
5. (Optional) Ship `foes/overrides.json` to veto, decorate, rename or rescale base foes for the new setting.

Picker filtering is automatic — `getVisibleMoves()`, `getVisibleOracles()`, etc. all route through `isSourceEnabled()`.

A rules engine for hardcoded TS-level expansion behaviours (mana arithmetic, log-on-miss for specific moves, compound oracle rolls for `yrtTouched` / `freeportDenizen`) was considered but **deliberately rejected** at the current rule count (~12). Reconsider if a third expansion lands with similar shape, or if the rule count grows past ~20.
