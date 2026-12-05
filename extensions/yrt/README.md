# Yrt Homebrew Data Extensions

This document describes data format extensions specific to the **Yrt** homebrew setting. These extend the base formats documented in [data-schema.md](../../docs/data-schema.md).

---

## Mana Resource

Yrt adds a **mana** resource to characters, representing Conclave spellcraft fuel (mana seeds).

| Resource | Range | Color             |
| -------- | ----- | ----------------- |
| `mana`   | 0–10  | amber (`#f59e0b`) |

Mana is a value like any other, so a link changes it with a command
(markup in content is markdown with command links: never raw HTML):

```
[−1 mana](/mana--)
[+2 mana](/mana+=2)
```

It's held to its declared range (0–10), and typed in the command bar the same
way (`/mana`, `/mana+=2`).

---

## Character fields

YRT adds three fields to every character (`fields` in
`extension.json`; see [character-fields.md](../../docs/character-fields.md)),
shown under a YRT heading at the bottom of the sheet's Core tab and in New
Character, each with a d6. They follow the core rules' Region of origin,
whose options and roll YRT replaces with its own regions through its
`supersedesOracles` entry (`region` → `yrtRegion`); Religion rolls on the
column for that region's country.

| Field    | Id              | Kind     | Rolled from                                                                                                         |
| -------- | --------------- | -------- | ------------------------------------------------------------------------------------------------------------------- |
| Religion | `religion`      | dropdown | Character: Religion (`yrtReligion`), on the column for the Region of origin's country; options are the rows' `name` |
| Touched  | `touched`       | dropdown | Character: Touched (`yrtTouched`), its `className`: Pure, Prime, Second, Third or Feral                             |
| Animal   | `touchedAnimal` | string   | Character: Touched Aspect (`yrtAnimal`); hidden, and cleared (`clearWhenHidden`), while Touched is Pure             |

New Character rolls whichever are left empty when the player clicks Create,
and writes none of them into the background. The Touched features are still
rolled into the background (as a list under **Touched features**) when that
box in "Randomize the rest" is ticked, since how many depends on the level.
NPCs roll Touched and religion into their notes as before.

## Touched Assets

The Touched are characters physically altered by manite exposure. Touched assets use the `"Touched"` category, share an exclusive group, need a touched level of Prime or higher, and gate their abilities by the character's Touched field:

```json
{
  "id": "path/yrt-touched-feline",
  "name": "Touched, Feline",
  "category": "Touched",
  "summary": "One-line summary shown in the picker tile.",
  "postamble": "Your touched value determines how many abilities you may use: Prime: 1; Second: 2; Third or Feral: all 3.",
  "preconditions": "touched >= prime",
  "exclusiveGroup": "touched",
  "abilityMaxByField": { "touched": { "pure": 0, "prime": 1, "second": 2, "third": 3, "feral": 3 } },
  "characterFields": ["touched", "touchedAnimal"],
  "abilities": [ ... ]
}
```

| Field               | Type   | Description                                                                                                                                                                                       |
| ------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `preconditions`     | array  | `touched` at least 1: the picker fades every Touched asset for a Pure character ("Requires Touched: Prime or higher").                                                                            |
| `exclusiveGroup`    | string | Limits the character to owning one asset of this group at a time. All Touched assets set this to `"touched"`. Attempting to add a second Touched asset shows a user-facing error.                 |
| `abilityMaxByField` | object | Keyed by the character's `touched` field: Prime = 1, Second = 2, Third/Feral = 3. Lowering the level on the sheet unmarks the abilities above the new limit, keeping the first ones, and logs it. |
| `characterFields`   | array  | The card shows the character's level and animal as a line of text ("Second · Wolf"); the chit on the sheet is named for the animal.                                                               |

**Preamble / postamble placement for Touched assets:**

- `preamble`: shown **before** the ability checkboxes (prerequisite or flavour note)
- `postamble`: shown **after** the ability checkboxes (used for the "how many abilities you may use" note, since it belongs logically after the list)

**Level-gated abilities:** A Prime character may use one ability, Second two, Third or Feral all three. A character whose touched level is Pure cannot use a Touched asset: setting a character to Pure keeps their Touched asset, with every ability unmarked, faded on the sheet and marked as unusable on its card, where they can delete it. The UI disables unchecked boxes when the character is at their level cap and shows a tooltip explaining why.

**Exclusive group:** Only one Touched asset may be active at a time. Adding a second Touched asset while one is already owned shows an error message directing the player to remove the existing one first.

Unlike Paths, Touched assets start with no ability checked (see [data-schema.md: Auto-Enabled Abilities](../../docs/data-schema.md#auto-enabled-abilities)): the player marks the ones their level allows.

The level and animal used to live on each Touched asset (a Level dropdown and an Animal box). Characters saved before the move get them copied into their fields on load.

Touched assets are defined in `assets/assets.json`.

---

## Ritual Assets with Cantrips

Some Yrt ritual assets include a cantrip system: minor magical effects that don't require a move roll. Cantrips are unlocked as abilities are marked.

```json
{
  "id": "ritual/yrt-cantrip",
  "name": "Cantrip",
  "category": "Ritual",
  "description": "Optional narrative text shown on the asset card between preamble and the ability list.",
  "cantrips": [
    { "key": "tidy-clean",    "name": "Tidy/Clean",    "desc": "Clean or create a minor mess on a surface." },
    { "key": "mark-unmark",   "name": "Mark/Unmark",   "desc": "Place or remove a small symbol or mark." },
    { "key": "mute-amplify",  "name": "Mute/Amplify",  "desc": "Mute or amplify a small sound." },
    { "key": "freshen-spoil", "name": "Freshen/Spoil", "desc": "Freshen or spoil a small quantity of food/drink." },
    { "key": "warm-chill",    "name": "Warm/Chill",    "desc": "Warm or cool a small object or liquid." },
    …
  ],
  "cantripSlots": [2, 2, 2],
  "abilities": [ ... ]
}
```

| Field             | Type              | Description                                                                                                                                                                                                                                            |
| ----------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `description`     | string (markdown) | Extended narrative text displayed on the card between `preamble` and the ability checkboxes. Used for Conclave Ritual lore and usage guidance. Supports markdown (`**bold**`, lists) and the `[label](scheme:args)` interactive-link DSL: no raw HTML. |
| `cantrips`        | array             | Pool of available cantrip definitions                                                                                                                                                                                                                  |
| `cantrips[].key`  | string            | Unique cantrip identifier (kebab-case)                                                                                                                                                                                                                 |
| `cantrips[].name` | string            | Display name                                                                                                                                                                                                                                           |
| `cantrips[].desc` | string            | Short description of the effect                                                                                                                                                                                                                        |
| `cantripSlots`    | array of numbers  | Number of cantrip slots unlocked per ability tier (e.g., `[2, 2, 2]` = 2 slots per ability, 6 total when all marked)                                                                                                                                   |

The character selects cantrips from the pool to fill their available slots. Unlocking more abilities opens more slots. Unmarking one (in the asset dialog, or a Touched level lowered) drops the picks past the slots left, the last picked first, logged: "Dropped Mute/Amplify and Freshen/Spoil: 2 cantrips left."

**Preamble / postamble / description placement for Ritual assets:**

The card renders content in this order:

1. `preamble`: prerequisite or flavour text (e.g., "If you are a Conclave ritualist.")
2. `description`: extended narrative / usage guidance (Yrt-specific, markdown + DSL)
3. Ability checkboxes (3 rows)
4. Cantrip / selectable-list section (if `cantrips` / `cantripSlots` are present)
5. Difficulty Factors collapsible (if `inspectionFactors` is present: Conclave Rituals only)
6. `postamble`: explanatory note that belongs logically after the ability list

Ritual assets follow the same auto-enable convention as Paths: the first ability starts checked on acquisition (see [data-schema.md: Auto-Enabled Abilities](../../docs/data-schema.md#auto-enabled-abilities)).

---

## Yrt Oracles

Yrt adds twelve oracle tables in `oracles/`, each tagged `"source": "yrt"` and
grouped in the Ask dialog by `category`. Rows are `topRange` + `value` unless
noted.

### Settlement & location

| Oracle                           | Key                        | Category   | Description                                                                                                                                                                                                                                |
| -------------------------------- | -------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Location: Region                 | `yrtRegion`                | Location   | The 22 Yrt-world regions, ordered by land type and frequency-weighted (settled lands roll most often, remote least). Each row carries a `type` (Settled / Boundary / Remote) shown as its own column. **Replaces the base Region oracle.** |
| Settlement: Type                 | `yrtSettlementType`        | Settlement | Scale and purpose (Stead → Hold), rolled against the settlement's land tier (a `columnSelect` table). The preamble maps Yrt regions to Settled / Boundary / Remote lands. **Replaces the Lodestar Settlement: Type oracle.**               |
| Location: Settlement Landmark    | `yrtCityTownLocation`      | Location   | A point-of-interest inside a settlement, town, or city (75 entries).                                                                                                                                                                       |
| Location: Settlement Waypoint    | `yrtSettlementWaypoint`    | Location   | A location, discovery, or event when you _Undertake a Journey_ through a settlement.                                                                                                                                                       |
| Location: Settlement Peril       | `yrtSettlementPeril`       | Location   | A perilous event or complication on a settlement journey (a miss).                                                                                                                                                                         |
| Location: Settlement Opportunity | `yrtSettlementOpportunity` | Location   | An unexpected, beneficial event on a settlement journey (a strong hit with a match).                                                                                                                                                       |

### Character & setting

| Oracle                         | Key               | Category  | Description                                                                                          |
| ------------------------------ | ----------------- | --------- | ---------------------------------------------------------------------------------------------------- |
| Character: Touched             | `yrtTouched`      | Character | A Touched character: social class, animal aspect, and features.                                      |
| Character: Touched Features    | `touchedFeatures` | Character | A specific supernatural feature for a Touched character.                                             |
| Character: Freeport Occupation | `freeportDenizen` | Character | A random occupation for an NPC in Freeport or another large town/city (structured value: see below). |
| Character: Touched Aspect      | `yrtAnimal`       | Character | The Touched animal-type aspect of a character.                                                       |
| Magic: Mana Backlash           | `manaBacklash`    | Move      | A mana-specific backlash cost when magic goes wrong.                                                 |

> **Supersession.** When YRT is enabled it hides the base `region` and the
> Lodestar `storyRegion` / `settlementType` / `settlementCondition` oracles and
> stands in with the YRT versions (including `yrtStoryRegion`), via
> `suppressesOracles` in `extension.json` (see
> [docs/extensions.md: Oracle supersession](../../docs/extensions.md)).

### Freeport Occupation (structured values)

The Freeport Occupation oracle uses structured `value` objects instead of plain strings:

```json
{
  "key": "freeportDenizen",
  "data": [
    {
      "topRange": 5,
      "value": {
        "type": "Merchant",
        "notes": "Sells common goods and supplies",
        "salary": "2 supply/season",
        "count": "1d6"
      }
    }
  ]
}
```

| Value Field | Type   | Description                        |
| ----------- | ------ | ---------------------------------- |
| `type`      | string | Denizen occupation or role         |
| `notes`     | string | Additional details                 |
| `salary`    | string | Cost to hire                       |
| `count`     | string | Dice expression for number present |

---

## Yrt Moves

Yrt adds two moves in `moves/`, tagged `"category": "Yrt"`:

| Move                 | Trigger                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| Cast Conclave Ritual | When you attempt to cast a Conclave ritual: examine it to sum its difficulty factors, then roll. |
| Craft an Item        | When you use your skill to craft an item, drawing on your training.                              |

_Cast Conclave Ritual_ pairs with the Conclave-ritual assets' Difficulty Factors
(`inspectionFactors`) and the **Mana Backlash** oracle on a miss.

---

## Yrt Foes

> **`foes/foes.json` is hand-authored here.** It is the canonical source for the
> YRT bestiary, like `moves/`, `assets/` and `oracles/`: edit it in this repo.
> The private **yrt-vault** repo renders a read-only Markdown view of it, one note
> per foe with the illustrations from `foes/images/`, using its own `npm run ref`.
> That view is generated from this repo and is never written back; nothing here
> depends on the vault.

Yrt-specific foes are defined in `foes/foes.json`, using the same format as base Ironsworn and Delve foes (see [data-schema.md: Foes](../../docs/data-schema.md#foes)). Their IDs use the `yrt/` prefix:

```json
{
  "id": "yrt/mana-wraith",
  "name": "Mana Wraith",
  "rank": 3,
  "nature": "Horror",
  ...
}
```

### Scales and solitary foes

A foe whose threat doesn't come from its numbers carries a `scale` in place of Solo / Pack / Horde (see [data-schema.md: Foe Object Fields](../../docs/data-schema.md#foe-object-fields)): a heading and two or three tiers. Its `rank` is the lowest tier's, and each tier above adds one rank. The dire beasts scale by size, because the nearer the Azure source the bigger they grow. The Carrion Mound and the Rotwell grow too. The Witherwind scales by strength, the Drowning Eye by age, and the Whispering Stones by how many still stand:

| Foe                   | Heading  | Tiers                                                                       |
| --------------------- | -------- | --------------------------------------------------------------------------- |
| Fandi Skarab          | Size     | Cat-sized (Troublesome), Dog-sized (Dangerous), Pony-sized (Formidable)     |
| Fosi Skarab           | Size     | Dog-sized (Dangerous), Cart-sized (Formidable)                              |
| Kapuch                | Size     | Hand-sized (Troublesome), Cloak-wide (Dangerous), Blanket-wide (Formidable) |
| Carrion Mound         | Size     | Dog-sized (Formidable), Cart-sized (Extreme), Paddock-wide (Epic)           |
| Rotwell               | Size     | Well (Formidable), Pond (Extreme)                                           |
| Witherwind            | Strength | Squall (Extreme), Storm (Epic)                                              |
| Drowning Eye          | Age      | Waning (Formidable), Young (Extreme)                                        |
| The Whispering Stones | Extent   | A few stones (Formidable), A full ring (Extreme)                            |

```json
"rank": 1,
"scale": { "heading": "Size", "tiers": ["Cat-sized", "Dog-sized", "Pony-sized"] }
```

A foe that is one of a kind, or a place, sets `"solitary": true` instead. The selector shows Solitary and the foe keeps its base rank: the Locus, Greatmask, War Pile, Vow Walker and Mask Risen.

### Foe overrides

`foes/overrides.json` re-contextualizes base and Delve foes for the Yrt setting without duplicating them. Each entry keys a base foe id and adds an `addendum` (a Yrt-specific lore note shown on the foe card), sets `present: false` to hide the foe, or both. An entry can also rename the foe (`name`: the Giant is the Altan, the Varou the Lupan, the Merrow the Marpopolo, the Blood Thorn the Sangodorn) or give it a `scale`: the Sangodorn takes a Size of Plant (Dangerous), Patch (Formidable), Stand (Extreme). 58 base and Delve foes carry Yrt overrides. Mirrors the foe-override format in [data-schema.md](../../docs/data-schema.md#foe-overrides-expansion-extension-mechanism).

### Escalating Harm (YRT Extension)

Some Yrt foes inflict harm that starts low and worsens the longer the character fails to deal with them, rather than having a fixed harm value determined by rank. This is declared with the `escalates` flag on the foe definition, and tracked per-encounter with `currentHarm`.

#### Foe definition fields

| Field                      | Type    | Description                                                                                                                                                                                                                                                    |
| -------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `escalates`                | boolean | When `true`, the foe's harm is variable. The Foes area's Core tab adds an Escalating Harm +/− counter, and its Harm badge reads `Harm: N ↑`.                                                                                                                   |
| `harmSticks`               | boolean | _(Optional)_ When `true`, the harm can't be shaken loose: the `harm-shaken-loose` rule passes over the foe, and the Harm badge's rule says so. Only what `escalatingHarm.removal` names takes it off. The Fandi Skarab's caustic; the Tainted's Crimson burns. |
| `escalatingHarm`           | object  | _(Optional)_ Metadata documenting escalation rules for reference. Not read by the app at runtime: the UI derives caps from `effectiveRank`.                                                                                                                    |
| `escalatingHarm.startHarm` | number  | Starting harm value (always `1`).                                                                                                                                                                                                                              |
| `escalatingHarm.trigger`   | string  | Narrative trigger key (e.g., `"miss"`).                                                                                                                                                                                                                        |
| `escalatingHarm.rankCaps`  | object  | Maps rank number → maximum harm (e.g., `{ "1": 2, "2": 3, "3": 4, "4": 5, "5": 5 }`).                                                                                                                                                                          |
| `escalatingHarm.removal`   | string  | Prose description of how to remove the foe and reset escalation.                                                                                                                                                                                               |

```json
{
  "id": "yrt/necrotic-sea-hare",
  "name": "Necrotic Sea Hare",
  "escalates": true,
  "rank": 1,
  "escalatingHarm": {
    "startHarm": 1,
    "trigger": "miss",
    "rankCaps": { "1": 2, "2": 3, "3": 4, "4": 5, "5": 5 },
    "removal": "Sustained heat, concentrated Luminous mana, or saturated salt solution."
  }
}
```

#### Encounter runtime state

| Field         | Type   | Description                                                                                             |
| ------------- | ------ | ------------------------------------------------------------------------------------------------------- |
| `currentHarm` | number | Current harm level. Stored on `FoeEncounter`. Absent = `1`. Persisted with the character via auto-save. |

#### Harm cap by effective rank

The Foes area (`FoesArea.svelte`) derives the escalation ceiling from the encounter's `effectiveRank` (after quantity adjustment):

| Effective Rank  | Cap |
| --------------- | --- |
| 1 – Troublesome | 2   |
| 2 – Dangerous   | 3   |
| 3 – Formidable  | 4   |
| 4 – Extreme     | 5   |
| 5 – Epic        | 5   |

#### Game mechanic

- Harm starts at **1** regardless of rank.
- It's the harm the foe deals: Endure Harm against it in the Moves dialog starts at `currentHarm`, and a move's harm links and `/health-=harm` take it, not the rank's harm.
- On every **Miss**, `currentHarm` rises by 1, up to the rank cap. YRT's `escalating-harm` rule (extension.json `rules`) does it after any miss against such a foe, `/foe.harm++`, logged "Sea Hare — Harm: 1 → 2 (Escalating Harm)"; at its cap it stays. The **+** and **−** buttons adjust it by hand.
- On a **Strong Hit when Enduring Harm**, the player may narrate shaking the foe loose (for the Sea Hare, one of the swarm removed): `currentHarm` comes down by 1. YRT's `harm-shaken-loose` rule offers it in the log while harm is above 1: "Escalating Harm / Sea Hare: you shake one loose. −1 harm", the link running `/foe.harm--`. The − button lowers it by hand. A foe with `harmSticks` gets no such offer (the rule's condition is `!foe.harmSticks`): for the Fandi Skarab only water takes the harm off, and the − button is how you mark it.
- The counter resets to 1 only when the foe is fully removed **and** the contact site treated. Killing the creature while attached does not reset: use the − button to reflect partial treatment.
- The Harm badge in the pills row shows the current value (`Harm: N ↑`) in italic red while escalation is active, distinguishing it from the static harm badge on non-escalating foes.
- The Harm badge's "↑" is the cue that harm escalates; hovering or tapping it shows the rule. In the foe picker and the foe roll the Harm pill reads `1 ↑`, with the same tooltip.

---

### Escalating Defense (YRT Extension)

Some Yrt foes carry a Gray-mana defense that builds up on each miss, making progress progressively harder to mark. The defense starts at 0 and increases by 1 on each Miss. This is declared with `escalatesDefense` on the foe definition and tracked per-encounter with `currentDefense`.

#### Foe definition fields

| Field                            | Type    | Description                                                                                                                                                         |
| -------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `escalatesDefense`               | boolean | When `true`, the foe has an escalating defense. The Foes area's Core tab adds an Escalating Defense +/− counter and shows a `Progress: N ↓` badge when defense > 0. |
| `escalatingDefense`              | object  | _(Optional)_ Metadata documenting defense rules for reference. Not read by the app at runtime: the UI derives caps from `effectiveRank`.                            |
| `escalatingDefense.startDefense` | number  | Starting defense value (always `0`).                                                                                                                                |
| `escalatingDefense.trigger`      | string  | Narrative trigger key (e.g., `"miss"`).                                                                                                                             |
| `escalatingDefense.rankCaps`     | object  | Maps rank → max defense value (= `progressPerHit − 1`): `{ "1": 11, "2": 7, "3": 3, "4": 1, "5": 0 }`.                                                              |
| `escalatingDefense.minimum`      | number  | Minimum defense value (always `0`).                                                                                                                                 |
| `escalatingDefense.removal`      | string  | Prose description of what happens when the encounter ends.                                                                                                          |

```json
{
  "id": "yrt/tomb-walker",
  "name": "Tomb Walker",
  "escalatesDefense": true,
  "escalatingDefense": {
    "startDefense": 0,
    "trigger": "miss",
    "rankCaps": { "1": 11, "2": 7, "3": 3, "4": 1, "5": 0 },
    "minimum": 0,
    "removal": "When the encounter ends or the foe is defeated, the lattice collapses and defense resets to 0."
  }
}
```

#### Encounter runtime state

| Field            | Type   | Description                                                                                                                                                                       |
| ---------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `currentDefense` | number | Current defense level. Stored on `FoeEncounter`. **Absent = 0** (starts at zero, increases on each miss). Max = `progressPerHit − 1`. Persisted with the character via auto-save. |

#### Defense max by effective rank

Max defense = `progressPerHit − 1`, ensuring ticks per mark never drop below 1.

| Effective Rank  | progressPerHit | Max defense |
| --------------- | -------------- | ----------- |
| 1 – Troublesome | 12             | 11          |
| 2 – Dangerous   | 8              | 7           |
| 3 – Formidable  | 4              | 3           |
| 4 – Extreme     | 2              | 1           |
| 5 – Epic        | 1              | 0           |

#### Game mechanic

- Defense starts at **0** (no armor).
- On a **Miss**, `currentDefense` rises by 1 (armor consolidates): each mark of progress is a tick less. YRT's `escalating-defense` rule (extension.json `rules`) does it after any miss against such a foe, `/foe.defense++`, logged "Tomb Walker: Defense 0 → 1 (Escalating Defense)"; at its max it stays. The **+** button raises it by hand.
- To recover, press **−** to decrease `currentDefense` by 1 (minimum 0).
- Ticks per **Mark Progress** = `progressPerHit − currentDefense` (minimum 1). As defense grows, each progress mark puts in fewer ticks.
- The pill row shows `Progress: N ↓` in italic blue when `currentDefense > 0`, where N is the current ticks-per-mark value.
- The Progress badge and the foe picker's and foe roll's Progress pills carry a shield after the value (`DefenseMark.svelte`, Font Awesome Pro `shield` regular, in the pill's colour), their tooltip the rule (`progressRule`).
- Defense resets to 0 when the foe is defeated or the encounter ends.

### Ensnaring (YRT Extension)

Some Yrt foes catch you in glue or web: every setback against them also costs momentum. Declared with the `ensnares` flag on the foe definition (`extras.yrt.ensnares`). No per-encounter state.

#### Foe definition fields

| Field      | Type    | Description                                                                                                                           |
| ---------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `ensnares` | boolean | When `true`, YRT's `ensnaring` rule takes −1 momentum on every Pay the Price against the foe, and its harm is marked with a web icon. |

#### Game mechanic

- YRT's `ensnaring` rule (extension.json `rules`) runs `/momentum--` after a **Miss** on any roll against the foe, or a **Weak Hit** on Clash: the rolls whose outcome is Pay the Price. Its condition is `foe.ensnares & !move/endure-harm & !move/endure-stress & (miss | move/clash & weak)`, so the Endure Harm or Endure Stress roll that pays the price doesn't take momentum a second time.
- The Harm badge, the foe picker's and the foe roll's Harm pill carry a web icon after the harm (`EnsnareMark.svelte`, Font Awesome Pro `spider-web`, in the badge's colour), after the `↑` of escalating harm when a foe has both; the tooltip gives the rule (`ENSNARE_RULE`).
- At −6 momentum, further loss is the core Face a Setback move.

### Haunting (YRT Extension)

Some Yrt foes attack the spirit, not the body: Pay the Price against them is Endure Stress in place of Endure Harm. Declared with the `haunts` flag on the foe definition (`extras.yrt.haunts`). No per-encounter state.

#### Foe definition fields

| Field    | Type    | Description                                                                                                                      |
| -------- | ------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `haunts` | boolean | When `true`, YRT's `haunting` rule offers Endure Stress on every Pay the Price against the foe, and its harm badge reads Stress. |

#### Game mechanic

- YRT's `haunting` rule (extension.json `rules`) offers Endure Stress after a **Miss** on any roll against the foe, or a **Weak Hit** on Clash. Its condition is `foe.haunts & !move/endure-harm & !move/endure-stress & (miss | move/clash & weak)`, the same as Ensnaring's.
- Endure Stress takes the foe's harm as stress (`-harm spirit` in the move resolves to the foe's harm).
- The Harm badge and the foe picker's and foe roll's Harm pill read **Stress: N** (`harmLabel`) with a ghost after the value (`HauntMark.svelte`, Font Awesome Free `ghost`, in the badge's colour), and the tooltip gives the rule (`HAUNT_RULE`).
- A move rolled against the foe logs its Endure Harm links as **Endure Stress** (`hauntLinks` in `moveRoll.ts`; "(1 harm)" after one reads "(1 stress)"), Pay the Price's "It is harmful" included. Text that already offers Endure Stress beside Endure Harm, as Face Danger's weak hit does, is left as written.

### Regeneration (YRT Extension)

Some Yrt foes close their wounds over as you fight them. Declared with the `regenerates` flag on the foe definition (`extras.yrt.regenerates`). No per-encounter state: it works on the foe's progress.

#### Foe definition fields

| Field         | Type    | Description                                                                                                           |
| ------------- | ------- | --------------------------------------------------------------------------------------------------------------------- |
| `regenerates` | boolean | When `true`, YRT's `regeneration` rules clear progress on every miss against the foe, and a heart marks its progress. |

#### Game mechanic

- On every **Miss** against the foe, the progress on its track comes down by itself: 1 tick at Troublesome or Dangerous, 2 at Formidable, Extreme or Epic (its effective rank, after quantity; `regenerationTicks` in `foeExtras.ts`). It never goes below 0.
- Two rules do it, split by rank: `regeneration` (`miss & foe.regenerates & foe.rank < 3`, `/foe.progress-=1t`) and `regeneration-deep` (`foe.rank >= 3`, `/foe.progress-=2t`), each change logged with "(Regeneration)" as its reason. `foe.rank` is the foe's effective rank, 1 to 5.
- The Progress badge and the foe picker's and foe roll's Progress pill carry a heart after the value (`RegenerateMark.svelte`, the app's Font Awesome Pro heart, in the badge's colour), and the tooltip gives the rule (`REGENERATE_RULE`).

### Confusion (YRT Extension)

Some Yrt foes scramble you: every miss against them puts a penalty on your next roll. Declared with the `confuses` flag on the foe definition (`extras.yrt.confuses`). Its state lives on the character, not the encounter.

#### Foe definition fields

| Field      | Type    | Description                                                                                                                 |
| ---------- | ------- | --------------------------------------------------------------------------------------------------------------------------- |
| `confuses` | boolean | When `true`, YRT's `confusion` rules put a penalty on the roller's next roll after every miss, and a spiral marks its harm. |

#### Game mechanic

- On every **Miss** against the foe, the roller's next action roll takes −1, or −2 at Extreme or Epic (`confusionPenalty` in `foeExtras.ts`). Two rules do it: `confusion` (`miss & foe.confuses & foe.rank < 4`, `/nextRoll--`) and `confusion-deep` (`foe.rank >= 4`, `/nextRoll-=2`).
- `nextRoll` is a core character value (`data.nextRoll`, −5 to 5, absent 0), saved with the character. The next action roll, in the Moves dialog or the dice roller, takes it into its score and clears it (`takeNextRoll` in `moveRoll.ts`), and its roll line shows it: "1d6 [4] + iron[2] + next roll[−1] = 5". The Moves dialog's formula shows it before the roll. Two misses before an action roll (a progress roll's miss, say) add up.
- The Harm badge and the foe picker's and foe roll's Harm pill carry a spiral after the value (`ConfuseMark.svelte`, "spiral" by Jaya99 from Noun Project, CC BY 3.0, in the badge's colour), and the tooltip gives the rule (`CONFUSE_RULE`).

### Foe variants

A foe can be met in more than one form, chosen when it's added to the Foes area: its `variants` (see [data-schema.md: Foe Object Fields](../../docs/data-schema.md#foe-object-fields)). The picker shows them under their heading, beside the quantity, the first chosen until another is; the encounter stores the choice as `variant`, and the Foes area shows its label among the pills. Each option's `extras` is laid over the foe's own for that encounter, so a variant turns the mechanics above on and off. The Tainted's variant is its predominant taint:

| Option   | Mechanics                                            |
| -------- | ---------------------------------------------------- |
| Amber    | Confusion                                            |
| Crimson  | Escalating Harm; it sticks (cold water takes it off) |
| Gray     | Escalating Defense                                   |
| Verdant  | Ensnaring                                            |
| Azure    | Regeneration                                         |
| Luminous | none: it feels no pain and never retreats            |
| Black    | Escalating Harm                                      |

```json
"variants": {
  "heading": "Predominant taint",
  "options": [
    { "id": "amber", "label": "Amber", "extras": { "yrt": { "confuses": true } } },
    { "id": "luminous", "label": "Luminous" }
  ]
}
```

---

## Rarity Display Convention

All rarity names are displayed with the `RARITY:` prefix in the Iron Ledger UI: both on the asset card's rarity checkbox label and in session log entries. This applies to Ironsworn, Delve, and Yrt rarities alike.

Examples in the log:

- `Rarity acquired: **RARITY: Hawk's Eye Bow** for **Archer** −3 experience`
- `Rarity removed: **RARITY: Hawk's Eye Bow** from **Archer**`

This prefix is added by the UI (`AssetCard.svelte`) and does **not** appear in the source JSON `name` field.

---

## Yrt Assets

Yrt-specific assets live in `assets/assets.json`, using the same base format as Ironsworn and Delve assets (see [data-schema.md: Assets](../../docs/data-schema.md#assets)). The current set (12 assets + 1 rarity):

| Asset                 | Category | Summary                                                                    |
| --------------------- | -------- | -------------------------------------------------------------------------- |
| Touched, Salamandrine | Touched  | Wounds that knit closed, skin that breathes underwater, a slow metabolism. |
| Touched, Feline       | Touched  | Night-hunter senses, impossible leaps, predator stealth.                   |
| Touched, Porcine      | Touched  | An unerring nose for hidden threats, iron constitution, danger instinct.   |
| Touched, Bovine       | Touched  | An unstoppable charge, an unbreakable will, a voice that bends a room.     |
| Touched, Ursine       | Touched  | A looming presence, crushing strength, a body that shrugs off blows.       |
| Touched, Hircine      | Touched  | Surefooted on lethal heights; a gut that shrugs off poison and rot.        |
| Cantrip               | Ritual   | Minor magical tricks: clean, light, warm, lock, and more.                  |
| Arcane Inspection     | Ritual   | Sense and interpret mana in a person, object, or area.                     |
| Illusion              | Ritual   | Visual and auditory illusions to deceive: mental only, nothing to touch.   |
| Compulsion            | Ritual   | Influence thoughts, emotions, and perceptions in a target's mind.          |
| Bittercraft           | Path     | Detect poisons; brew contact/ingestion toxins from plant extracts.         |
| Quillwise             | Path     | Forge documents: mimic handwriting, replicate seals, detect fakes.         |

The **Touched** assets (level-gated abilities, exclusive group) and the ritual assets with **cantrips** are documented above. Rarity: **Nemezo** (for the Ironsworn `combat/cutthroat` asset).

---

## Yrt Source Files Summary

| Data Type     | File                  | Contents                                                                 |
| ------------- | --------------------- | ------------------------------------------------------------------------ |
| Assets        | `assets/assets.json`  | 6 Touched assets, 4 ritual assets (with cantrips), 2 paths, 1 rarity     |
| Moves         | `moves/*.json`        | Cast Conclave Ritual, Craft an Item                                      |
| Oracles       | `oracles/*.json`      | 12 setting-specific oracle tables (settlement, region, Touched, mana, …) |
| Foes          | `foes/foes.json`      | 24 Yrt-specific creatures, horrors, constructs, and NPCs                 |
| Foe overrides | `foes/overrides.json` | Yrt addenda, hidden flags, renames and scales for 58 base & Delve foes   |

## Generated reference

`extensions/yrt/reference/` holds a human-readable Markdown view of the YRT
content (**bestiary.md, moves.md, assets.md, oracles.md**) generated from the
JSON in this folder by `scripts/gen-yrt-reference.mjs`. It's the always-in-sync
source for the worldbuilding wiki/garden; do **not** hand-edit it.

```bash
npm run gen:yrt-ref         # regenerate after changing any YRT JSON
npm run gen:yrt-ref:check    # CI drift gate (fails if stale)
```

Foe editorial extras (`extras.yrt.natureNote` / `rework`) live in
`foes.json` and flow into the bestiary, as do the foe's `captions` (one per
image, or one for all: see [extensions.md § Foe images](../../docs/extensions.md#foe-images)). App-internal DSL links (`move:` /
`oracle:` / …) are rendered as plain labels in the reference.

---

## Credits

The Murdo Bird, Fandi Skarab, Fosi Skarab and Kapuch foes adapt the axe beak,
ankheg, bulette and darkmantle from the System Reference Document 5.2
("SRD 5.2") by Wizards of the Coast LLC, available at
<https://www.dndbeyond.com/srd>. The SRD 5.2 is licensed under the Creative
Commons Attribution 4.0 International License
(<https://creativecommons.org/licenses/by/4.0/legalcode>). The YRT names
and text are new; only the creatures' concepts come from the SRD.
