// =============================================================================
// Iron Ledger — Character data types
// Mirrors the YRT character model (stored as JSONB in PostgreSQL)
// =============================================================================

import type { PackRuleDef } from '@ironledger/shared';
export type { PackRuleDef };

export type VowDifficulty = 'troublesome' | 'dangerous' | 'formidable' | 'extreme' | 'epic';

/** A vow's lifecycle state. Active → in progress; Fulfilled → completed;
 *  Forsaken → abandoned (kept as a record, not deleted). */
export type VowStatus = 'active' | 'fulfilled' | 'forsaken';

export interface Vow {
	id: string;
	name: string;
	difficulty: VowDifficulty;
	ticks: number; // 0–40 (10 boxes × 4 ticks)
	threat: string;
	menace: number; // 0–10 menace track
	/** Free-form session notes (mini markdown: **bold**, *italic*, # headings, - lists). */
	notes?: string;
	/** Lifecycle: active | fulfilled | forsaken. Missing → active (legacy vows).
	 *  Superseded the old `fulfilled` boolean; both are read for back-compat. */
	status?: VowStatus;
	/** @deprecated legacy boolean, read only to migrate old saves to `status`. */
	fulfilled?: boolean;
	/** Accordion open/closed state, persisted so it stays sticky across reloads.
	 *  Missing/`undefined` → expanded (the default for a fresh vow). */
	collapsed?: boolean;
}

export interface CharacterAsset {
	assetId: string;
	abilities: boolean[]; // enabled flags per ability
	rarityId?: string;
	/** Keys of selected items from a definition's selectable list (e.g. cantrips) */
	selections?: string[];
	/** Values for customFields entries, keyed by field.id. Counters stored as numeric strings. */
	customValues?: Record<string, string>;
}

// ---------------------------------------------------------------------------
// Foe catalogue types
// ---------------------------------------------------------------------------

export type FoeNature =
	| 'Ironlander'
	| 'Firstborn'
	| 'Animal'
	| 'Beast'
	| 'Horror'
	| 'Anomaly'
	| 'Construct';
export type FoeQuantity = 'solo' | 'pack' | 'horde';

/**
 * Catalogue source / expansion tag — an extension id (duplicated from
 * @ironledger/shared for client-only use). Any extension id; `'base'` = core.
 */
export type CatalogueSource = string;

/** One move- or oracle-category record contributed by an extension. Merged
 *  across enabled extensions to drive picker order, icons, and tints. See
 *  `extensionCategories.svelte.ts`. First-declared wins on duplicate `key`. */
export interface CategoryDef {
	key: string;
	icon?: string;
	color?: string;
	order?: number;
}

/** Public metadata for one registered extension (served at /catalogue/extensions). */
export interface ExtensionInfo {
	id: string;
	name: string;
	description: string;
	defaultEnabled: boolean;
	order: number;
	/** Oracle keys this extension hides from the picker when enabled (supersession
	 *  pairs — e.g. Lodestar's Core: Descriptor/Focus supersede Delve's Feature
	 *  Aspect/Focus). Mirrors ExtensionInfo in @ironledger/shared. */
	suppressesOracles?: string[];
	/** Base-oracle-key → replacement-key rewrites applied while this extension
	 *  is enabled. Auto-hides the base key from the picker. Lower manifest
	 *  `order` wins when multiple extensions supersede the same key. */
	supersedesOracles?: Record<string, string>;
	/** Base-culture-key → replacement-key rewrites for the settlement builder
	 *  while this extension is enabled (YRT: elves → verdani). The base
	 *  culture is hidden from the builder, and recipes naming it draw with
	 *  the replacement. */
	supersedesCultures?: Record<string, string>;
	/** Move categories introduced (picker order + icon + tint). */
	moveCategories?: CategoryDef[];
	/** Oracle categories introduced (icon + tint; picker order is alphabetical). */
	oracleCategories?: CategoryDef[];
	/** Optional pointer to this extension's reference wiki / documentation.
	 *  When set (and the extension is enabled), the Hamburger → Info submenu
	 *  adds one item that opens `url` in a new tab, labelled `label`. Mirrors
	 *  ExtensionInfo in @ironledger/shared. */
	infoLink?: { label: string; url: string };
	/** Fields this extension declares, in declaration order: party, character
	 *  and global ones (characterFields.svelte.ts, docs/character-fields.md). */
	fields?: CharacterFieldDef[];
	/** The heading over its party and character fields: left out, `name`;
	 *  text, that text; `false`, none. */
	fieldsHeading?: string | false;
	/** Rules it adds to the change pipeline (#lib/changes/packRules.ts,
	 *  docs/extensions.md → Rules). Mirrors ExtensionInfo in @ironledger/shared. */
	rules?: PackRuleDef[];
	/** Rules it replaces while on, by id (`fight-ends`, `yrt/escalating-harm`). */
	supersedesRules?: string[];
}

/** One choice of a dropdown or radio character field. */
export interface CharacterFieldOption {
	id: string;
	label: string;
}

/** A field an extension adds to every character. Mirrors CharacterFieldDef in
 *  @ironledger/shared. */
export interface CharacterFieldDef {
	/** camelCase, unique across extensions: the key in `character.fields`
	 *  and the precondition key. */
	id: string;
	label: string;
	/** The asset custom field types: a choice (dropdown, radio), a count
	 *  (counter, pips 0 to maxValue), on or off (switch), one line of text
	 *  (string) or notes (markdown). */
	type: 'dropdown' | 'radio' | 'string' | 'counter' | 'switch' | 'markdown';
	options?: CharacterFieldOption[];
	/** counter only: the most pips. */
	maxValue?: number;
	/** Instead of `options`: one option per row of an oracle. */
	optionsFrom?: { oracle: string; label?: string };
	/** The value of a character made before the field existed; `""` is no
	 *  choice. New Character starts every field empty. */
	default: string;
	placeholder?: string;
	/** While this condition is false the field is hidden (and keeps its value,
	 *  unless `clearWhenHidden`): an expression over the fields above it
	 *  (docs/command-language.md). */
	if?: string;
	/** With `if`: a change that hides or shows the field puts it back to its
	 *  default (clearHiddenFields), so a value doesn't outlive the condition it
	 *  was chosen under. Default false. */
	clearWhenHidden?: boolean;
	/** The oracle New Character's die rolls, by key. */
	roll?: { oracle: string; from?: string; column?: { field: string; from: string } };
	tooltip?: string;
	/** Whose the value is (docs/command-language.md → Scopes): `party` (one
	 * value every character shares), `character` (the default), or `global`
	 * (one per character, shared by the assets that refer to it, like mana).
	 * Party and character values live in `character.fields`, global ones in
	 * `character.globalValues`. */
	scope?: 'party' | 'character' | 'global';
	/** `false`: commands and log links can show and test the value but not
	 * change it; the sheet edits it either way. Default true. */
	writable?: boolean;
	/** dropdown only: a value that isn't an option is kept as typed. */
	custom?: boolean;
	/** global only: the icon on its assets' counter. */
	icon?: string;
}

export interface FoeDef {
	id: string; // "ironsworn/basilisk"
	name: string;
	rank: 1 | 2 | 3 | 4 | 5;
	nature: FoeNature;
	source?: CatalogueSource;
	/**
	 * Portrait filenames relative to /foes/, primary first. Pickers and
	 * thumbnails use images[0]; the lightbox carousel cycles through all
	 * entries. When missing, the UI falls back to /foes/<slug>.webp.
	 */
	images?: string[];
	/** Captions for `images`, in the same order. A single caption serves every
	 *  image; a missing or blank one leaves its image uncaptioned. The
	 *  lightbox shows them (foePortrait.ts → foeImageCaption). */
	captions?: string[];
	features: string[];
	drives: string[];
	tactics: string[];
	description: string;
	/** Optional icon override — slug of an SVG in #lib/icons/ (e.g.
	 *  "wolf-pup"). Falls back to the nature icon when absent. */
	icon?: string;
	/** Optional scale shown in place of Solo / Pack / Horde, for a foe whose
	 *  threat grows with its size rather than its numbers: a heading ("Size")
	 *  and 2–3 tier labels on the same steps (rank +0 / +1 / +2). The foe's
	 *  `rank` is the first tier's. See foeScale.ts. */
	scale?: { heading: string; tiers: string[] };
	/** A one-of-a-kind foe or a place: no Pack or Horde, and the quantity
	 *  selector shows "Solitary" in place of a choice. Ignored when `scale`
	 *  is set. See foeScale.ts. */
	solitary?: boolean;
	/** Optional variants: a choice made when the foe is added to the Foes
	 *  area, under `heading` ("Predominant taint"), that changes its
	 *  mechanics for that encounter. Each option's `extras` is merged over
	 *  the foe's own, extension by extension, the option's keys winning.
	 *  An encounter that chose none takes the first option. See
	 *  foeExtras.ts (encounterFoeDef). */
	variants?: FoeVariants;
	/** Per-extension extras bag. Extensions namespace their custom flags/data
	 *  under their id — e.g. YRT sets `extras.yrt.escalates` /
	 *  `extras.yrt.escalatesDefense` on Amber-touched foes. Consumers read
	 *  through `foeExtra(def, 'yrt', 'escalates')` (see foeExtras.ts). Adding
	 *  a new extension needs no core-type change here. */
	extras?: Record<string, unknown>;
}

/** A foe's variants (FoeDef.variants): a heading and the options. */
export interface FoeVariants {
	heading: string;
	options: FoeVariantOption[];
}

/** One variant of a foe: its id (stored on the encounter), its label, and
 *  the extras it lays over the foe's own (`{ yrt: { confuses: true } }`). */
export interface FoeVariantOption {
	id: string;
	label: string;
	extras?: Record<string, Record<string, unknown>>;
}

export interface FoeEncounter {
	id: string; // crypto.randomUUID()
	foeId: string; // references FoeDef.id
	quantity: FoeQuantity;
	effectiveRank: 1 | 2 | 3 | 4 | 5;
	ticks: number; // 0–40 (10 boxes × 4 ticks)
	notes: string;
	customName: string; // if '', display foeDef.name
	vanquished: boolean;
	/** Current escalating harm: the harm the foe deals (absent = 1). Only
	 *  meaningful when the foe def carries `extras.yrt.escalates`. */
	currentHarm?: number;
	/** Current escalating-defense (shield) level. Only meaningful when the foe
	 *  def carries `extras.yrt.escalatesDefense`. Absent = 0 (no shield yet).
	 *  Starts at 0 and increases by 1 on each Miss, up to a cap of
	 *  progressPerHit − 1; higher values reduce the progress marked per hit
	 *  (progressPerHit − currentDefense, floored at 1). */
	currentDefense?: number;
	/** The variant chosen when the foe was added (an option id of its
	 *  definition's `variants`). Absent, or one the foe no longer has: the
	 *  first option. */
	variant?: string;
}

// ---------------------------------------------------------------------------
// Expedition types (Journeys & Delve Sites)
// ---------------------------------------------------------------------------

/** Reuse VowDifficulty for expedition difficulty — same rank system. */
export type ExpeditionDifficulty = VowDifficulty;

/** Ticks earned per Mark Progress by difficulty (same scale as vows). */
export const EXPEDITION_MARK_TICKS: Record<ExpeditionDifficulty, number> = {
	troublesome: 12,
	dangerous: 8,
	formidable: 4,
	extreme: 2,
	epic: 1,
};

export type ExpeditionType = 'journey' | 'site' | 'scene';

export interface Journey {
	id: string; // crypto.randomUUID()
	type: 'journey'; // discriminant
	name: string;
	difficulty: ExpeditionDifficulty;
	ticks: number; // 0–40 (10 boxes × 4 ticks)
	notes: string;
	/** Summary (markdown) — a line or two, shown in the map's
	 *  marker card when a marker linked to this entity is selected. */
	shortDescription?: string;
	complete: boolean;
	/** Content hash of the portrait stored in the blob endpoint; '' / absent = none. */
	portraitEtag?: string;
	/** @deprecated Inline base64 portrait — legacy/import-only; portraits now live
	 *  in the blob store and are referenced by portraitEtag. */
	imageUrl?: string;
	createdAt?: number; // Date.now() on creation
}

/** The 8 Delve themes */
export type DelveTheme =
	| 'Ancient'
	| 'Corrupted'
	| 'Fortified'
	| 'Hallowed'
	| 'Haunted'
	| 'Infested'
	| 'Ravaged'
	| 'Wild';

export const DELVE_THEMES: DelveTheme[] = [
	'Ancient',
	'Corrupted',
	'Fortified',
	'Hallowed',
	'Haunted',
	'Infested',
	'Ravaged',
	'Wild',
];

/** The 12 Delve domains */
export type DelveDomain =
	| 'Barrow'
	| 'Cavern'
	| 'Frozen Cavern'
	| 'Icereach'
	| 'Mine'
	| 'Pass'
	| 'Ruin'
	| 'Sea Cave'
	| 'Shadowfen'
	| 'Stronghold'
	| 'Tanglewood'
	| 'Underkeep';

export const DELVE_DOMAINS: DelveDomain[] = [
	'Barrow',
	'Cavern',
	'Frozen Cavern',
	'Icereach',
	'Mine',
	'Pass',
	'Ruin',
	'Sea Cave',
	'Shadowfen',
	'Stronghold',
	'Tanglewood',
	'Underkeep',
];

export interface Site {
	id: string; // crypto.randomUUID()
	type: 'site'; // discriminant
	name: string;
	objective: string;
	notes: string; // freeform markdown notes
	/** Summary (markdown) — a line or two, shown in the map's
	 *  marker card when a marker linked to this entity is selected. */
	shortDescription?: string;
	theme: DelveTheme | '';
	domain: DelveDomain | '';
	difficulty: ExpeditionDifficulty;
	ticks: number; // 0–40 (10 boxes × 4 ticks)
	denizens: string[]; // length 12 — one per DENIZEN_CELLS row
	complete: boolean;
	currentFeature?: string; // last rolled feature result
	currentDanger?: string; // last rolled danger result
	/** Content hash of the portrait stored in the blob endpoint; '' / absent = none. */
	portraitEtag?: string;
	/** @deprecated Inline base64 portrait — legacy/import-only; portraits now live
	 *  in the blob store and are referenced by portraitEtag. */
	imageUrl?: string;
	createdAt?: number; // Date.now() on creation
}

/** A Scene Challenge — a bounded, high-stakes situation resolved over several
 *  moves. Like a Journey it carries a rank (`difficulty`) and a progress track
 *  (`ticks`, marked by rank), plus two scene-specific extras: a free-text
 *  `consequences` (what happens if you fail or run out of time) and a separate
 *  four-segment `countdownFilled` track. */
export interface Scene {
	id: string; // crypto.randomUUID()
	type: 'scene'; // discriminant
	name: string;
	objective: string;
	/** What happens if you fail or run out of time (the countdown fills). */
	consequences: string;
	difficulty: ExpeditionDifficulty; // "rank"
	ticks: number; // 0–40 (10 boxes × 4 ticks) — progress track, marks by rank
	countdownFilled: number; // 0–4 filled countdown segments
	notes: string;
	/** Unused by scenes (no Description tab, not map-linkable); present so the
	 *  Expedition union shares the field. */
	shortDescription?: string;
	complete: boolean;
	/** Content hash of the portrait stored in the blob endpoint; '' / absent = none. */
	portraitEtag?: string;
	/** @deprecated Inline base64 portrait — legacy/import-only; portraits now live
	 *  in the blob store and are referenced by portraitEtag. */
	imageUrl?: string;
	createdAt?: number; // Date.now() on creation
}

/** Discriminated union of all expedition types. */
export type Expedition = Journey | Site | Scene;

/** Denizen cell definition for the 12-row d100 table. */
export interface DenizenCell {
	label: string;
	range: string;
	low: number;
	high: number;
}

/** One d100 row for the shared FoeRollDialog. `ref` is resolved to a foe by
 *  the caller's `resolve` fn (by name for the site denizen table). `label` is
 *  an optional frequency band and `range` an optional pre-formatted range
 *  string (else it's computed from low/high). */
export interface FoeRollRow {
	low: number;
	high: number;
	ref: string;
	label?: string;
	range?: string;
}

export const DENIZEN_CELLS: DenizenCell[] = [
	{ label: 'Very Common', range: '01–27', low: 1, high: 27 },
	{ label: 'Common', range: '28–41', low: 28, high: 41 },
	{ label: 'Common', range: '42–55', low: 42, high: 55 },
	{ label: 'Common', range: '56–69', low: 56, high: 69 },
	{ label: 'Uncommon', range: '70–75', low: 70, high: 75 },
	{ label: 'Uncommon', range: '76–81', low: 76, high: 81 },
	{ label: 'Uncommon', range: '82–87', low: 82, high: 87 },
	{ label: 'Uncommon', range: '88–93', low: 88, high: 93 },
	{ label: 'Rare', range: '94–95', low: 94, high: 95 },
	{ label: 'Rare', range: '96–97', low: 96, high: 97 },
	{ label: 'Rare', range: '98–99', low: 98, high: 99 },
	{ label: 'Unforeseen', range: '00', low: 100, high: 100 },
];

// ---------------------------------------------------------------------------
// Character data types
// ---------------------------------------------------------------------------

export interface CharacterData {
	// Identity
	name: string;
	background: string;
	/** Content hash of the portrait stored in the blob endpoint; '' / absent = none. */
	portraitEtag?: string;
	/** @deprecated Inline base64 portrait — legacy/import-only; portraits now live
	 *  in the blob store and are referenced by portraitEtag. */
	portrait?: string;

	// Core stats (1–4, rarely 5)
	edge: number;
	heart: number;
	iron: number;
	shadow: number;
	wits: number;

	/** Values of the fields the core rules and extensions add to a character
	 *  (Region of origin; YRT's religion, touched level and animal), keyed by
	 *  field id: an
	 *  option id, or text. A missing key reads as the field's default. See
	 *  characterFields.svelte.ts. */
	fields?: Record<string, string>;

	// Resources
	momentum: number; // –6 to dynamic max (10 − debilityCount)
	health: number; // 0–5  (blocked by Wounded)
	spirit: number; // 0–5  (blocked by Shaken)
	supply: number; // 0–5  (party-wide in full app)
	/** Values for global counters (field.global === true), keyed by field.id. */
	globalValues?: Record<string, string>;

	// Progress
	xp: number; // 0–30
	bonds: number; // 0–40
	failures: number; // 0–40
	/** Notes beneath the Bonds track — significant bonds formed. Markdown. */
	bondsFormed?: string;
	/** Notes beneath the Failures track — what the character learned from their failures. Markdown. */
	lessonsLearned?: string;

	// Debilities — Conditions
	wounded: boolean;
	unprepared: boolean;
	shaken: boolean;
	encumbered: boolean;
	// Banes
	maimed: boolean;
	corrupted: boolean;
	// Burdens
	cursed: boolean;
	tormented: boolean;

	// Collections
	vows: Vow[];
	assets: CharacterAsset[];

	// Combat state
	/** 0 = no initiative, 1 = character has initiative, 2 = foe has initiative. */
	initiative?: number;
	/** A modifier waiting for the character's next action roll, which takes
	 *  it and clears it (YRT's Confusion lowers it on a miss). −5 to 5;
	 *  absent = 0. */
	nextRoll?: number;
}

// ---------------------------------------------------------------------------
// Asset catalogue types
// ---------------------------------------------------------------------------

export type AssetCategory = 'Combat Talent' | 'Companion' | 'Path' | 'Ritual' | 'Touched';

/** One option in a radio or dropdown custom field on an asset card. */
export interface CustomFieldOption {
	id: string;
	label: string;
}

/**
 * Declares a custom input field on an asset definition.
 * Values are stored in `CharacterAsset.customValues` keyed by `field.id`.
 *
 * Types:
 *   string   — free-text input (optional placeholder)
 *   counter  — numeric pip tracker (maxValue, optional icon)
 *   radio    — mutually-exclusive buttons (options required)
 *   dropdown — select menu (options required)
 *   switch   — boolean on/off toggle
 *
 * position: 'top' renders before the preamble; 'bottom' renders after abilities.
 * default: initial value (string for string/radio/dropdown/switch; number for counter).
 */
export interface CustomFieldDef {
	id: string;
	type: 'string' | 'counter' | 'radio' | 'dropdown' | 'switch' | 'markdown';
	label: string;
	position?: 'top' | 'bottom'; // default 'top'
	default?: string | number;
	// string
	placeholder?: string;
	// counter
	/** The most pips; an ability may raise it while marked (`counterMax`). */
	maxValue?: number;
	icon?: string;
	/** One value per character, shared by every asset with this field: a
	 *  reference to a global field (mana), resolved by the API. */
	global?: boolean;
	/** `false`: commands and log links can show it but not change it. */
	writable?: boolean;
	// radio | dropdown
	options?: CustomFieldOption[];
}

export interface AssetAbility {
	enabled: boolean;
	text: string;
	name?: string;
	/** Move IDs referenced in this ability's text (e.g. ["move/strike", "move/clash"]). */
	moves?: string[];
	/** What the ability does to the character once, as one-time log links
	 *  (markdown + commands): written to the asset's log entry when the
	 *  ability is marked. See docs/data-schema.md → Ability log links. */
	log?: string;
	/** The rules grant the ability rather than sell it: marking it costs no
	 *  XP (Oathbreaker's third, at redemption). */
	free?: boolean;
	/** While it's marked, a counter of the asset tops out here instead of at
	 *  its `maxValue`, by the counter's id: Awakening's "Your simulacrum has
	 *  6 health" is `{ "health": 6 }`. */
	counterMax?: Record<string, number>;
}

export interface AssetDefinition {
	id: string;
	name: string;
	category: AssetCategory;
	source?: CatalogueSource;
	/** Optional icon override — slug of an SVG in #lib/icons/ (e.g.
	 *  "asset-wayfinder"). Falls back to the category icon when absent. */
	icon?: string;
	summary?: string;
	preamble?: string;
	postamble?: string;
	abilities: AssetAbility[];
	/** Custom input fields rendered in the asset body. Values stored in asset.customValues keyed by field.id. */
	customFields?: CustomFieldDef[];
	/**
	 * If set, only one asset with this group value may be owned at a time.
	 * Attempting to add a second will be blocked with a user-facing message.
	 */
	exclusiveGroup?: string;
	/**
	 * Maps a dropdown customField id → option value → maximum enabled ability count.
	 * e.g. { touchedLevel: { pure: 0, prime: 1, second: 2, third: 3, feral: 3 } }
	 * When the selected level changes downward the excess abilities are cleared.
	 */
	abilityMaxByField?: Record<string, Record<string, number>>;
	/** Character fields (ids) the card shows as a line of text, e.g. a Touched
	 *  asset's ["touched", "touchedAnimal"] → "Second · Wolf". The first text
	 *  one with a value also names the asset's chit on the sheet. */
	characterFields?: string[];
	[key: string]: unknown;
}

export interface RarityDefinition {
	id: string;
	name: string;
	assetId: string; // the asset this rarity belongs to (1-to-1)
	source?: CatalogueSource;
	xpCost: number; // typically 3, 4, or 5
	description: string;
}

// Default values for a freshly created character
export const DEFAULT_CHARACTER: CharacterData = {
	name: 'New Character',
	background: '',
	edge: 1,
	heart: 1,
	iron: 1,
	shadow: 1,
	wits: 1,
	momentum: 2,
	health: 5,
	spirit: 5,
	supply: 5,
	globalValues: {},
	fields: {},
	xp: 0,
	bonds: 0,
	failures: 0,
	bondsFormed: '',
	lessonsLearned: '',
	wounded: false,
	unprepared: false,
	shaken: false,
	encumbered: false,
	maimed: false,
	corrupted: false,
	cursed: false,
	tormented: false,
	vows: [],
	assets: [],
};

// ---------------------------------------------------------------------------
// Community types (regions + standalone NPCs)
// ---------------------------------------------------------------------------

export type NpcRelationship = 'neutral' | 'bond' | 'foe';

/** @deprecated Legacy NPC type embedded in communities. Kept for data migration only. */
export interface CommunityNpc {
	id: string;
	name: string;
	role: string;
	goal: string;
	descriptor: string;
	relationship: NpcRelationship;
	notes: string;
}

export interface Community {
	id: string;
	name: string;
	region: string;
	/** Optional container this settlement sits within — another settlement or a
	 *  landmark, stored as a "kind:id" entity ref (see entityContainment.ts).
	 *  Part of the Connections containment tree; when set, `region` is inherited
	 *  from the parent chain. Empty/absent = top-level. */
	within?: string;
	location: string;
	locationDescription: string;
	trouble: string;
	/** Lodestar settlement suite — populated when Lodestar is enabled; a Classic
	 *  settlement leaves these empty (all optional). The panel shows them under
	 *  Lodestar, or whenever one has a value. */
	type?: string;
	condition?: string;
	firstLook?: string;
	disposition?: string;
	projects?: string;
	culturalTouchstones?: string;
	notes: string; // long-form description (Description tab)
	/** Summary (markdown) — a line or two, shown in the map's
	 *  marker card when a marker linked to this entity is selected. */
	shortDescription?: string;
	situationalNotes?: string; // short situational notes — conditions, trouble (Core tab)
	/** Content hash of the portrait stored in the blob endpoint; '' / absent = none. */
	portraitEtag?: string;
	/** @deprecated Inline base64 portrait — legacy/import-only; portraits now live
	 *  in the blob store and are referenced by portraitEtag. */
	imageUrl?: string;
	createdAt?: number; // Date.now() on creation
}

export interface Npc {
	id: string;
	name: string;
	role: string;
	goal: string;
	descriptor: string;
	/** Lodestar's Character: First Look oracle — an at-a-glance visual impression
	 *  (well-armed, cloaked, weathered, …). Optional; absent for legacy NPCs
	 *  and for NPCs created while Lodestar is disabled. */
	firstLook?: string;
	/** What the NPC was doing when first encountered (patrolling, mending,
	 *  resting, …). Optional; absent for legacy NPCs and for NPCs created
	 *  while Delve is disabled. */
	activity?: string;
	/** The NPC's initial disposition toward the party (helpful, wary,
	 *  hostile, …). Optional; absent for legacy NPCs and for NPCs created
	 *  while both Delve and Lodestar are disabled. */
	disposition?: string;
	relationship: NpcRelationship;
	/** Optional container this NPC is in — a settlement or landmark, stored as a
	 *  "kind:id" entity ref (see entityContainment.ts). The structured parent in
	 *  the Connections tree; complementary to the free-text `location` below,
	 *  which is an unstructured sub-spot ("the victualler's back room"). */
	within?: string;
	location: string; // free-text whereabouts / sub-spot — not an entity ref
	notes: string; // long-form description (Description tab)
	situationalNotes?: string; // short situational notes (Core tab)
	/** Content hash of the portrait stored in the blob endpoint; '' / absent = none. */
	portraitEtag?: string;
	/** @deprecated Inline base64 portrait — legacy/import-only; portraits now live
	 *  in the blob store and are referenced by portraitEtag. */
	imageUrl?: string;
	deceased?: boolean; // alive (default/absent) vs deceased
	createdAt?: number; // Date.now() on creation
}

/**
 * A Place is a distinct connection type — an inn or market inside a larger
 * community, or a remote location such as a dire forest or ruin. It's not a
 * Site (those are Delve-mechanic expeditions with progress tracks). Shares
 * the Community field set today so the two render in the same card, but is
 * stored as its own entity kind so future divergence (place-specific fields)
 * doesn't require a schema shuffle.
 */
export interface Place {
	id: string;
	name: string;
	region: string;
	/** Optional container this landmark sits within — a settlement or another
	 *  landmark, stored as a "kind:id" entity ref (see entityContainment.ts).
	 *  Part of the Connections containment tree; when set, `region` is inherited
	 *  from the parent chain. Empty/absent = a freestanding wilderness landmark.
	 *  Supersedes the settlement-only `withinSettlementId` below. */
	within?: string;
	/** The place's landmark — what it is (rolled from a Landmark oracle:
	 *  Overland / Coastal for the wilds, Settlement Landmark when nested). */
	location: string;
	locationDescription: string;
	/** @deprecated Superseded by the generalized `within` ref (which can point at
	 *  any settlement OR landmark). Migrated to `within = "community:<id>"` on
	 *  load; still read for back-compat. Was: optional parent settlement id. */
	withinSettlementId?: string;
	/** Export/import-only: the parent settlement's NAME. Written on export (in
	 *  place of the raw id, which is minted per-user) and resolved back to a
	 *  withinSettlementId on import — mirrors how bundled maps re-link owners by
	 *  name. Never persisted on a live Place. */
	withinSettlementName?: string;
	/** @deprecated Places are locations, not communities — Settlement Trouble no
	 *  longer rolls for a Place. Kept for back-compat; shown only if populated. */
	trouble: string;
	notes: string; // long-form description (Description tab)
	/** Summary (markdown) — a line or two, shown in the map's
	 *  marker card when a marker linked to this entity is selected. */
	shortDescription?: string;
	situationalNotes?: string; // short situational notes (Core tab)
	/** Content hash of the portrait stored in the blob endpoint; '' / absent = none. */
	portraitEtag?: string;
	/** @deprecated Inline base64 portrait — legacy/import-only; portraits now live
	 *  in the blob store and are referenced by portraitEtag. */
	imageUrl?: string;
	createdAt?: number; // Date.now() on creation
}

// ---------------------------------------------------------------------------

// Ticks earned per Mark Progress action by difficulty
export const VOW_MARK_TICKS: Record<VowDifficulty, number> = {
	troublesome: 12,
	dangerous: 8,
	formidable: 4,
	extreme: 2,
	epic: 1,
};

/** Endure Stress cost (−value) suffered when forsaking a vow of each rank. */
export const VOW_FORSAKE_STRESS: Record<VowDifficulty, number> = {
	troublesome: 1,
	dangerous: 2,
	formidable: 3,
	extreme: 4,
	epic: 5,
};
