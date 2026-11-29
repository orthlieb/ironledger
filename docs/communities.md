# Communities, NPCs & Landmarks

> **Naming.** The third connection kind is called a **Landmark** in the UI (its
> canon name). Its stored kind, API segment, marker-link prefix, and export key
> are all still `place`/`places` — the rename is user-facing only, so code and
> data below use `place`.

The Connections deck holds three distinct kinds of entry, each capturing a different thing:

- **Community** — a **people** anchored to a location: a settlement, city, town, outpost, castle, nomad band. Named for the group, not the ground under their feet. Hobbiton.
- **NPC** — an individual person: named, motivated, sometimes bonded, sometimes dangerous. Bilbo.
- **Landmark** — a **fixed location** worth remembering, inside a community or somewhere in the surrounding world. An inn, a market stall, a shrine, a ruin, a peak on the horizon. Mt. Doom. (Stored kind: `place`.)

All three are oracle-driven where useful, and free-form everywhere else.

> **Landmark vs Site**: a Landmark (a Connection) is a fixed feature you want to remember. A Site is a Delve-mechanic expedition with progress ticks and denizen tables — you delve INTO a Site to explore it. Different concepts, different storage.

---

## Data Model

### Community

```typescript
// apps/web/src/lib/types.ts:357
interface Community {
  id: string; // crypto.randomUUID()
  name: string;
  region: string;
  location: string;
  locationDescription: string;
  trouble: string;
  notes: string; // markdown — long-form Detailed description
  shortDescription?: string; // markdown — a line or two, shown on the map's marker card
  situationalNotes?: string; // markdown — conditions, aspects of the trouble
  portraitEtag?: string; // content hash; bytes live in the portrait blob store
  imageUrl?: string; // @deprecated legacy inline base64 — import transport only
  createdAt?: number; // Date.now() on creation
}
```

### NPC

```typescript
// apps/web/src/lib/types.ts:369
interface Npc {
  id: string;
  name: string;
  role: string;
  goal: string;
  descriptor: string; // short likeness — tall, gaunt, scarred…
  relationship: 'neutral' | 'bond' | 'foe';
  location: string; // free-form, not an FK to Community.id
  notes: string; // markdown — Background: origin, upbringing, major traits
  situationalNotes?: string; // markdown — actions taken by or things that have happened to this NPC in your story
  portraitEtag?: string; // content hash; bytes live in the portrait blob store
  imageUrl?: string; // @deprecated legacy inline base64 — import transport only
  createdAt?: number;
}
```

NPCs are not formally linked to a Community — `Npc.location` is a plain string the player fills in. This keeps data entry quick and avoids cascade-on-delete questions.

#### Field semantics (NPC)

The three free-form text fields each have a specific role; keeping the
distinction makes them useful long-term rather than collapsing into one
catch-all note:

| Field              | What it's for                                                                                                                                                           | Where it shows                                                    |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `descriptor`       | **Short** physical likeness — `tall, gaunt, scarred`. One line, no markdown. Labeled **Revealed Details** in the UI (the Character: Descriptor oracle's retitled name). | Core tab → Revealed Details field                                 |
| `notes`            | **Background** — origin, upbringing, major personality traits. The slow-changing identity of the character.                                                             | Core tab → small Background block, full Background tab (markdown) |
| `situationalNotes` | Running record of campaign-relevant actions and events — what the NPC has done, what has happened to them.                                                              | Core tab → Notes block (markdown)                                 |

Communities share the same `notes` + `situationalNotes` split but with the
Description / Trouble framing: `notes` is the long-form description of the
place, `situationalNotes` is conditions and aspects of the current trouble.

Communities and Landmarks (and Journeys and Sites, in the Expeditions deck)
also carry a `shortDescription`: a line or two of markdown, edited as **Summary** above the **Detailed description** (`notes`) on the
Description tab. It's what the campaign map's marker card shows when a
marker linked to the entity is selected. NPCs keep the single Background
field.

### Landmark (`Place` type)

```typescript
// apps/web/src/lib/types.ts
interface Place {
  id: string; // crypto.randomUUID()
  name: string;
  region: string;
  location: string;
  locationDescription: string;
  trouble: string; // freeform — no Settlement: Troubles oracle here
  notes: string; // markdown — physical features, atmosphere, notable details
  shortDescription?: string; // markdown — a line or two, shown on the map's marker card
  situationalNotes?: string; // markdown — events that have happened here, current state
  portraitEtag?: string; // content hash; bytes live in the portrait blob store
  imageUrl?: string; // @deprecated legacy inline base64 — import transport only
  createdAt?: number;
}
```

Landmarks share Community's field shape today so the same card renders both. They live in their own entity kind (`user_entities.kind = 'place'`) so future divergence (place-specific fields like `parentCommunityId`, `terrain`, etc.) doesn't require a schema shuffle. The Settlement: Troubles oracle is intentionally NOT wired for landmarks — "Trouble" is a freeform text field, since a wayside inn or a peak don't have that kind of settlement-scale trouble concept.

#### When to reach for a Place vs a Community

If the answer to "who lives here?" is a group of people who share a settlement identity, that's a **Community** (name it after the settlement). If the answer is "no-one lives there, but I want to remember it exists", or "it's a specific spot within a larger community", that's a **Place**. A campaign's Whitebridge is a Community; the Silver Fish Tavern inside Whitebridge is a Place; the shadow of the Ravaged Peak on the horizon is a Place.

---

## Containment — the "Within / Located In" graph

Every connection can sit **within** a container, forming a single-parent
forest ("Bob is in Collima, which is within the Buralian ash country"). The
parent is stored on the child as a `within` entity ref (`"kind:id"`); the
breadcrumb and effective region are derived by walking it, never stored (see
[`entityContainment.ts`](../apps/web/src/lib/entityContainment.ts)).

Three kinds, two of them containers:

| Kind                         | Can be **within** (its parent) | Can **contain** (children) |
| ---------------------------- | ------------------------------ | -------------------------- |
| **Settlement** (`Community`) | Landmark only                  | Landmark, NPC              |
| **Landmark** (`Place`)       | Settlement **or** Landmark     | Settlement, Landmark, NPC  |
| **NPC** (`Npc`)              | Settlement **or** Landmark     | — (always a leaf)          |

```mermaid
erDiagram
    SETTLEMENT |o--o{ LANDMARK   : contains
    SETTLEMENT |o--o{ NPC        : contains
    LANDMARK   |o--o{ SETTLEMENT : contains
    LANDMARK   |o--o{ LANDMARK   : contains
    LANDMARK   |o--o{ NPC        : contains
```

Read the crow's feet as: a container holds **zero-or-many** children (`o{`); a
child has **zero-or-one** parent of that kind (`|o`).

Two rules the diagram can't draw, enforced in code:

- **Single parent → it's a forest.** Each entity has at most one `within`
  across all of those relationships combined. "Where is X?" has one answer.
- **At most one settlement per root-to-leaf path** (the "one settlement in the
  graph" rule). A settlement may not sit — directly _or transitively_ — inside
  another settlement, so a settlement's parent is always a landmark. Two
  settlements may still live under one landmark on **separate** branches (a
  region with two towns); what's forbidden is a settlement _above_ a settlement
  on the same chain. This also makes a settlement's parent choice landmark-only,
  since any settlement-bearing chain is off-limits to it.

[`isEligibleContainer(child, parent, graph)`](../apps/web/src/lib/entityContainment.ts)
is the single guard all three enforcement points share: the Within picker only
offers eligible parents (`eligibleContainerRefs`), the `setWithin` setter
re-checks before writing, and **import** repairs an incoming forest through
[`sanitizeContainment`](../apps/web/src/lib/entityContainment.ts) — dropping any
link that names a non-container, a cycle, or a second settlement on a chain, so
those rows land top-level rather than creating an illegal nesting. Deleting a
container lifts its children to the grandparent only when that keeps the rules,
detaching them otherwise (`reparentOnDelete`).

---

## Fields by expansion (base / delve / lodestar)

Rows are in Core-tab **display order** (top to bottom). Which fields an entry carries
depends on the enabled [expansions](expansion-toggles.md); the oracle behind a field
resolves per enabled pack (see `characterConcept.ts` and `resolveOracleKey`), and a field
is only rolled/shown when a visible oracle backs it.

**Legend:** ✓ present · **added** new with this pack · **replaced** supersedes/hides a base
field · **deprecated** no longer rolled, kept only if legacy data has it · — no change.

### Settlement (`Community`)

| Field                              | Base (classic) | + Delve | + Lodestar            | Backing oracle                                 |
| ---------------------------------- | -------------- | ------- | --------------------- | ---------------------------------------------- |
| Region                             | ✓              | —       | —                     | Region _(YRT swaps the oracle, not the field)_ |
| Type                               | —              | —       | **added**             | Settlement: Type                               |
| Condition                          | —              | —       | **added**             | Settlement: Condition                          |
| First Look                         | —              | —       | **added**             | Settlement: First Look                         |
| Disposition                        | —              | —       | **added**             | Settlement: Disposition                        |
| Projects                           | —              | —       | **added**             | Settlement: Projects                           |
| Cultural Touchstones               | —              | —       | **added**             | Settlement: Cultural Touchstones               |
| Location                           | ✓              | —       | **replaced** (hidden) | Location                                       |
| Descriptor (`locationDescription`) | ✓              | —       | **replaced** (hidden) | Location Descriptor                            |
| Trouble                            | ✓              | —       | — _(still rolls)_     | Settlement Trouble                             |

Under Lodestar the six-field suite displays and Location + Descriptor are hidden entirely;
Trouble survives. Delve adds nothing to settlements. Always present: Name · Notes ·
Situational Notes · Portrait.

### Landmark (`Place`)

| Field                              | Base                                                    | + Delve | + Lodestar                                                    | Backing oracle                                         |
| ---------------------------------- | ------------------------------------------------------- | ------- | ------------------------------------------------------------- | ------------------------------------------------------ |
| Region                             | ✓ _(own, or inherited from a parent — see containment)_ | —       | —                                                             | Region                                                 |
| Landmark (`location`)              | ✓                                                       | —       | — _(a Lodestar landmark oracle can fill it; field unchanged)_ | landmark-tagged oracle                                 |
| Descriptor (`locationDescription`) | ✓                                                       | —       | — _(stays — unlike settlements)_                              | Location Descriptor                                    |
| Within (`withinSettlementId`)      | ✓                                                       | —       | —                                                             | — _(parent settlement; generalizing to any container)_ |
| Trouble                            | **deprecated**                                          | —       | —                                                             | _(was Settlement Trouble; no longer rolls)_            |

Places are location records — Delve and Lodestar change neither the field set nor replace
anything. Always present: Name · Notes · Situational Notes · Portrait.

### NPC (`Npc`)

| Field                           | Base | + Delve   | + Lodestar   | Backing oracle                                                              |
| ------------------------------- | ---- | --------- | ------------ | --------------------------------------------------------------------------- |
| First Look                      | —    | —         | **added**    | Character: First Look _(Lodestar)_                                          |
| Activity                        | —    | **added** | —            | Character: Activity _(Delve)_                                               |
| Disposition                     | —    | **added** | **replaced** | Character: Disposition — Delve's, or Lodestar's variant when Lodestar is on |
| Role                            | ✓    | —         | —            | Character: Role                                                             |
| Goal                            | ✓    | —         | —            | Character: Goal                                                             |
| Revealed Details (`descriptor`) | ✓    | —         | —            | Character: Descriptor _(retitled "Revealed Details")_                       |
| Relationship                    | ✓    | —         | —            | — _(neutral / bond / foe; app field)_                                       |
| Location                        | ✓    | —         | —            | — _(free-text whereabouts; app field)_                                      |

Disposition appears with **either** Delve or Lodestar; when both are on, Lodestar's oracle
wins. Always present too: Name · Notes · Situational Notes · Portrait · Deceased. YRT
adds no NPC field — its Touched oracle prepends prose into Notes.

**Canonical lineage** (Datasworn): Role / Goal / Descriptor are **Classic**;
Activity / Disposition are **Delve**; First Look is **Lodestar** — matching the code now
that `charActivity` / `charDisposition` live in the Delve pack.

---

## Storage

| Layer        | Detail                                                                                                                                                                        |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database     | `user_entities` rows with `kind IN ('community', 'npc', 'place')` (per-entity storage — one row per record). The CHECK constraint was widened in migration `0015_places.sql`. |
| API          | `POST/PATCH/DELETE /api/v1/session/:kind/:id` — the generic per-entity CRUD route in `apps/api/src/routes/userData.ts` handles all three kinds via `KIND_BY_SEGMENT`.         |
| BFF proxy    | `apps/web/src/routes/api/session/[kind]/**` forwards the same shape.                                                                                                          |
| Client store | `communityStore.svelte.ts`, `npcStore.svelte.ts`, `placeStore.svelte.ts` — each is a thin wrapper around `makeEntitySync(<segment>, …)` from `entitySync.ts`.                 |
| Initial load | `loadCommunities()` / `loadNpcs()` / `loadPlaces()` all hit the shared `GET /api/session` (via `fetchSession()`) and seed their slice.                                        |

Store API (mirrored across all three):

```typescript
loadCommunities(): Promise<void>;
getCommunities(): Community[];
addCommunity(c: Community): Promise<void>;
updateCommunity(c: Community): Promise<void>;
removeCommunity(id: string): Promise<void>;
```

Substitute `Npc` / `Place` for the same shape on the other two stores. Mutations are optimistic — the store is updated synchronously, then `makeEntitySync.persist()` diffs against the last-known server snapshot and issues one request per changed row.

---

## UI Structure

The Connections area (`apps/web/src/lib/components/v2/CommunitiesArea.svelte`) holds all three kinds and shows one entry at a time. Its tabs have their own components under `components/v2/connections/`: **`PlaceCore`** (a settlement's or landmark's Core fields), **`NpcCore`** (an NPC's), both with the shared **`WithinField`**, and **`ConnectionDescription`**. Each edits through a callback, so CommunitiesArea keeps every write and the save; it also keeps the Notes block under both Core tabs, the field-row styles they share, and the New dialogs.

- **Header** — the switcher (`Combobox`) lists every entry A→Z with its kind's glyph and colour, **Settlements / NPCs / Landmarks** filter pills, and the **+ New Settlement…**, **+ New NPC…** and **+ New Landmark…** actions. Each opens a draggable `ConfirmDialog`: the name, a name oracle with its d6, and an **Also randomize** checklist rolled on Create. The gear opens `ConnectionOptionsDialog` (rename, delete).
- **Core** tab — the kind's fields (see [Fields by expansion](#fields-by-expansion-base--delve--lodestar)), the Within picker (see Containment, above), and the Notes block (`situationalNotes`).
- **Description** tab (**Background** for an NPC) — Summary (`shortDescription`; not for NPCs) and the Detailed description (`notes`), with the portrait floated right.

Export is ☰ → Export, with the rest of the campaign.

---

## Oracle-Powered Generation

The New Settlement, New NPC and New Landmark dialogs roll the name (the d6 beside the name oracle) and, on Create, each field ticked under **Also randomize**. On a settlement's Core tab, Trouble has its own d6 roll. Every field can also be typed freehand.

### Community fields → oracle keys

Rolled in `apps/web/src/lib/components/v2/CommunitiesArea.svelte`:

| Field                 | Oracle key                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------- |
| `name`                | `settlementName` or `settlementNameQuick` (the New Settlement dialog's name oracle)               |
| `region`              | `region`, which resolves to `yrtRegion` while YRT is on (`resolveOracleKey`)                      |
| `location`            | `location` (Inland) **or** `coastalWatersLocation` (Coastal Waters), the dialog's Location Oracle |
| `locationDescription` | `locationDescriptor`                                                                              |
| `trouble`             | `settlementTrouble`                                                                               |

With YRT off, Region rolls from the base table. Existing communities with YRT regions keep displaying their region label regardless.

### NPC fields → oracle keys

| Field        | Oracle key                                                                                    |
| ------------ | --------------------------------------------------------------------------------------------- |
| `role`       | `characterRole`                                                                               |
| `goal`       | `characterGoal`                                                                               |
| `descriptor` | `characterDescriptor`                                                                         |
| `name`       | `namesIronlander` (default) or `namesOther` (Elf, Giants, Varou, Trolls — a sub-table picker) |

The name oracle selection is sticky per session (`_pendingNpcNameOracle`).

---

## Notes Field

The Connections area renders the `notes` field (and `situationalNotes` and `shortDescription`) as **click-to-edit markdown** through `MarkdownNotes`, which uses `renderNote()` from `#lib/markdown.js` (the same pattern as Site/Journey notes — see [expeditions.md](expeditions.md)). Supports `**bold**`, `*italic*`, `# heading`, `- list`. No external markdown library; the renderer is a hand-rolled regex parser in `apps/web/src/lib/markdown.ts`.

---

## Portrait Field

Portraits are **not** inlined in the entity JSON. `PortraitUploader` uploads the cropped image to the content-addressed blob store via `PUT /api/session/{communities|npcs|places}/:id/portrait`, and the entity stores only `portraitEtag` (the content hash). It renders `<img src="/api/session/:kind/:id/portrait?v=<etag>">`, which is cacheable and revalidates with an ETag (304). The legacy inline `imageUrl` base64 field is deprecated — accepted on import and re-embedded on export as the round-trip transport only (see [Portraits in import-schema.md](import-schema.md#portraits)).

---

## Components

| Component               | File                                                         | Purpose                                                                                                                                  |
| ----------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| CommunitiesArea         | `lib/components/v2/CommunitiesArea.svelte`                   | The Connections area: switcher, New dialogs, the tabs, every write and save                                                              |
| PlaceCore               | `lib/components/v2/connections/PlaceCore.svelte`             | A settlement's or landmark's Core tab: region (inherited when nested), Lodestar fields, trouble roll, Contains, Map                      |
| NpcCore                 | `lib/components/v2/connections/NpcCore.svelte`               | An NPC's Core tab: status (logged: "Torvald — Status / Status: Alive → Deceased"), the character oracles' fields, relationship, location |
| WithinField             | `lib/components/v2/connections/WithinField.svelte`           | The Within picker both Core tabs show, with its jump to the container                                                                    |
| ConnectionDescription   | `lib/components/v2/connections/ConnectionDescription.svelte` | The Description (Background for an NPC) tab: summary, portrait, description                                                              |
| ConnectionOptionsDialog | `lib/components/ConnectionOptionsDialog.svelte`              | Rename and delete an entry                                                                                                               |

## Stores

| Store          | File                           | Purpose                      |
| -------------- | ------------------------------ | ---------------------------- |
| communityStore | `lib/communityStore.svelte.ts` | Community CRUD + persistence |
| npcStore       | `lib/npcStore.svelte.ts`       | NPC CRUD + persistence       |
