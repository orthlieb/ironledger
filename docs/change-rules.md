# Changes and their rules

A change to a value (a character's health, a foe's Vanquished, a vow's
status) goes through one pipeline, which writes it and then runs what
follows from it. The pipeline is `apps/web/src/lib/changes/pipeline.ts`.
The built-in rules are in `apps/web/src/lib/changes/rules.ts`, and both are
pure. Their wiring to the stores is in `commands/run.svelte.ts`, where the
command runner uses it for every command and log link that changes a value.

The sheet, the Foes area and the Moves dialog still write some values
themselves and apply their own copies of these rules (the action queue in
`log.svelte.ts` among them); moving them onto the pipeline is the next step.
Until then, the Foes area's Status runs the `fight-ends` rule through
`endFightIfOver()`.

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
chain follows itself. It's logged as its own entry and saved. Two guards
keep a chain finite:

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
```

A rule may tidy the owner's own data in place when what it did belongs on
the change's own line, as `hidden-fields` clears fields. Anything else is an
entry or a follow-up.

## The built-in rules

They run in this order:

| Rule                        | Looks at                         | Does                                                                                                                                                                                                                    |
| --------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hidden-fields`             | a character's field              | Clears the `clearWhenHidden` fields the change hides or shows, and holds assets' abilities to the new value (notes on the line; see [character-fields.md](character-fields.md#a-hidden-fields-value))                   |
| `debility-caps-momentum`    | a debility marked                | Brings momentum above the new top down to it (follow-up)                                                                                                                                                                |
| `resource-floors`           | momentum, health, spirit, supply | Health or spirit taken past 0: lose the rest from momentum. Further at the floor: Face a Setback, Face Death, Face Desolation, Out of Supply. Reaching it: Desperate, Supply exhausted (offers, from `cascadeRules.ts`) |
| `fight-ends`                | a foe vanquished                 | No foe left in the fight: every character's initiative back to none (follow-ups; see [character-sheet.md](character-sheet.md#initiative))                                                                               |
| `forsaken-vow`              | a vow's status to forsaken       | Endure Stress at the vow's rank (offer)                                                                                                                                                                                 |
| `companion-health-overflow` | a companion's health past 0      | The rest from momentum (offer)                                                                                                                                                                                          |
