/**
 * foeExtras.test.ts — a foe definition's extras bag (#lib/foeExtras.ts), and
 * the harm a foe deals: its rank's, or a YRT foe's escalating harm as it
 * stands.
 */
import { describe, it, expect } from 'vitest';
import {
	ENSNARE_RULE,
	ESCALATION_RULES,
	HARM_STICKS_RULE,
	foeEscalations,
	foeExtra,
	foeExtraFlag,
	foeHarm,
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

describe('a foe’s escalating mechanics, as its badges name them', () => {
	it('names each one it has, harm first, its rule the tooltip', () => {
		const both = def({ yrt: { escalates: true, escalatesDefense: true } });
		expect(foeEscalations(both)).toEqual([
			{ kind: 'harm', label: 'Escalating harm', rule: ESCALATION_RULES.harm },
			{ kind: 'defense', label: 'Escalating defense', rule: ESCALATION_RULES.defense },
		]);
		expect(foeEscalations(def({ yrt: { escalatesDefense: true } })).map((e) => e.kind)).toEqual([
			'defense',
		]);
	});

	it('names none for a foe that doesn’t escalate, or no foe', () => {
		expect(foeEscalations(def())).toEqual([]);
		expect(foeEscalations(undefined)).toEqual([]);
	});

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

	it('gives a foe whose harm sticks the rule with no shaking it loose', () => {
		const acid = def({ yrt: { escalates: true, harmSticks: true } });
		expect(harmRule(acid)).toBe(HARM_STICKS_RULE);
		expect(foeEscalations(acid)[0].rule).toBe(HARM_STICKS_RULE);
		expect(HARM_STICKS_RULE).not.toMatch(/−1 harm/);
		expect(harmRule(def({ yrt: { harmSticks: true } }))).toBe('');
	});

	it('shows an escalating foe’s harm from 1, marked ↑, before the fight', () => {
		expect(harmPill(def({ yrt: { escalates: true } }), 3)).toBe('1 ↑');
		expect(harmPill(def(), 3)).toBe('3');
	});
});
