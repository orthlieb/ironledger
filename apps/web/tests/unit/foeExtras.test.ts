/**
 * foeExtras.test.ts — a foe definition's extras bag (#lib/foeExtras.ts), and
 * the harm a foe deals: its rank's, or a YRT foe's escalating harm as it
 * stands.
 */
import { describe, it, expect } from 'vitest';
import { foeExtra, foeExtraFlag, foeHarm } from '../../src/lib/foeExtras.js';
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
