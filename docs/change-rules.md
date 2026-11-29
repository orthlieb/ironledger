# Changes and their rules

A change to a value (a character's health, a foe's Vanquished, a vow's
status) goes through one pipeline, which writes it and then runs what
follows from it. The pipeline is `apps/web/src/lib/changes/pipeline.ts`.
The built-in rules are in `apps/web/src/lib/changes/rules.ts`, and a change
made on screen is planned in `apps/web/src/lib/changes/screen.ts`. All three
are pure. Their wiring to the stores is in `commands/run.svelte.ts`. Every
command and log link that changes a value goes through it, and so does
every control on screen that changes a value with rules (below).

## A change, step by step

`applyChange(planned, rules, ctx, io)`:

1. Write the value through the value registry (`commands/values.ts`).
2. Run every rule that looks at it, in the order of the rule list.
3. Log the change's line, with the rules' notes on it: "Touched: Prime →
   Pure; cleared Animal (was Lynx)".
4. Save its owner. A party value (supply, a party field) is shared with
   every character instead, with any party fields a rule cleared.
5. For each rule in turn: write its entries (offers, their links bound to
   the entry), then make its follow-ups.

A **follow-up** is a change a rule makes itself, such as momentum brought
down to its new top. It goes through the same steps, rules included, so a
chain follows itself. It's logged as its own entry, its line as the command
setting the value would write it, then the rule's reason: "Momentum: 10 → 9
(max 9)". It's saved too. Two guards keep a chain finite:

- Each value changes at most once per change a person makes. A follow-up
  to a value already changed is skipped, so a cycle stops.
- A chain stops at `MAX_DEPTH` (8) follow-ups deep, with a console warning.

An **offer** is an entry with links to click: health's leftover harm to
take from momentum, Face Death, Resupply. It ends its branch, because a
person has to click. A cycle through an offer can't spin.

`ruleCycle(rules)` checks the follow-ups for cycles: a rule's follow-ups
reach every rule that looks at a key it writes. `changes.test.ts` asserts
the built-in rules have none.

## A rule

```ts
interface Rule<Ctx> {
  id: string;
  owners?: OwnerKind[]; // the changes it looks at (absent: any)
  keys?: string[];
  writes?: string[]; // the keys its follow-ups write, for ruleCycle
  apply(change, ctx): RuleResult | void;
}
// RuleResult: notes (on the change's line), party (fields every character
// takes), changedOwn, entries (offers), then (follow-ups).
// FollowUp: { owner, key, to, why? } — `why` goes after its line.
```

A rule may tidy the owner's own data in place when what it did belongs on
the change's own line, as `hidden-fields` clears fields. Anything else is an
entry or a follow-up.

## Changes made on screen

`changeValue(owner, key, { to } | { by })` in `commands/run.svelte.ts`
makes a control's change as the command would, and logs it.
`planScreenChange` (`changes/screen.ts`) finds the owner (a character, a
foe, a journey, site or scene, an NPC, or a character's vow or asset) by
id among the stores', and plans the change with the same operators (`planSet` or
`planChange`), so the same range and log line. A ± passes `{ by }`, what it
moved the value, so its line reads as `/health-=1`'s: "Health: 5 → 4 (−1)".
A track's `by` is in ticks, written as marks when it makes whole marks, else
boxes, else ticks (`amountText`): "Progress: 0 boxes → 2 boxes (+1 mark)".
`changeValue` hands it to `applyChange`. Nothing to change (no such owner
or value, a change by 0, a value already so) is no change; a value the
control asked for that it can't take is warned in the console.

A field declared `"writable": false` (Region of origin, Religion, Touched)
is read-only to commands and log links, not to the app: the sheet's control
and a rule's follow-up set it (`appWritable` in `commands/change.ts`). A
value worked out from the owner (`vowCount` and the other counts,
`computed`) nothing sets.

| Control                                                         | Change                                 | Logged                                |
| --------------------------------------------------------------- | -------------------------------------- | ------------------------------------- |
| The sheet's ± on momentum, health, spirit, supply, experience   | `{ by }`                               | yes                                   |
| The sheet's Bonds and Failures tracks (± or a box)              | `{ by }` in ticks                      | yes                                   |
| The sheet's momentum reset                                      | `{ by }`                               | yes                                   |
| The sheet's initiative                                          | `{ to }`                               | yes                                   |
| The sheet's debilities                                          | `{ to }`                               | yes                                   |
| A character field (Details tab)                                 | `{ to }`                               | yes (a notes field isn't a change)    |
| An asset's counter ± (Assets tab; Mana is the character's)      | `{ by }`                               | yes                                   |
| The asset dialog's counter pips, on OK (✕ discards them)        | `{ to }`, once each                    | yes                                   |
| A vow's progress (± or a box) and menace ±                      | `{ by }`                               | yes                                   |
| A vow's status (Forsake asks first)                             | `status` `{ to }`                      | yes; Forsaken, then its Endure Stress |
| The Foes area's progress (± or a box), a YRT foe's harm/defense | `{ by }`                               | yes                                   |
| The Foes area's Status                                          | `vanquished` `{ to }`                  | yes; then `fight-ends`' entries       |
| An expedition's progress (± or a box), a scene's countdown      | `{ by }`                               | yes                                   |
| An expedition's Status (Active / Complete)                      | `complete` `{ to }`                    | yes                                   |
| A site's Theme / Domain (select, d6, Change dialog)             | `theme` / `domain` `{ to }`            | yes                                   |
| An NPC's Status (Alive / Deceased)                              | `status` `{ to }`                      | yes                                   |
| Endure Harm's Apply (Moves dialog)                              | `{ by }` to the resource, and momentum | yes                                   |
| A burn's momentum reset (log)                                   | `{ by }`                               | yes                                   |
| The fight tutorial setting initiative                           | `{ to }`                               | yes                                   |

Every one of them is logged, as the command setting the value would log it:
"Health: 5 → 4 (−1)", "Vanquished: Yes", "Status: Alive → Deceased". An NPC
is an owner for this only (`NpcOwner`, its `status`); commands don't name
NPCs.

## The built-in rules

They run in this order:

| Rule                        | Looks at                         | Does                                                                                                                                                                                                                                                                                                  |
| --------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hidden-fields`             | a character's field              | Clears the `clearWhenHidden` fields the change hides or shows, and holds assets' abilities to the new value (notes on the line; see [character-fields.md](character-fields.md#a-hidden-fields-value)); an asset counter above its now lower top comes down (follow-ups; [below](#asset-counter-tops)) |
| `debility-caps-momentum`    | a debility marked                | Brings momentum above the new top down to it (follow-up)                                                                                                                                                                                                                                              |
| `resource-floors`           | momentum, health, spirit, supply | Health or spirit taken past 0: lose the rest from momentum. Further at the floor: Face a Setback, Face Death, Face Desolation, Out of Supply. Reaching it: Desperate, Supply exhausted (offers, from `cascadeRules.ts`)                                                                               |
| `fight-ends`                | a foe vanquished                 | No foe left in the fight: every character's initiative back to none (follow-ups; see [character-sheet.md](character-sheet.md#initiative)). Deleting the last foe in the fight makes the same follow-ups (`endFightIfOver`, through `applyFollowUps`)                                                  |
| `site-nature`               | a site's theme or domain         | Clears the Feature and Danger rolled on the old tables (notes on the line: "Theme: Ancient → Haunted; cleared Feature (was Inscrutable relics)")                                                                                                                                                      |
| `forsaken-vow`              | a vow's status to forsaken       | Endure Stress at the vow's rank (offer)                                                                                                                                                                                                                                                               |
| `companion-health-overflow` | a companion's health past 0      | The rest from momentum (offer)                                                                                                                                                                                                                                                                        |

### Asset counter tops

An asset counter's top is its `maxValue`, or higher while an ability that
says so is marked (`counterMax`; `counterTop` in `commands/values.ts`):
Awakening's health is 3, 6 with "Your simulacrum has 6 health". Its value
reads as stored, so when the top falls the value has to be brought down to
it, or the sheet shows "6/3" and marking the ability again brings the 6
back. `counterCapFollowUps` (`changes/rules.ts`) gives a follow-up for each
of a character's asset counters above its top, logged "Kael — Awakening /
Health: 6 → 3 (max 3)". Abilities aren't values, so no change sets it off;
two places make them:

- the asset dialog's OK (`capAssetCounters` in `commands/run.svelte.ts`,
  through `applyFollowUps`, as rule `asset-counter-caps`), after the draft's
  abilities go live and before its pips' changes;
- `hidden-fields`, after it unmarks abilities (Touched lowered).

`applyFollowUps(then, rule, rules, ctx, io)` makes follow-ups with no
person's change behind them: each through the rules, guarded as any
follow-up is.

An asset's picks (Cantrip's cantrips) are held to its slots the same way,
at the same two places: the slots are what its marked abilities give
(`selectionSlots`), and the picks past them go, the last made first
(`trimSelections` in `character.ts`). Picks aren't a value, so it isn't a
follow-up: the asset dialog notes it in the asset's entry ("Dropped
Mute/Amplify and Freshen/Spoil: 2 cantrips left."), and `hidden-fields` on
the field's line ("unmarked 2 abilities on Varou (dropped Prowl and
Stalk)").

## Content packs' rules

An extension adds rules in its extension.json (`rules`; the format is in
[extensions.md → Rules](extensions.md#rules--rules--supersedesrules)), and
replaces built-in or other packs' ones (`supersedesRules`).
`#lib/changes/packRules.ts` makes them:

- **Change rules** (`on: "change"`) become the pipeline's rules, after the
  built-in ones (`withPackRules`): each looks at its `owner`'s values that
  its `if` names, and acts when a change makes the `if` true that wasn't
  before (read with the changed value as it was, then as it is).
- **Roll rules** (`on: "roll"`) run after a roll (`runRollRules` in
  `commands/run.svelte.ts`, from the Moves dialog's action and progress
  rolls and a burn's new outcome): their `if` reads the outcome, the move,
  the roller and `foe.*` (`rollResults`).

Either kind offers (an entry, logged as a rule's entries are) or does: its
`do` commands are planned against the stores as it's bound
(`RuleContext.followUps`) and made as follow-ups, through the rules, with
its title as their reason. `commands/run.svelte.ts`'s `activeRules()` is
the built-in rules with the enabled packs', in pack order; every place a
change is made uses it. The build checks a pack's rules, and the cycle
check (`ruleCycle`, `CORE_RULE_SHAPES` in `@ironledger/shared`) covers the
built-in rules and every pack's together.

## Tests

Every condition in the pipeline, the built-in rules and a change on screen
has a test: `changes.test.ts` (the pipeline, its guards and `ruleCycle`),
`changeRules.test.ts` (each rule, through `applyChange` with all of them, as
the app runs them) and `changeScreen.test.ts` (`planScreenChange`), with
their fixtures in `changesFixtures.ts`. Together they cover every statement
and branch of `src/lib/changes/`, and CI holds them to it:

```
npm run test:changes --workspace=apps/web
```

runs those tests (`tests/unit/change*`) with coverage of `src/lib/changes/`
at a threshold of 100%. Anything less fails the "Change pipeline coverage
(100%)" step of CI / Test & Build, naming the lines left untested. A new
rule comes with a test for each way it can go; a new test file for the
pipeline is named `change….test.ts`, so the run picks it up.
