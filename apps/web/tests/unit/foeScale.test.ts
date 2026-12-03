/**
 * foeScale.test.ts — the quantity options a foe offers (#lib/foeScale.ts):
 * Solo / Pack / Horde, the foe's own tiers on the same rank steps, or Solitary.
 */
import { describe, expect, it } from 'vitest';
import {
	FOE_QUANTITIES,
	SOLITARY,
	foeQuantities,
	quantityHeading,
	quantityLabel,
	quantityOption,
	withScaleOverrides,
} from '../../src/lib/foeScale.js';

const three = { scale: { heading: 'Size', tiers: ['Cat-sized', 'Dog-sized', 'Pony-sized'] } };
const two = { scale: { heading: 'Size', tiers: ['Dog-sized', 'Cart-sized'] } };

describe('foeQuantities', () => {
	it('offers Solo / Pack / Horde to a foe with no scale', () => {
		expect(foeQuantities({})).toBe(FOE_QUANTITIES);
		expect(foeQuantities(null)).toBe(FOE_QUANTITIES);
	});

	it('relabels the three steps and keeps their rank adjustments', () => {
		const opts = foeQuantities(three);
		expect(opts.map((o) => o.label)).toEqual(['Cat-sized', 'Dog-sized', 'Pony-sized']);
		expect(opts.map((o) => o.value)).toEqual(['solo', 'pack', 'horde']);
		expect(opts.map((o) => o.rankAdj)).toEqual([0, 1, 2]);
	});

	it('offers only the first two steps for a two-tier scale', () => {
		const opts = foeQuantities(two);
		expect(opts.map((o) => o.value)).toEqual(['solo', 'pack']);
		expect(opts.map((o) => o.rankAdj)).toEqual([0, 1]);
	});

	it('ignores a malformed scale', () => {
		expect(foeQuantities({ scale: { heading: 'Size', tiers: ['One'] } })).toBe(FOE_QUANTITIES);
		expect(foeQuantities({ scale: { heading: 'Size', tiers: ['a', 'b', 'c', 'd'] } })).toBe(
			FOE_QUANTITIES,
		);
		expect(foeQuantities({ scale: { heading: 'Size', tiers: ['a', ' '] } })).toBe(FOE_QUANTITIES);
	});
});

describe('quantityHeading', () => {
	it('uses the scale heading, else Quantity', () => {
		expect(quantityHeading(three)).toBe('Size');
		expect(quantityHeading({})).toBe('Quantity');
		expect(quantityHeading({ scale: { heading: '', tiers: ['a', 'b'] } })).toBe('Quantity');
	});
});

describe('quantityLabel / quantityOption', () => {
	it('labels a stored quantity by the foe', () => {
		expect(quantityLabel(three, 'horde')).toBe('Pony-sized');
		expect(quantityLabel({}, 'pack')).toBe('Pack (2–4)');
	});

	it('falls back to the generic option for a step past a two-tier scale', () => {
		expect(quantityOption(two, 'horde')).toEqual(FOE_QUANTITIES[2]);
		expect(quantityLabel(two, 'horde')).toBe('Horde (5+)');
	});
});

describe('solitary foes', () => {
	const solitary = { solitary: true };

	it('offers the one step, labelled Solitary, at base rank', () => {
		expect(foeQuantities(solitary)).toBe(SOLITARY);
		expect(SOLITARY).toEqual([
			{ value: 'solo', label: 'Solitary', rankAdj: 0, desc: 'One of its kind' },
		]);
		expect(quantityHeading(solitary)).toBe('Quantity');
		expect(quantityLabel(solitary, 'solo')).toBe('Solitary');
	});

	it('labels an older pack or horde encounter generically', () => {
		expect(quantityLabel(solitary, 'horde')).toBe('Horde (5+)');
	});

	it('gives way to a scale', () => {
		expect(foeQuantities({ ...three, solitary: true }).map((o) => o.label)).toEqual([
			'Cat-sized',
			'Dog-sized',
			'Pony-sized',
		]);
	});
});

describe('withScaleOverrides', () => {
	const sangodorn = { scale: { heading: 'Size', tiers: ['Plant', 'Patch', 'Stand'] } };

	it("gives a base foe an expansion's scale without changing the foe", () => {
		const base = {};
		const def = withScaleOverrides(base, [undefined, sangodorn]);
		expect(quantityHeading(def)).toBe('Size');
		expect(foeQuantities(def).map((o) => o.label)).toEqual(['Plant', 'Patch', 'Stand']);
		expect(base).toEqual({});
	});

	it("keeps the foe's own fields when no override sets them", () => {
		expect(withScaleOverrides({ ...three, solitary: true }, [{}, null])).toEqual({
			...three,
			solitary: true,
		});
		expect(withScaleOverrides({}, [])).toEqual({ scale: undefined, solitary: undefined });
	});

	it('lets the first override that sets a field win', () => {
		const def = withScaleOverrides(three, [two, sangodorn, { solitary: false }]);
		expect(def.scale).toBe(two.scale);
		expect(def.solitary).toBe(false);
	});
});
