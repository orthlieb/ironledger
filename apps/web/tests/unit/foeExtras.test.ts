/**
 * foeExtras.test.ts — a foe definition's extras bag (#lib/foeExtras.ts), and
 * the harm a foe deals: its rank's, or a YRT foe's escalating harm as it
 * stands; a foe's variants, and the foe as an encounter of one fights.
 */
import { describe, it, expect } from 'vitest';
import {
	CONFUSE_RULE,
	ENSNARE_RULE,
	HAUNT_RULE,
	REGENERATE_RULE,
	confusionPenalty,
	encounterFoeDef,
	foeVariant,
	regenerationTicks,
	ESCALATION_RULES,
	HARM_STICKS_RULE,
	foeExtra,
	foeExtraFlag,
	foeHarm,
	harmLabel,
	harmPill,
	harmRule,
	progressRule,
} from '../../src/lib/foeExtras.js';
import type { FoeDef } from '../../src/lib/types.js';

const def = (extras?: Record<string, unknown>) => ({ id: 'f', extras }) as unknown as FoeDef;

describe('the extras bag', () => {
	it('reads a pack’s value, and nothing when the def, the bag or the key is missing', () => {
		const amber = def({ yrt: { escalates: true, note: 'Amber' } });
		expect(foeExtra(amber, 'yrt', 'note')).toBe('Amber');
		expect(foeExtra(amber, 'yrt', 'missing')).toBeUndefined();
		expect(foeExtra(amber, 'delve', 'note')).toBeUndefined();
		expect(foeExtra(undefined, 'yrt', 'note')).toBeUndefined();
		expect(foeExtraFlag(amber, 'yrt', 'escalates')).toBe(true);
		expect(foeExtraFlag(def(), 'yrt', 'escalates')).toBe(false);
	});
});

describe('the harm a foe deals', () => {
	it('is its rank’s', () => {
		expect(foeHarm({}, def(), 3)).toBe(3);
		expect(foeHarm({ currentHarm: 4 }, undefined, 2)).toBe(2);
	});

	it('is an escalating foe’s harm as it stands, from 1, whatever its rank', () => {
		const amber = def({ yrt: { escalates: true } });
		expect(foeHarm({}, amber, 3)).toBe(1);
		expect(foeHarm({ currentHarm: 4 }, amber, 3)).toBe(4);
	});
});

describe('a foe’s escalating mechanics, as its pills show them', () => {
	it('puts the escalating-harm rule on the Harm badge of a foe that escalates', () => {
		expect(harmRule(def({ yrt: { escalates: true } }))).toBe(ESCALATION_RULES.harm);
		expect(harmRule(def({ yrt: { escalatesDefense: true } }))).toBe('');
		expect(harmRule(undefined)).toBe('');
	});

	it('puts the escalating-defense rule on the Progress pill of a foe whose defense escalates', () => {
		expect(progressRule(def({ yrt: { escalatesDefense: true } }))).toBe(ESCALATION_RULES.defense);
		expect(progressRule(def({ yrt: { escalates: true } }))).toBe('');
		expect(progressRule(undefined)).toBe('');
	});

	it('puts the Ensnaring rule on an ensnaring foe’s harm, after any escalation', () => {
		const net = def({ yrt: { ensnares: true } });
		expect(harmRule(net)).toBe(ENSNARE_RULE);
		expect(harmPill(net, 2)).toBe('2');
		const both = def({ yrt: { escalates: true, ensnares: true } });
		expect(harmPill(both, 3)).toBe('1 ↑');
		expect(harmRule(both)).toBe(`${ESCALATION_RULES.harm} ${ENSNARE_RULE}`);
		expect(ENSNARE_RULE).not.toMatch(/🕸/);
	});

	it('labels a haunting foe’s harm Stress and gives it the Haunting rule', () => {
		const voice = def({ yrt: { haunts: true } });
		expect(harmLabel(voice)).toBe('Stress');
		expect(harmLabel(def({ yrt: { ensnares: true } }))).toBe('Harm');
		expect(harmLabel(undefined)).toBe('Harm');
		expect(harmRule(voice)).toBe(HAUNT_RULE);
		expect(harmPill(voice, 2)).toBe('2');
	});

	it('gives a foe whose harm sticks the rule with no shaking it loose', () => {
		const acid = def({ yrt: { escalates: true, harmSticks: true } });
		expect(harmRule(acid)).toBe(HARM_STICKS_RULE);
		expect(HARM_STICKS_RULE).not.toMatch(/−1 harm/);
		expect(harmRule(def({ yrt: { harmSticks: true } }))).toBe('');
	});

	it('shows an escalating foe’s harm from 1, marked ↑, before the fight', () => {
		expect(harmPill(def({ yrt: { escalates: true } }), 3)).toBe('1 ↑');
		expect(harmPill(def(), 3)).toBe('3');
	});
});

describe('a foe’s variants: the foe as an encounter fights', () => {
	/** The Tainted, cut down: a nature note of its own, three taints. */
	const tainted = {
		id: 'yrt/tainted',
		extras: { yrt: { natureNote: 'Taint-saturated', escalates: false } },
		variants: {
			heading: 'Predominant taint',
			options: [
				{ id: 'amber', label: 'Amber', extras: { yrt: { confuses: true } } },
				{
					id: 'crimson',
					label: 'Crimson',
					extras: { yrt: { escalates: true, harmSticks: true }, other: { glow: 1 } },
				},
				{ id: 'luminous', label: 'Luminous' },
			],
		},
	} as unknown as FoeDef;

	it('is the one chosen, else the first (none chosen, or one it no longer has)', () => {
		expect(foeVariant(tainted, 'crimson')?.label).toBe('Crimson');
		expect(foeVariant(tainted, undefined)?.id).toBe('amber');
		expect(foeVariant(tainted, 'violet')?.id).toBe('amber');
		expect(foeVariant(def(), 'amber')).toBeUndefined();
		expect(foeVariant(undefined, 'amber')).toBeUndefined();
	});

	it('lays the variant’s extras over the foe’s, pack by pack, the variant’s keys winning', () => {
		const crimson = encounterFoeDef(tainted, { variant: 'crimson' })!;
		expect(crimson.extras).toEqual({
			yrt: { natureNote: 'Taint-saturated', escalates: true, harmSticks: true },
			other: { glow: 1 },
		});
		expect(harmRule(crimson)).toBe(HARM_STICKS_RULE);
		// The first when none is chosen: Amber confuses.
		const amber = encounterFoeDef(tainted, {})!;
		expect(foeExtraFlag(amber, 'yrt', 'confuses')).toBe(true);
		expect(foeExtraFlag(amber, 'yrt', 'escalates')).toBe(false);
		// The foe itself is untouched.
		expect(tainted.extras).toEqual({ yrt: { natureNote: 'Taint-saturated', escalates: false } });
	});

	it('comes back as it is with no extras to lay over, or no variants, or no foe', () => {
		expect(encounterFoeDef(tainted, { variant: 'luminous' })).toBe(tainted);
		const plain = def({ yrt: { escalates: true } });
		expect(encounterFoeDef(plain, { variant: 'amber' })).toBe(plain);
		expect(encounterFoeDef(undefined, { variant: 'amber' })).toBeUndefined();
	});
});

describe('YRT’s Regeneration and Confusion', () => {
	it('Regeneration clears 1 tick at Troublesome or Dangerous, 2 from Formidable', () => {
		expect([1, 2, 3, 4, 5].map(regenerationTicks)).toEqual([1, 1, 2, 2, 2]);
	});

	it('Confusion puts 1 on the next roll to Formidable, 2 at Extreme or Epic', () => {
		expect([1, 2, 3, 4, 5].map(confusionPenalty)).toEqual([1, 1, 1, 2, 2]);
	});

	it('the heart’s rule on the Progress badge, the spiral’s on the Harm badge', () => {
		const azure = def({ yrt: { regenerates: true } });
		expect(progressRule(azure)).toBe(REGENERATE_RULE);
		expect(progressRule(def({ yrt: { regenerates: true, escalatesDefense: true } }))).toBe(
			`${ESCALATION_RULES.defense} ${REGENERATE_RULE}`,
		);
		expect(harmRule(azure)).toBe('');
		const amber = def({ yrt: { confuses: true } });
		expect(harmRule(amber)).toBe(CONFUSE_RULE);
		expect(harmLabel(amber)).toBe('Harm');
		expect(progressRule(amber)).toBe('');
		expect(REGENERATE_RULE).toBe(
			'Regeneration: its wounds close over. On every miss it clears progress by itself: ' +
				'1 tick at Troublesome or Dangerous, 2 at Formidable, Extreme or Epic.',
		);
		expect(CONFUSE_RULE).toBe(
			'Confusion: it scrambles you. Every time you miss against it, your next roll takes −1, ' +
				'or −2 at Extreme or Epic.',
		);
	});
});
