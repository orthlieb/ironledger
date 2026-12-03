/**
 * @ironledger/shared
 *
 * TypeScript types shared between the API and the web frontend, plus the
 * condition and command parsers (plain JS, re-exported at the bottom).
 * Both apps import from here — no duplication, no drift.
 *
 * Rule: this package must have ZERO runtime dependencies.
 *
 * Imports resolve to the compiled, gitignored `dist/`: `npm install` builds
 * it (the `prepare` script), and the web app's dev, build, check and test
 * scripts rebuild it first, so a change here reaches them without a step.
 */

// ---------------------------------------------------------------------------
export interface ApiError {
  statusCode: number;
  error: string;
  message: string;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export interface AuthUser {
  id: string; // UUID
  email: string;
  role: string; // 'user' | 'admin'
}

// ---------------------------------------------------------------------------
// Character
// ---------------------------------------------------------------------------

/** Summary returned by GET /characters — no data blob */
export interface CharacterSummary {
  id: string;
  name: string;
  createdAt: string; // ISO 8601
  updatedAt: string;
}

/** Full character returned by GET /characters/:id — includes data blob */
export interface CharacterFull extends CharacterSummary {
  data: CharacterData;
}

/**
 * The character data blob stored in the DB as JSONB.
 * Mirrors the object structure used by the existing ironledger.html localStorage format.
 * Kept as a loose Record to allow the game format to evolve without schema changes.
 */
export type CharacterData = Record<string, unknown>;

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

export interface HistoryEntry {
  id: string;
  entryHtml: string;
  occurredAt: string; // ISO 8601
}

// ---------------------------------------------------------------------------
// Catalogue (static game data)
// ---------------------------------------------------------------------------

/** Asset definition — mirrors the JSON structure in assets_*.json */
export interface AssetDefinition {
  id: string;
  name: string;
  category: 'Combat Talent' | 'Companion' | 'Path' | 'Ritual' | 'Touched';
  summary?: string;
  preamble?: string;
  postamble?: string;
  abilities: AssetAbility[];
  /** When it can be used: a condition expression (docs/command-language.md → Conditions). */
  preconditions?: string;
  /** Max number of pips in the counter/health tracker. Renders a pip row in the asset card. */
  counterMax?: number;
  /** Label shown next to the pip row — e.g. "Health", "Doses", "Charges". */
  counterLabel?: string;
  /** CSS colour for filled counter pips — e.g. "#8aab20" for poison green. */
  counterColor?: string;
  /** Canonical icon name for the header badge — maps to an SVG in the icon set.
   *  e.g. "heart", "skull-and-crossbones", "sword", "shield", "eye", "moon". */
  counterIcon?: string;
  /** If present, renders one labelled text input per entry (e.g. ["Companion Name"] or ["God's Name", "Stat"]). */
  nameLabels?: string[];
  /** If present, renders mutually-exclusive radio buttons side by side (e.g. Ironclad armor choice). */
  radioLabels?: string[];
  [key: string]: unknown; // allow future fields without breaking the type
}

export interface AssetAbility {
  enabled: boolean;
  text: string;
  name?: string;
}

/**
 * Catalogue source / expansion tag — an extension id. Historically the fixed
 * union `'base' | 'delve' | 'yrt'`; now any extension id (see the extensions
 * registry) so new expansions need no type change. `'base'` = core content.
 */
export type CatalogueSource = string;

/** One move- or oracle-category record contributed by an extension. Merged
 *  across all enabled extensions to drive picker order, icons, and tint
 *  colours — see `extensionCategories.svelte.ts` on the client. First-declared
 *  wins on duplicate `key` (legitimate: an extension that only adds moves to
 *  an existing category doesn't redeclare it). */
export interface CategoryDef {
  /** Exact category string that appears on move.category / oracle.category. */
  key: string;
  /** Icon slug in $lib/icons/ or extensions/<id>/icons/ (filename minus .svg).
   *  Omitted → the picker falls back to person-running-solid (moves) or
   *  dice-d100-solid (oracles). */
  icon?: string;
  /** CSS colour token or literal (e.g. `var(--color-wits)` or `#7E57C2`).
   *  Omitted → falls back to `var(--text-accent)`. */
  color?: string;
  /** Sort key within the merged list. Missing → sorts last. Moves consult
   *  this for picker order; oracles keep their alphabetical sort but pick
   *  up icon+colour from the same record. */
  order?: number;
}

/**
 * A rule a content pack adds to the change pipeline (docs/extensions.md →
 * Rules). `on: "change"`: when a value of an `owner` changes and its `if`
 * goes from false to true. `on: "roll"`: after a roll whose `if` holds (it
 * reads the outcome, the move, the roller's values and `foe.*`). It either
 * offers (`offer`: a log entry, markdown with command links, the default)
 * or does (`do`: value commands made at once, through the rules).
 */
export interface PackRuleDef {
  /** Unique in its pack, kebab-case; known as `<pack>/<id>`. */
  id: string;
  on: 'change' | 'roll';
  /** A change rule's owner: whose values its `if` reads. */
  owner?: 'character' | 'foe' | 'journey' | 'site' | 'scene' | 'vow' | 'asset';
  if: string;
  /** The offer's log title, and a `do` change's reason; the pack's name if
   *  left out. `{character}`, `{foe}` and `{name}` (the owner's) fill in. */
  title?: string;
  offer?: string;
  do?: string[];
}

/** Public metadata for one registered extension (served at /catalogue/extensions). */
export interface ExtensionInfo {
  id: string;
  name: string;
  description: string;
  defaultEnabled: boolean;
  order: number;
  /** Oracle keys this extension hides from the picker when enabled — used by
   *  supersession pairs (e.g. Lodestar's Core: Descriptor/Focus supersede
   *  Delve's Feature Aspect/Focus). Absent means suppresses nothing. */
  suppressesOracles?: string[];
  /** Base-oracle-key → replacement-key rewrites this extension applies while
   *  enabled. Consumers that ask for the base key transparently get the
   *  replacement, and the base key is also hidden from the oracle picker
   *  (union'd into suppressedOracleKeys()) so the two never both appear.
   *  When multiple enabled extensions supersede the same base key, the one
   *  with the lower manifest `order` wins. Example: YRT sets
   *  `{ "region": "yrtRegion" }` so `resolveOracleKey('region')` returns
   *  `'yrtRegion'` when YRT is on. */
  supersedesOracles?: Record<string, string>;
  /** Base-culture-key → replacement-key rewrites for the settlement builder
   *  while this extension is enabled (YRT: elves → verdani). */
  supersedesCultures?: Record<string, string>;
  /** Move categories this extension introduces (picker order + icon + tint). */
  moveCategories?: CategoryDef[];
  /** Oracle categories this extension introduces (icon + tint; picker order
   *  stays alphabetical). */
  oracleCategories?: CategoryDef[];
  /** Optional pointer to this extension's reference wiki / documentation.
   *  When set (and the extension is enabled), the Hamburger → Info submenu
   *  adds one item that opens `url` in a new tab, labelled `label`. Exactly
   *  one entry per extension. External URL — the HamburgerMenu opens it
   *  with `target="_blank" rel="noopener noreferrer"`. */
  infoLink?: { label: string; url: string };
  /** Fields this extension declares (docs/character-fields.md), in
   *  declaration order: party, character and global ones. Checked by
   *  gen-extensions-manifest. */
  fields?: CharacterFieldDef[];
  /** The heading over its party and character fields on the sheet: left
   *  out, the extension's `name`; text, that text; `false`, no heading. */
  fieldsHeading?: string | false;
  /** Rules it adds to the change pipeline, in the order they run (after
   *  the built-in ones and earlier packs'). Checked by gen-extensions-manifest. */
  rules?: PackRuleDef[];
  /** Rules it replaces while on, by id: a built-in one's (`fight-ends`) or
   *  another pack's (`yrt/escalating-harm`). */
  supersedesRules?: string[];
}

/** One choice of a dropdown or radio character field. */
export interface CharacterFieldOption {
  id: string;
  label: string;
}

/** A field an extension adds to every character: shown on the sheet and in
 *  New Character, rolled from an oracle, and readable by preconditions. */
export interface CharacterFieldDef {
  /** camelCase, unique across extensions; the key in `character.fields` and
   *  the precondition key. */
  id: string;
  label: string;
  /** The asset custom field types: dropdown, radio, counter (pips 0 to
   *  maxValue), switch, string (one line) and markdown (notes). */
  type: 'dropdown' | 'radio' | 'string' | 'counter' | 'switch' | 'markdown';
  options?: CharacterFieldOption[];
  /** counter only: the most pips. */
  maxValue?: number;
  /** Instead of `options`: one option per row of an oracle, labelled by the
   *  row's `label` property (default `value`). */
  optionsFrom?: { oracle: string; label?: string };
  /** The value for a character made before the field existed; `""` is no
   *  choice. New Character starts every field empty. */
  default: string;
  placeholder?: string;
  /** While this condition is false the field is hidden (and keeps its value,
   *  unless `clearWhenHidden`). */
  if?: string;
  /** With `if`: a change that hides or shows the field puts it back to its
   *  default, so a value doesn't outlive the condition it was chosen under
   *  (Touched set to Pure leaves no animal). Default false. */
  clearWhenHidden?: boolean;
  /** Whose the value is (docs/command-language.md → Scopes): `party` (one
   *  value every character shares), `character` (the default), or `global`
   *  (one per character, shared by the assets that refer to it, like mana).
   *  Party and character values live in `character.fields`, global ones in
   *  `character.globalValues`. */
  scope?: 'party' | 'character' | 'global';
  /** `false`: commands and log links can show and test the value but not
   *  change it; the sheet edits it either way. Default true. */
  writable?: boolean;
  /** dropdown only: a value that isn't an option is kept as typed. */
  custom?: boolean;
  /** global only: the icon on its assets' counter. */
  icon?: string;
  /** The oracle New Character's die rolls, by key. */
  roll?: { oracle: string; from?: string; column?: { field: string; from: string } };
  tooltip?: string;
}

/** Move definition — mirrors the JSON structure in moves/*.json */
export interface MoveDefinition {
  id: string;
  name: string;
  category: string;
  source?: CatalogueSource;
  triggerShort: string;
  trigger: string;
  stats?: MoveStat[];
  strong?: string;
  weak?: string;
  miss?: string;
  notes?: string;
  progressTrack?: string;
  progressSource?: string;
  spellRoll?: boolean;
  /**
   * When true, a roll of this move is downgraded one hit level (strong→weak,
   * weak→miss) if the character does NOT have initiative (`initiative !== 1`).
   * The downgraded result is what lands in the log. Used by the Lodestar
   * flexible End the Fight: you may roll it without initiative, at greater risk.
   */
  initiativeDowngrade?: boolean;
  /** When it can be used: a condition expression (docs/command-language.md → Conditions). */
  preconditions?: string;
  /** What the move acts on, asked for in the Moves dialog: a vow (Reach a
   *  Milestone, Fulfill Your Vow, Forsake Your Vow, Advance a Threat) or a
   *  companion (Companion Endure Harm). The choice binds `vow` or `companion`
   *  in the move's links (docs/command-language.md → Moves that act on a vow
   *  or a companion). */
  choose?: 'vow' | 'companion';
  /**
   * Optional log entry title template. Supports placeholders:
   *   {character}   active character's name
   *   {stat}        stat used in the roll (capitalised)
   *   {expedition}  active expedition/site/journey name
   *   {foe}         active foe name
   *   {move}        move's literal name from the data file
   *
   * When absent the renderer falls back to:
   *   "{character} — {move name} ({stat})"   for action / spell / table rolls
   *   "{character} — {move name}"            for progress and no-roll moves
   */
  logTitle?: string;
  [key: string]: unknown;
}

export interface MoveStat {
  stat: string;
  desc: string;
}

/**
 * Foe override — lets an expansion reshape the base foe catalogue:
 *   present:  false hides the foe from pickers while that expansion is active
 *   addendum: appended to the foe's description when that expansion is active
 *   name:     renames the foe for display while that expansion is active
 *   scale:    replaces the foe's Solo / Pack / Horde with its own tiers
 *   solitary: marks the foe one of a kind while that expansion is active
 *
 * Stored per-expansion in apps/api/data/foes/foes_overrides_<source>.json.
 * The override's `source` is the expansion that owns the override, not the
 * foe's original source.
 */
export interface FoeOverride {
  present?: boolean;
  addendum?: string;
  name?: string;
  scale?: { heading: string; tiers: string[] };
  solitary?: boolean;
}

/** One expansion's foe overrides — keyed by foe id. */
export interface FoeOverridesFile {
  source: CatalogueSource;
  overrides: Record<string, FoeOverride>;
}

export interface OracleEntry {
  topRange: number;
  value: string | Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

/** Status of a single admin invitation as seen by the admin UI. */
export type InviteStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export interface AdminInvite {
  id: string;
  email: string;
  displayName: string | null;
  role: string; // always 'user' for now — admin invites disallowed
  invitedBy: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  acceptedUserId: string | null;
  revokedAt: string | null;
  createdAt: string;
  status: InviteStatus; // derived server-side
}

/** Admin response after POST /admin/invites — includes the one-time raw URL. */
export interface CreateInviteResult {
  invite: AdminInvite;
  url: string; // always returned so admin can copy if mail fails
}

/** Public view of an invite, returned by GET /invites/:token. */
export interface InvitePreview {
  email: string;
  displayName: string | null;
  expiresAt: string;
}

export interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  role: string;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  characterCount: number;
  encounterCount: number;
  expeditionCount: number;
}

export interface AdminStats {
  totalUsers: number;
  activeUsers7d: number;
  activeUsers30d: number;
  totalCharacters: number;
  totalEncounters: number;
  totalExpeditions: number;
  currentlyLoggedIn: number;
}

export interface TimeseriesBucket {
  label: string;
  timestamp: string;
  newUsers: number;
  activeUsers: number;
  totalUsers: number;
}

export interface UserTimeseries {
  timeframe: string;
  buckets: TimeseriesBucket[];
}

export interface AuditEvent {
  id: string;
  adminId: string | null;
  adminEmail: string | null;
  eventType: string;
  ipAddress: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Maintenance
// ---------------------------------------------------------------------------

export interface MaintenanceStatus {
  enabled: boolean;
  message: string | null;
  shutdownAt: string | null;
}

// Registration lock
// ---------------------------------------------------------------------------

export interface RegistrationLockStatus {
  locked: boolean;
  message: string | null;
}

// Broadcast banner
// ---------------------------------------------------------------------------

export type BroadcastSeverity = 'info' | 'warning';

export interface BroadcastStatus {
  active: boolean;
  message: string | null;
  severity: BroadcastSeverity;
  postedAt: string | null; // ISO timestamp — dismissal key
}

// Combined public status — polled by the app shell on an interval.
export interface SystemStatus {
  maintenance: MaintenanceStatus;
  broadcast: BroadcastStatus;
}

// Condition expressions (docs/command-language.md → Conditions). Plain JS so
// the build-time content checker can import it from source.
export * from './condition.js';
export * from './command.js';
export * from './rules.js';
