// =============================================================================
// Iron Ledger — Foe extras-bag reader.
//
// FoeDef.extras is a per-extension namespace bag: each extension owns a
// key under its manifest id (`extras.yrt.*`, `extras.delve.*`, …) and
// stores whatever custom flags/data it needs on the catalogue record.
// This keeps core types extension-agnostic — no more `escalates?: boolean`
// with a "YRT extension" JSDoc on the shared type.
//
// Consumers read through `foeExtra(def, 'yrt', 'escalates')` etc. so the
// per-extension shape stays isolated at the call site (and any future
// per-extension typing can be layered on later without touching every
// reader).
// =============================================================================

import type { FoeDef, FoeEncounter, FoeVariantOption } from '#lib/types.js';

/** Read one extras-bag value: `def.extras?.<ext>?.<key>`. Returns undefined
 *  when the def, the extension's bag, or the key is missing. */
export function foeExtra<T = unknown>(
	def: FoeDef | undefined | null,
	ext: string,
	key: string,
): T | undefined {
	const bag = def?.extras?.[ext] as Record<string, unknown> | undefined;
	return bag?.[key] as T | undefined;
}

/** Convenience — coerces to boolean for flag-shaped extras. `false` when
 *  the def is missing or the flag is absent/falsy. */
export function foeExtraFlag(def: FoeDef | undefined | null, ext: string, key: string): boolean {
	return !!foeExtra(def, ext, key);
}

/** The variant an encounter of this foe is: the option it chose, else the
 *  first (none chosen, or one the foe no longer has). Undefined for a foe
 *  with no variants. */
export function foeVariant(
	def: FoeDef | undefined | null,
	id: string | undefined,
): FoeVariantOption | undefined {
	const options = def?.variants?.options;
	if (!Array.isArray(options) || !options.length) return undefined;
	return options.find((o) => o.id === id) ?? options[0];
}

/**
 * A foe as one encounter of it fights: its definition with the chosen
 * variant's extras laid over its own, extension by extension, the variant's
 * keys winning (the Tainted's Crimson adds `escalates` and `harmSticks` to
 * its `natureNote`). The definition is not modified; a foe with no variants,
 * or a variant with no extras, comes back as it is. Every read of a foe's
 * mechanics in a fight goes through this; the catalogue (pickers before a
 * choice, the bestiary) reads the plain definition.
 */
export function encounterFoeDef<D extends FoeDef | undefined | null>(
	def: D,
	enc: Pick<FoeEncounter, 'variant'> | undefined | null,
): D {
	const v = foeVariant(def, enc?.variant);
	if (!def || !v?.extras) return def;
	const extras: Record<string, unknown> = { ...def.extras };
	for (const [ext, bag] of Object.entries(v.extras))
		extras[ext] = { ...(extras[ext] as Record<string, unknown> | undefined), ...bag };
	return { ...def, extras };
}

/** The escalating mechanics' rules, as the YRT bestiary gives them
 *  (extensions/yrt/reference-notes/bestiary-intro.md): the tooltips on the
 *  Harm and Progress pills, whose ↑ and shield are the cue. */
export const ESCALATION_RULES: Record<'harm' | 'defense', string> = {
	harm:
		'Escalating harm: its harm starts at 1 and rises by 1 on every miss, by itself, ' +
		'up to its rank plus one (at most 5). ' +
		'On a strong hit as you Endure Harm, you may shake one loose: −1 harm.',
	defense:
		'Escalating defense: its armor builds on every miss. Its defense starts at 0 and rises ' +
		'by 1 on each miss, by itself, up to a mark of progress less one tick. ' +
		'Each point takes a tick off every mark of progress.',
};

/** YRT's Ensnaring, as the Harm badge's tooltip gives it. Its mark is the web
 *  icon after the harm (EnsnareMark.svelte). */
export const ENSNARE_RULE =
	'Ensnaring: every time you Pay the Price against it, you also suffer −1 momentum ' +
	'(the log does it). Getting caught costs you your footing.';

/** YRT's Haunting, as the harm badge's tooltip gives it. The badge reads
 *  "Stress" in place of "Harm" for a foe that haunts (`harmLabel`). */
export const HAUNT_RULE =
	'Haunting: it attacks your spirit. When you Pay the Price against it, ' +
	'Endure Stress in place of Endure Harm, for its harm.';

/** YRT's Regeneration, as the progress badge's tooltip gives it. Its mark
 *  is the heart after the progress (RegenerateMark.svelte); the rules
 *  `regeneration` and `regeneration-deep` clear the ticks. */
export const REGENERATE_RULE =
	'Regeneration: its wounds close over. On every miss it clears progress by itself: ' +
	'1 tick at Troublesome or Dangerous, 2 at Formidable, Extreme or Epic.';

/** YRT's Confusion, as the harm badge's tooltip gives it. Its mark is the
 *  spiral after the harm (ConfuseMark.svelte); the rules `confusion` and
 *  `confusion-deep` put the penalty on the character's next roll
 *  (`nextRoll`). */
export const CONFUSE_RULE =
	'Confusion: it scrambles you. Every time you miss against it, your next roll takes −1, ' +
	'or −2 at Extreme or Epic.';

/** The progress a regenerating foe clears on a miss, in ticks, at a rank:
 *  1 at Troublesome or Dangerous, 2 at Formidable, Extreme or Epic. YRT's
 *  rules give the same (`foe.rank < 3`, `foe.rank >= 3`). */
export function regenerationTicks(rank: number): number {
	return Math.floor(rank / 3) + 1;
}

/** What a confusing foe's miss puts on the character's next roll, at a
 *  rank: 1 at Troublesome, Dangerous or Formidable, 2 at Extreme or Epic
 *  (taken off the roll). YRT's rules give the same (`foe.rank < 4`,
 *  `foe.rank >= 4`). */
export function confusionPenalty(rank: number): number {
	return Math.floor(rank / 4) + 1;
}

/** The escalating-harm rule for a foe whose harm sticks (YRT's `harmSticks`,
 *  the Fandi Skarab's caustic): no strong hit shakes it loose. */
export const HARM_STICKS_RULE =
	'Escalating harm: its harm starts at 1 and rises by 1 on every miss, by itself, ' +
	'up to its rank plus one (at most 5). ' +
	'It sticks: a strong hit as you Endure Harm does not shake it loose. Its entry says what does.';

/** The escalating-harm rule as it applies to this foe: the sticking kind for
 *  one whose harm sticks, the usual one otherwise. */
function harmRuleFor(def: FoeDef | undefined | null): string {
	return foeExtraFlag(def, 'yrt', 'harmSticks') ? HARM_STICKS_RULE : ESCALATION_RULES.harm;
}

/** The harm a foe deals (Endure Harm's): its rank's (`rankHarm`), but a YRT
 *  foe whose harm escalates deals its current harm, from 1, as its card's
 *  Harm badge shows. */
export function foeHarm(
	enc: Pick<FoeEncounter, 'currentHarm'>,
	def: FoeDef | undefined | null,
	rankHarm: number,
): number {
	return foeExtraFlag(def, 'yrt', 'escalates') ? (enc.currentHarm ?? 1) : rankHarm;
}

/** The tooltip on a foe's Harm badge: the escalating-harm rule, for a foe
 *  whose harm escalates (its "↑" is the cue), in its sticking form for one
 *  whose harm sticks, then the Ensnaring rule for one that ensnares (its
 *  web icon), then the Haunting rule for one that haunts, then the Confusion
 *  rule for one that confuses (its spiral); none otherwise. */
export function harmRule(def: FoeDef | undefined | null): string {
	return [
		foeExtraFlag(def, 'yrt', 'escalates') ? harmRuleFor(def) : '',
		foeExtraFlag(def, 'yrt', 'ensnares') ? ENSNARE_RULE : '',
		foeExtraFlag(def, 'yrt', 'haunts') ? HAUNT_RULE : '',
		foeExtraFlag(def, 'yrt', 'confuses') ? CONFUSE_RULE : '',
	]
		.filter(Boolean)
		.join(' ');
}

/** The tooltip on a foe's Progress badge and pills: the escalating-defense
 *  rule, for a foe whose defense escalates (its shield is the cue), then the
 *  Regeneration rule, for one that regenerates (its heart); none otherwise. */
export function progressRule(def: FoeDef | undefined | null): string {
	return [
		foeExtraFlag(def, 'yrt', 'escalatesDefense') ? ESCALATION_RULES.defense : '',
		foeExtraFlag(def, 'yrt', 'regenerates') ? REGENERATE_RULE : '',
	]
		.filter(Boolean)
		.join(' ');
}

/** What a foe's harm badge is called: "Stress" for a YRT foe that haunts
 *  (its harm goes to spirit), "Harm" otherwise. */
export function harmLabel(def: FoeDef | undefined | null): 'Harm' | 'Stress' {
	return foeExtraFlag(def, 'yrt', 'haunts') ? 'Stress' : 'Harm';
}

/** A foe's harm as a pill shows it before the fight: its rank's, or an
 *  escalating foe's, from 1, marked ↑ ("1 ↑"). An ensnaring foe's web
 *  follows the pill's text (EnsnareMark.svelte). */
export function harmPill(def: FoeDef | undefined | null, rankHarm: number): string {
	const harm = foeHarm({}, def, rankHarm);
	return foeExtraFlag(def, 'yrt', 'escalates') ? `${harm} ↑` : String(harm);
}
