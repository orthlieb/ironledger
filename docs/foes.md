# Foes

Tracks active combat encounters (foes). Each encounter record links to a foe definition from the foe catalogue and stores combat-specific state (progress track, custom name, vanquished flag).

---

## Data Model

### Encounter (stored per-character)

```js
{
  id:              string,   // crypto.randomUUID()
  foeId:           string,   // references foe catalogue entry
  customName:      string,   // optional display name override
  effectiveRank:   number,   // effective rank (1-5, after quantity adjustment)
  quantity:        'solo' | 'pack' | 'horde',
  ticks:           number,   // 0-40 progress track
  vanquished:      boolean,
  currentHarm?:    number,   // escalating harm (1 to rank + 1, at most 5); only
                             // when the foe def carries extras.yrt.escalates
  currentDefense?: number,   // escalating defense level; only when the foe def
                             // carries extras.yrt.escalatesDefense
                             // absent = full cap (FOE_RANKS[effectiveRank].progressPerHit)
  variant?:        string,   // the option id of the foe's variants chosen when it
                             // was added; absent = the first option
}
```

### Foe Catalogue Entry (FoeDef)

```js
{
  id:                 string,       // e.g. "ironsworn/bear", "delve/troll"
  name:               string,
  nature:             FoeNature,    // Ironlander | Firstborn | Animal | Beast | Horror | Anomaly
  rank:               number,       // base rank 1-5
  description:        string,
  features:           string[],
  drives:             string[],
  tactics:            string[],
  /**
   * A choice made when the foe is added, which changes its mechanics for
   * that encounter (the Tainted's predominant taint). Each option's extras
   * are laid over the foe's own, pack by pack, the option's keys winning:
   * encounterFoeDef(def, enc) in foeExtras.ts.
   */
  variants?: { heading: string, options: { id: string, label: string, extras?: object }[] },
  /**
   * Per-extension extras bag — each extension namespaces custom flags/data
   * under its manifest id. YRT reads escalating-harm / escalating-defense
   * flags off `extras.yrt.escalates` / `extras.yrt.escalatesDefense`.
   * Consumers read through `foeExtraFlag(def, 'yrt', 'escalates')`
   * (see apps/web/src/lib/foeExtras.ts) so core code stays extension-agnostic.
   */
  extras?: Record<string, unknown>,
}
```

---

## Foe Catalogue

Static JSON data served via:

- **API**: `GET /api/v1/catalogue/foes` (public, cached with ETag)
- **BFF proxy**: `GET /api/catalogue/foes`
- **Client store**: `foeStore.svelte.ts`

Sources: Ironsworn core, Delve supplement, Yrt homebrew. Each foe's `source` (`base` / `delve` / `yrt`) is read from the foe definition (with id-prefix fallback in `foeStore.foeSource()`).

The **Delve** and **YRT** [expansion toggles](expansion-toggles.md) filter which foes appear in the picker:

- Delve off → foes from `foes_delve.json` are hidden in `FoePickerDialog`
- YRT off → foes from `extensions/yrt/foes/foes.json` are hidden, and the entries in `extensions/yrt/foes/overrides.json` (hidden flags, addenda, renames, scales) no longer apply to base foes

`findFoe(id)` is **not** filtered — existing `FoeEncounter` records keep resolving regardless of toggle state. See [data-schema.md § Foe Overrides](data-schema.md#foe-overrides-expansion-extension-mechanism) for the override file format.

### Ranks & Mechanics

| Rank        | Progress/Hit | Harm/Strike |
| ----------- | ------------ | ----------- |
| Troublesome | 12           | 1           |
| Dangerous   | 8            | 2           |
| Formidable  | 4            | 3           |
| Extreme     | 2            | 4           |
| Epic        | 1            | 5           |

### Quantities

- **Solo** — base rank, one foe
- **Pack (2-4)** — +1 rank adjustment
- **Horde (5+)** — +2 rank adjustment

---

## UI Structure

The Foes area (`apps/web/src/lib/components/v2/FoesArea.svelte`) shows one encounter at a time:

- **Header** — the switcher (`Combobox`) lists the encounters, each with its foe's nature glyph and colour, and its **+ New foe…** action opens FoePickerDialog. The gear opens `FoeOptionsDialog` (rename — the encounter's `customName` — and delete). Deleting the last foe still in the fight ends it, as vanquishing it would (`endFightIfOver` in `commands/run.svelte.ts`): initiative back to None, logged.
- **Core** tab:
  - Pill row: nature → rank → quantity → the chosen variant's label, for a foe with variants (its heading in the tooltip) → harm ("Harm: N ↑" italic when escalating, the rule in its tooltip: `harmRule` in `foeExtras.ts`) → progress (↓ italic when defense active; a shield after it for a foe whose defense escalates, `DefenseMark`, its tooltip the rule: `progressRule`); a web after the harm for a foe that ensnares (`EnsnareMark`); the harm reads "Stress: N" with a ghost after it for a foe that haunts (`harmLabel`, `HauntMark`); a spiral after the harm for a foe that confuses (`ConfuseMark`); a heart after the progress for a foe that regenerates (`RegenerateMark`); the foe picker's and the foe roll's pill rows show the same, an escalating foe's harm there reading "1 ↑"
  - **Active** / **Vanquished** status toggle, logged as `/foe.vanquished++` would be ("Raider — Vanquished / Vanquished: Yes"). Vanquishing the last foe still active ends the fight: every character's initiative goes back to None, logged (see [character-sheet.md](character-sheet.md#initiative))
  - 10-box progress track (`ProgressTrackPanel`); its +/− buttons mark `progressPerHit − currentDefense` ticks and stay enabled by track state alone (defense only changes the step). A ± or a box is logged as `/foe.progress` would log it: "Raider — Progress / Progress: 0 boxes → 2 boxes (+1 mark)"
  - **Escalating Harm** row (− / value / + / cap) when `foeExtraFlag(foeDef, 'yrt', 'escalates')` — tracks `currentHarm`, the foe's `harm` value (`/foe.harm++`), logged "Harm: 1 → 2 (+1)"
  - **Escalating Defense** row (− / value / + / cap) when `foeExtraFlag(foeDef, 'yrt', 'escalatesDefense')` — tracks `currentDefense`, the foe's `defense` value (`/foe.defense++`), logged the same way
  - Each goes through the change pipeline (`changeValue`, [change-rules.md](change-rules.md#changes-made-on-screen)); the caps are `escalatingHarmMax` and `escalatingDefenseMax` in `commands/run.svelte.ts`
- **Description** tab: the portrait floated right of the description (`FoeImageCarousel`, dots only, swipe for the next image; click opens the gallery `Lightbox` at the image shown, with its caption), with any active expansion's addendum (`resolveFoeDescription`), then features, drives, and tactics

### FoePickerDialog

- Searchable grid of foe tiles filtered by name and nature
- Two modes:
  - **Encounter mode**: pick foe → confirm with quantity selector (and, for a foe with `variants`, a radio group under its heading, the first option chosen until another is; the pills show the foe as it would fight with it) → adds encounter, its `variant` the option chosen
  - **Denizen mode** — pick foe → immediately returns the foe's id (the site's denizen cell shows its name)

---

## Active foe

The encounter open in the Foes area is the active foe: FoesArea publishes it with `setActiveFoeId()` (`activeContext.svelte.ts`). The Moves dialog (wired in `+layout.svelte`) reads it for foe conditions (`hasFoe`, which moves like Strike and Clash require), the foe's harm, and the combat progress roll; the command bar shows it as a chip in its nature colour and points `/foe.…` commands at it. A vanquished encounter counts as no foe. Initiative belongs to the character, on the sheet's Core tab (see [character-sheet.md](character-sheet.md#initiative)).

---

## Escalating Mechanics (YRT Extension)

A foe's mechanics in a fight are its definition's with its encounter's variant laid over them (`encounterFoe(enc)` in `foeStore.svelte.ts`): the marks, pills and tooltips, the harm it deals, ticks per mark, the escalation caps, and the `foe.*` flags YRT's rules read. The catalogue (the picker before a choice, the bestiary) reads the plain definition. See [Yrt extension docs § Foe variants](../extensions/yrt/README.md#foe-variants).

Two optional escalating mechanics extend base foes. Both are additive — they don't replace any core Ironsworn rules and can coexist on the same foe.

### Escalating Harm (`extras.yrt.escalates: true`)

The foe's harm starts at 1 and increases on each Miss. Cap = effective rank + 1 (Troublesome = 2, Dangerous = 3, Formidable = 4, Extreme = 5), capped at 5 for Epic.

- **+** button increases harm (on Miss)
- **−** button decreases harm (on Strong Hit recovering)
- Current value stored as `enc.currentHarm` (absent = 1)
- Pill shows `Harm: N ↑` in italic red when active
- It's the harm the foe deals: Endure Harm's amount in the Moves dialog, the harm links in a move's outcome and `/health-=harm` all read it instead of the rank's (`encounterHarm` in `foeStore.svelte.ts`)

See [Yrt extension docs § Escalating Harm](../extensions/yrt/README.md#escalating-harm-yrt-extension) for full spec.

### Escalating Defense (`extras.yrt.escalatesDefense: true`)

The foe's armor builds up on each Miss, reducing progress ticks per mark. Defense starts at 0 and increases by 1 on each Miss. Max = `FOE_RANKS[effectiveRank].progressPerHit − 1` (Troublesome = 11, Dangerous = 7, … Epic = 0). Ticks per progress mark = `progressPerHit − currentDefense` (minimum 1).

- **+** button increases defense by 1 on a Miss (armor consolidates)
- **−** button decreases defense by 1 (armor recovers)
- Current value stored as `enc.currentDefense` (absent = 0)
- Progress pill shows `Progress: N ↓` in italic blue when defense > 0; N = ticks per mark
- Progress buttons always enabled per normal track rules; mark/unmark `progressPerHit − currentDefense` ticks

See [Yrt extension docs § Escalating Defense](../extensions/yrt/README.md#escalating-defense-yrt-extension) for full spec.

---

## Components

| Component        | File                                 | Purpose                                            |
| ---------------- | ------------------------------------ | -------------------------------------------------- |
| FoesArea         | `components/v2/FoesArea.svelte`      | The Foes area: switcher, Core and Description tabs |
| FoeOptionsDialog | `components/FoeOptionsDialog.svelte` | Rename and delete an encounter                     |
| FoePickerDialog  | `components/FoePickerDialog.svelte`  | Foe selection dialog                               |

## Stores

| Store          | File                       | Purpose                      |
| -------------- | -------------------------- | ---------------------------- |
| encounterStore | `encounterStore.svelte.ts` | Encounter CRUD + persistence |
| foeStore       | `foeStore.svelte.ts`       | Foe catalogue data + lookups |
