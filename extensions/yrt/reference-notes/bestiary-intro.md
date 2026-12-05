## Preface

Yrt is a world after a fall. The Unmade (the industrialised humans who came before) collapsed under an ecological catastrophe of their own making, and the manite they once mined and refined at industrial scale now bleeds untended from the wounds they left behind. Those wounds are called blight zones. The mana that seeps from them is unrefined, unstable, and dangerous, and the creatures, constructs, and people that have spent too long near them are this bestiary.

There is no supernatural in Yrt. There are no souls, no ghosts, no spirits, no gods, no divine magic, no prophecy. Every "monster" is one of five things:

- **A wild mana phenomenon**: a self-organising weather-system of unbound mana, drifting toward warmth or matter or other mana, with no maker and no mind.
- **A mana-saturated body**: a corpse or organism that has soaked in a contaminated environment long enough that its tissues now respond to local mana rather than to its original biology.
- **A pre-Fall artefact**: a piece of Unmade technology that still functions, still leaks, or still executes orders given to it by a chain of command that has been dead for centuries.
- **A deliberately built construct**: a modern object, usually illegal or quietly tolerated, made by an artificer or order with the skill to bind matter to purpose. Most require a living handler nearby to function.
- **An altered living person**: a human who has been changed, willingly or not, by mana exposure, surgical implant, or deliberate ritual.

Folk belief in Yrt does not match the truth. Common Ironlanders still call mire forms "bog rots" and tomb walkers "wights," and the Conclave does not always correct them. The truth is for the party to discover.

### The factions and what they want from mana

**The Conclave** is the licensing authority for all legitimate magical practice in the western reaches. They run the refineries, control the supply chain, train the mages, and enforce the laws against unsanctioned mana use. The Conclave's primary refinement operation is at **Ravenna**, a vast blight site that has been worked for decades and is the source of most legally available manite in Freeport and the surrounding territories. Conclave mages are organised by specialty: **Vizion** (Amber-trained, sensory and compulsion work), **Verdant Keepers** (Verdant-trained, agricultural and biological), and various others.

The **Pura Ecclesia** is a religious order with a strong Luminous and Azure orientation: wards, healing, sanctuary. Theologically they oppose the use of dead matter and the animation of the inert, which makes their one notable construct (see Vow Walker) a doctrinal contradiction they have learned to live with.

The **Brotherhood** is an assassin guild. They do not use mana. They are not at war with the Conclave. They are professionals, hired by whoever pays, and they operate by mundane means: blade, poison, infiltration, knowledge. Recently, elements of the Brotherhood have entered into a quiet partnership with the Pura Ecclesia to set up a second refinement site at **Spero** and smuggle the product into Freeport, undercutting the Conclave's monopoly. The operation suffers from inexperience: their refinement technique is crude, and a non-trivial fraction of their shipments arrives **tainted with Black mana**. Black-tainted mana is dangerous to the user, traceable by the Conclave, and increasingly common in low-cost seeds circulating in Freeport's underworld.

### Verdani and the recharge question

**The Elves** are not mystical forest spirits and they call themselves the Verdani. They are humanoid populations who have lived for many generations in deep Verdant-saturated regions, and the cumulative mana exposure has changed them: they are now what the bestiary entries call _verdant-tainted humanoids_. They have an instinctive working relationship with Verdant mana that no Conclave-trained Keeper can match, and they can produce constructs (mask risen, greatmasks) of a kind no other group can replicate.

Standard Conclave mages refill their pool by meditation: they absorb ambient **Gray** mana from the environment, at a rate of roughly +1 per hour of rest. All other colors must be purchased from Conclave depots.

The Verdani are the exception.\*\* Through training, lifestyle, and possibly some degree of physical adaptation, a Verdani can perform a Verdant–Crimson photosynthesis: their Verdant cells capture sunlight in the manner of chlorophyll, and the resulting energy is stored as Crimson. A Keeper resting in direct sun recharges red and green mana directly, without paying the Conclave a copper. This is one of the reasons the Conclave keeps a careful eye on them.

### The five mechanism families at a glance

| Mechanism                     | Foes                                                                   |
| ----------------------------- | ---------------------------------------------------------------------- |
| Wild mana phenomena           | Mire Form, Wisp Walker, Drowning Eye, Locus, Witherwind, Carrion Mound |
| Mana-saturated bodies         | Grizblanca, Bloater, Verdaramp                                         |
| Pre-Fall artefacts            | The Whispering Stones, Echo, War Pile                                  |
| Deliberately built constructs | Puppet Bones, Mask Risen, Greatmask, Vow Walker                        |
| Altered living people         | Carrier, Tomb Walker, The Tainted                                      |
| Contaminated sites            | Rotwell                                                                |

---

## YRT Extended Mechanics

Six optional mechanics extend the base Ironsworn foe rules. They are additive: they don't replace any core rules and can coexist on the same foe. A foe met in more than one form, as the Tainted is, takes its mechanics from the form you pick when you add it to the fight.

### Escalating Harm

Some foes deal more harm as the encounter wears on. Harm starts at 1 and increases by 1 on each **Miss**, by itself, noted in the log ("Harm: 1 → 2 (Escalating Harm)"); the Escalating Harm spinner adjusts it by hand. The cap is the foe's effective rank plus one, at most 5. On a **Strong Hit** while enduring harm, you may reduce the harm by one (you shake one loose); the log offers it. A foe whose harm sticks gets no such offer: its entry says what takes the harm off.

| Rank            | Harm cap |
| --------------- | -------- |
| 1 – Troublesome | 2        |
| 2 – Dangerous   | 3        |
| 3 – Formidable  | 4        |
| 4 – Extreme     | 5        |
| 5 – Epic        | 5        |

_Foes: Fandi Skarab, Kapuch, Necrotic Sea Hare, The Tainted (Crimson or Black taint; Crimson's sticks until cold water douses it)_

### Escalating Defense

Some foes carry a Gray-mana defense that builds up on each miss, making progress progressively harder to mark. Defense starts at **0** and increases by **1** on each Miss. As it builds, each progress mark puts in fewer ticks. You can always mark progress, but the more the armor consolidates, the less each mark counts.

- **On a Miss**, defense rises by 1 by itself, noted in the log ("Defense: 0 → 1 (Escalating Defense)"). The Escalating Defense spinner's **+** and **−** adjust it by hand.
- **You can still mark progress** at any time, but ticks per mark = `progressPerHit − currentDefense` (minimum 1).
- The max defense = `progressPerHit − 1` for the foe's effective rank.

| Rank            | progressPerHit | Max defense |
| --------------- | -------------- | ----------- |
| 1 – Troublesome | 12             | 11          |
| 2 – Dangerous   | 8              | 7           |
| 3 – Formidable  | 4              | 3           |
| 4 – Extreme     | 2              | 1           |
| 5 – Epic        | 1              | 0           |

_Foes: Tomb Walker, The Tainted (Gray taint)._

### Ensnaring

Some foes catch you in glue or web, and every setback against them costs you your footing as well. Each time you **Pay the Price** against an ensnaring foe (a Miss on any roll against it, or a Weak Hit when you Clash), you also suffer **−1 momentum**, by itself, noted in the log. The Endure Harm or Endure Stress roll that follows doesn't trigger it again. An ensnaring foe's harm is marked with a web icon, and its tooltip gives the rule.

Ensnaring doesn't kill. At −6 momentum, more loss is a Face a Setback. It takes away the momentum burn, and below 0 your momentum starts cancelling action dice.

_Foes: Retoverm, The Tainted (Verdant taint)._

### Haunting

Some foes attack your spirit, not your body. Each time you **Pay the Price** against a haunting foe (a Miss on any roll against it, or a Weak Hit when you Clash), you **Endure Stress** in place of Endure Harm, for its harm. The log offers the move, and the Endure Harm links in a roll against it read Endure Stress. A haunting foe's harm pill reads **Stress**, marked with a ghost icon, and its tooltip gives the rule.

_Foes: Ekko._

### Regeneration

Some foes close their wounds over while you fight them. On every **Miss** against a regenerating foe, its progress comes down by itself, noted in the log: 1 tick at Troublesome or Dangerous, 2 at Formidable, Extreme or Epic. It never goes below zero. A heart after its progress marks it, and the tooltip gives the rule.

_Foes: The Tainted (Azure taint)._

### Confusion

Some foes scramble you. Every time you **Miss** against a confusing foe, your next action roll takes −1, or −2 at Extreme or Epic, by itself: the log notes it, and the roll that takes it shows it on its roll line. Miss twice before you make that roll and the penalties add up. A spiral after its harm marks it, and the tooltip gives the rule.

_Foes: The Tainted (Amber taint)._
