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

import type { FoeDef, FoeEncounter } from '#lib/types.js';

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

/** A foe's escalating mechanic (YRT): the badge that names it, and its rule,
 *  the badge's tooltip. */
export interface FoeEscalation {
	kind: 'harm' | 'defense';
	label: string;
	rule: string;
}

/** The escalating mechanics' rules, as the YRT bestiary gives them
 *  (extensions/yrt/reference-notes/bestiary-intro.md). */
export const ESCALATION_RULES: Record<FoeEscalation['kind'], string> = {
	harm:
		'Escalating harm: its harm starts at 1 and rises by 1 on every miss, by itself, ' +
		'up to its rank plus one (at most 5). ' +
		'On a strong hit as you Endure Harm, you may shake one loose: −1 harm (the log offers it).',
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

/** The escalating mechanics a foe has (YRT's `escalates`, `escalatesDefense`),
 *  harm first. */
export function foeEscalations(def: FoeDef | undefined | null): FoeEscalation[] {
	const out: FoeEscalation[] = [];
	if (foeExtraFlag(def, 'yrt', 'escalates'))
		out.push({ kind: 'harm', label: 'Escalating harm', rule: harmRuleFor(def) });
	if (foeExtraFlag(def, 'yrt', 'escalatesDefense'))
		out.push({ kind: 'defense', label: 'Escalating defense', rule: ESCALATION_RULES.defense });
	return out;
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
 *  web icon); none otherwise. */
export function harmRule(def: FoeDef | undefined | null): string {
	return [
		foeExtraFlag(def, 'yrt', 'escalates') ? harmRuleFor(def) : '',
		foeExtraFlag(def, 'yrt', 'ensnares') ? ENSNARE_RULE : '',
	]
		.filter(Boolean)
		.join(' ');
}

/** The tooltip on a foe's Progress badge and pills: the escalating-defense
 *  rule, for a foe whose defense escalates (its shield is the cue); none
 *  otherwise. */
export function progressRule(def: FoeDef | undefined | null): string {
	return foeExtraFlag(def, 'yrt', 'escalatesDefense') ? ESCALATION_RULES.defense : '';
}

/** A foe's harm as a pill shows it before the fight: its rank's, or an
 *  escalating foe's, from 1, marked ↑ ("1 ↑"). An ensnaring foe's web
 *  follows the pill's text (EnsnareMark.svelte). */
export function harmPill(def: FoeDef | undefined | null, rankHarm: number): string {
	const harm = foeHarm({}, def, rankHarm);
	return foeExtraFlag(def, 'yrt', 'escalates') ? `${harm} ↑` : String(harm);
}
