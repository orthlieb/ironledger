// =============================================================================
// Iron Ledger — Foe Store (Svelte 5 module-level $state)
//
// Provides:
//   • loadFoes()              — fetch + cache foe catalogue (idempotent)
//   • getFoes()               — full list of FoeDef (reactive, unfiltered)
//   • getVisibleFoes()        — foes filtered by enabled expansions + overrides
//   • getFoeNatures()         — distinct nature values in display order
//   • getFoeSources()         — distinct source tags ('base'|'delve'|'yrt')
//   • getVisibleFoeSources()  — visible sources after filtering
//   • findFoe(id)             — lookup by id (never filtered)
//   • resolveFoeDescription() — description + active-expansion addenda
//   • resolveFoeScale()       — scale / solitary after active overrides
//
// Expansion foe overrides:
//   Each extension may ship foes/overrides.json, which hides base foes or
//   gives them an addendum, a new name or their own tiers. Overrides apply
//   only while that extension is enabled, through getVisibleFoes and the
//   resolve* functions; findFoe/findDenizenFoe are never filtered, so
//   existing FoeEncounter records keep resolving.
//
// Constants re-exported for use in components:
//   • FOE_RANKS               — rank label + mechanics
//   • FOE_QUANTITIES          — quantity options with rank adjustments
//   • FOE_NATURE_COLORS       — nature → CSS hex colour
// =============================================================================

import type { FoeDef, FoeEncounter, FoeNature, CatalogueSource } from '#lib/types.js';
import { getExtensions, isSourceEnabled } from '#lib/expansionStore.svelte.js';
import { encounterFoeDef, foeHarm } from '#lib/foeExtras.js';
import { fetchCatalogue } from '#lib/catalogueFetch.js';
import { withScaleOverrides } from '#lib/foeScale.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FoeOverride {
	present?: boolean;
	addendum?: string;
	/** Rename the foe for display — pickers, cards, command-bar toasts,
	 *  AI prompts. Lookups by id and portrait filename stay keyed on the
	 *  base entity (so an in-flight FoeEncounter still resolves whether
	 *  or not the override is active). Only the first active override's
	 *  `name` wins, same precedence as `addendum`. */
	name?: string;
	/** Give the foe a size scale (or other tiers) in place of its own
	 *  Solo / Pack / Horde, same shape as `FoeDef.scale`. The tiers take
	 *  the same rank steps, so encounters still store `quantity`. First
	 *  active override's `scale` wins. */
	scale?: FoeDef['scale'];
	/** Mark the foe solitary while this expansion is active. Ignored when a
	 *  scale applies. */
	solitary?: boolean;
}

export interface FoeOverridesFile {
	source: CatalogueSource;
	overrides: Record<string, FoeOverride>;
}

// ---------------------------------------------------------------------------
// Module-level state (shared across all component instances)
// ---------------------------------------------------------------------------

let _foes: FoeDef[] = $state([]);
let _overrides: FoeOverridesFile[] = $state([]);
let _loading = $state(false);
let _loaded = false;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const RANK_COLORS: Record<number, { bg: string; text: string }> = {
	1: { bg: '#2B2B2B', text: '#E0E0E0' },
	2: { bg: '#7A1E1E', text: '#FFD0D0' },
	3: { bg: '#C53A2D', text: '#FFFFFF' },
	4: { bg: '#FF7A2F', text: '#1C0800' },
	5: { bg: '#FF2E2E', text: '#FFFFFF' },
};

export const FOE_RANKS: Record<number, { label: string; progressPerHit: number; harm: number }> = {
	1: { label: 'Troublesome', progressPerHit: 12, harm: 1 },
	2: { label: 'Dangerous', progressPerHit: 8, harm: 2 },
	3: { label: 'Formidable', progressPerHit: 4, harm: 3 },
	4: { label: 'Extreme', progressPerHit: 2, harm: 4 },
	5: { label: 'Epic', progressPerHit: 1, harm: 5 },
};

export { FOE_QUANTITIES } from './foeScale.js';

export const FOE_NATURE_COLORS: Record<FoeNature, string> = {
	Ironlander: '#7A9AB8',
	Firstborn: '#B87AE8',
	Animal: '#3DBF82',
	Beast: '#F08840',
	Horror: '#E03050',
	Anomaly: '#20BCCC',
	Construct: '#A8A8A8',
};

// Source order for display — derived from the extension manifest at read
// time (getExtensions returns registered extensions in manifest `order`),
// so a new expansion appears in the list without a code edit here.
function sourceOrder(): CatalogueSource[] {
	return getExtensions().map((e) => e.id);
}

// Nature display order
const NATURE_ORDER: FoeNature[] = [
	'Ironlander',
	'Firstborn',
	'Animal',
	'Beast',
	'Horror',
	'Anomaly',
	'Construct',
];

// ---------------------------------------------------------------------------
// Fetch
// ---------------------------------------------------------------------------

/**
 * Fetch foe catalogue from /api/catalogue/foes and cache it for the session.
 * Idempotent — safe to call multiple times; only fetches once.
 */
export async function loadFoes(): Promise<void> {
	if (_loaded || _loading) return;
	_loading = true;
	try {
		const res = await fetchCatalogue('/api/catalogue/foes');
		if (!res.ok) throw new Error(`Foe fetch failed: ${res.status}`);
		const json = (await res.json()) as { foes: FoeDef[]; overrides?: FoeOverridesFile[] };
		_foes = json.foes.sort((a, b) => a.name.localeCompare(b.name));
		_overrides = json.overrides ?? [];
		_loaded = true;
	} catch (err) {
		console.error('[foeStore] Failed to load foes:', err);
	} finally {
		_loading = false;
	}
}

// ---------------------------------------------------------------------------
// Accessors (reactive — reads tracked by $derived)
// ---------------------------------------------------------------------------

/** All loaded foe definitions (unfiltered — for render-time resolution). */
export function getFoes(): FoeDef[] {
	return _foes;
}

/**
 * Foes whose source is currently enabled AND that aren't marked absent by
 * any active expansion override. Used by pickers; find* lookups stay
 * unfiltered so existing FoeEncounter records always resolve.
 */
export function getVisibleFoes(): FoeDef[] {
	return _foes.filter((f) => {
		if (!isSourceEnabled(foeSource(f))) return false;
		// Any active expansion can veto presence by marking present: false.
		for (const file of _overrides) {
			if (!isSourceEnabled(file.source)) continue;
			if (file.overrides[f.id]?.present === false) return false;
		}
		return true;
	});
}

/** Distinct nature values in canonical display order. */
export function getFoeNatures(): FoeNature[] {
	const present = new Set(_foes.map((f) => f.nature));
	return NATURE_ORDER.filter((n) => present.has(n));
}

/** Distinct source tags present in the catalogue, in canonical display order. */
export function getFoeSources(): CatalogueSource[] {
	const present = new Set(_foes.map((f) => foeSource(f)));
	return sourceOrder().filter((s) => present.has(s));
}

/** Visible sources after expansion filtering. */
export function getVisibleFoeSources(): CatalogueSource[] {
	return getFoeSources().filter((s) => isSourceEnabled(s));
}

/** Look up a single foe definition by id. Never filtered. */
export function findFoe(id: string): FoeDef | undefined {
	return _foes.find((f) => f.id === id);
}

/** A foe encounter's definition as it fights: its variant's extras laid
 *  over the foe's (foeExtras.ts's encounterFoeDef). Undefined when the foe
 *  isn't in the catalogue. */
export function encounterFoe(enc: Pick<FoeEncounter, 'foeId' | 'variant'>): FoeDef | undefined {
	return encounterFoeDef(findFoe(enc.foeId), enc);
}

/** The harm a foe encounter deals: its rank's, or an escalating foe's
 *  current harm (foeExtras.ts's foeHarm). */
export function encounterHarm(enc: FoeEncounter): number {
	return foeHarm(enc, encounterFoe(enc), FOE_RANKS[enc.effectiveRank]?.harm ?? 0);
}

/**
 * Return the foe's base description plus any addenda contributed by
 * currently-enabled expansion overrides, separated by blank lines.
 * Used when rendering FoeCard and the FoePickerDialog confirm view.
 */
export function resolveFoeDescription(foe: FoeDef): string {
	const parts: string[] = [];
	if (foe.description) parts.push(foe.description);
	for (const file of _overrides) {
		if (!isSourceEnabled(file.source)) continue;
		const add = file.overrides[foe.id]?.addendum;
		if (add) parts.push(add);
	}
	return parts.join('\n\n');
}

/**
 * The foe's display name after any active expansion override. Pickers,
 * cards, command-bar toasts, and AI prompts should call this instead
 * of reading `foe.name` directly, so a YRT-renamed "Altan" (base
 * `ironsworn/giant`) shows up as Altan everywhere a user sees it.
 * Internal lookups (findFoe, foePortraitUrl by filename, FoeEncounter
 * persistence by id) continue to key on the base record, so toggling
 * the override on/off never orphans an existing encounter.
 */
export function resolveFoeName(foe: FoeDef): string {
	for (const file of _overrides) {
		if (!isSourceEnabled(file.source)) continue;
		const rename = file.overrides[foe.id]?.name;
		if (typeof rename === 'string' && rename.trim()) return rename;
	}
	return foe.name;
}

/**
 * The scale fields (`scale`, `solitary`) after any active expansion
 * override, for the foeScale.ts helpers (quantity options, heading, label).
 * An override's `scale` or `solitary` replaces the foe's own; the first
 * active override that sets one wins.
 */
export function resolveFoeScale(
	foe: FoeDef | null | undefined,
): Pick<FoeDef, 'scale' | 'solitary'> | null {
	if (!foe) return null;
	const active = _overrides
		.filter((file) => isSourceEnabled(file.source))
		.map((file) => file.overrides[foe.id]);
	return withScaleOverrides(foe, active);
}

// ---------------------------------------------------------------------------
// Site denizens — a slot holds a foe's id (picked from the list) or the text
// typed into it. Never filtered.
// ---------------------------------------------------------------------------

/** The foe a denizen slot names: by id, else by name as typed (the name it
 *  shows here, or the catalogue's), ignoring case. */
export function findDenizenFoe(ref: string): FoeDef | undefined {
	if (!ref) return undefined;
	const byId = findFoe(ref);
	if (byId) return byId;
	const lower = ref.trim().toLowerCase();
	return _foes.find(
		(f) => resolveFoeName(f).toLowerCase() === lower || f.name.toLowerCase() === lower,
	);
}

/** A denizen slot as shown: a picked foe's name, else the text typed. */
export function denizenLabel(ref: string): string {
	const def = ref ? findFoe(ref) : undefined;
	return def ? resolveFoeName(def) : ref;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Canonical source tag for a foe. Reads the explicit `source` field first,
 * falling back to id-prefix derivation for un-migrated entries.
 */
export function foeSource(foe: FoeDef): CatalogueSource {
	if (foe.source) return foe.source;
	if (foe.id.startsWith('ironsworn/')) return 'base';
	if (foe.id.startsWith('delve/')) return 'delve';
	if (foe.id.startsWith('yrt/')) return 'yrt';
	return 'base';
}

/**
 * Compute the effective rank after applying a quantity rank adjustment,
 * clamped to [1, 5].
 */
export function effectiveRank(baseRank: number, rankAdj: number): number {
	return Math.min(5, Math.max(1, baseRank + rankAdj));
}
