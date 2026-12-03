/**
 * Foe quantity / scale options.
 *
 * Every foe is picked at one of three steps, each raising its rank: solo
 * (+0), pack (+1), horde (+2). Most foes label those steps by how many turn
 * up. A foe whose threat comes from its size instead carries a `scale` in its
 * definition: a heading ("Size") and two or three tier labels ("Cat-sized",
 * "Dog-sized", "Pony-sized") shown in place of Solo / Pack / Horde. The tiers
 * ride the same steps and rank adjustments, so the encounter record and
 * everything that reads `quantity` are unchanged. A two-tier scale offers
 * only the first two steps.
 *
 * A foe that is one of a kind, or a place, sets `solitary` instead: it offers
 * the one step, labelled "Solitary", and keeps its base rank.
 *
 * Pure module (no runtime stores) so the helpers can be unit tested.
 */
import type { FoeDef, FoeQuantity } from './types.js';

export interface FoeQuantityOption {
	value: FoeQuantity;
	label: string;
	rankAdj: number;
	desc: string;
}

export const FOE_QUANTITIES: FoeQuantityOption[] = [
	{ value: 'solo', label: 'Solo', rankAdj: 0, desc: 'One foe' },
	{ value: 'pack', label: 'Pack (2–4)', rankAdj: 1, desc: '+1 rank' },
	{ value: 'horde', label: 'Horde (5+)', rankAdj: 2, desc: '+2 ranks' },
];

/** The single option of a solitary foe. */
export const SOLITARY: FoeQuantityOption[] = [
	{ value: 'solo', label: 'Solitary', rankAdj: 0, desc: 'One of its kind' },
];

const RANK_ADJ_DESC = ['Base rank', '+1 rank', '+2 ranks'];

/** The tier labels of a usable scale, or null (absent, or not 2–3 non-empty labels). */
function scaleTiers(def: Pick<FoeDef, 'scale' | 'solitary'> | null | undefined): string[] | null {
	const tiers = def?.scale?.tiers;
	if (!Array.isArray(tiers) || tiers.length < 2 || tiers.length > 3) return null;
	if (!tiers.every((t) => typeof t === 'string' && t.trim())) return null;
	return tiers;
}

/** The options to offer for this foe: its scale tiers, Solitary, else Solo / Pack / Horde. */
export function foeQuantities(
	def: Pick<FoeDef, 'scale' | 'solitary'> | null | undefined,
): FoeQuantityOption[] {
	const tiers = scaleTiers(def);
	if (!tiers) return def?.solitary ? SOLITARY : FOE_QUANTITIES;
	return tiers.map((label, i) => ({ ...FOE_QUANTITIES[i], label, desc: RANK_ADJ_DESC[i] }));
}

/** The selector's heading: the scale's heading, else "Quantity". */
export function quantityHeading(
	def: Pick<FoeDef, 'scale' | 'solitary'> | null | undefined,
): string {
	return (scaleTiers(def) && def?.scale?.heading?.trim()) || 'Quantity';
}

/** The option for a stored quantity. A value past a two-tier scale falls back to the generic label. */
export function quantityOption(
	def: Pick<FoeDef, 'scale' | 'solitary'> | null | undefined,
	value: FoeQuantity,
): FoeQuantityOption | undefined {
	return (
		foeQuantities(def).find((q) => q.value === value) ??
		FOE_QUANTITIES.find((q) => q.value === value)
	);
}

/** Display label for a stored quantity (e.g. "Dog-sized", "Pack (2–4)"). */
export function quantityLabel(
	def: Pick<FoeDef, 'scale' | 'solitary'> | null | undefined,
	value: FoeQuantity,
): string {
	return quantityOption(def, value)?.label ?? value;
}

/**
 * A foe's scale fields after expansion overrides (foeStore's resolveFoeScale
 * passes the active ones, in load order). The first override that sets
 * `scale` replaces the foe's; likewise `solitary`. The foe is not modified.
 */
export function withScaleOverrides(
	def: Pick<FoeDef, 'scale' | 'solitary'>,
	overrides: ReadonlyArray<Pick<FoeDef, 'scale' | 'solitary'> | null | undefined>,
): Pick<FoeDef, 'scale' | 'solitary'> {
	const scale = overrides.find((o) => o?.scale)?.scale ?? def.scale;
	const solitary =
		overrides.find((o) => typeof o?.solitary === 'boolean')?.solitary ?? def.solitary;
	return { scale, solitary };
}
