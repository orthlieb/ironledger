/**
 * changeScreen.test.ts — a control's change on screen, planned for the change
 * pipeline (#lib/changes/screen.ts; commands/run.svelte.ts's changeValue
 * makes it). Every condition, a test each: the owner found or not, the value
 * found or not, to a value or by an amount, a change of nothing, one the
 * value can't take.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { findOwner, planScreenChange, type Stores } from '../../src/lib/changes/screen.js';
import { cat, char, foe, vowOf } from './changesFixtures.js';

afterEach(() => vi.restoreAllMocks());

function world() {
	const kael = char('Kael', { health: 4, momentum: 2 });
	const vow = vowOf(kael, 'v1');
	const raider = foe('Raider');
	const s: Stores = { characters: [kael, char('Bryn')], foes: [raider], cat };
	return { kael, vow, raider, s };
}

describe('findOwner', () => {
	it('a character and a foe by id, a vow by its character’s id and its own', () => {
		const { kael, raider, s } = world();
		expect(findOwner({ kind: 'character', id: 'Kael' }, s)).toBe(kael);
		expect(findOwner({ kind: 'foe', id: 'Raider' }, s)).toBe(raider);
		expect(findOwner({ kind: 'vow', charId: 'Kael', id: 'v1' }, s)).toMatchObject({
			kind: 'vow',
			id: 'v1',
			name: 'Avenge Bjorn',
			character: kael,
		});
	});

	it('none that isn’t there: a character, a foe, a vow, or a vow’s character', () => {
		const { s } = world();
		expect(findOwner({ kind: 'character', id: 'Gone' }, s)).toBeUndefined();
		expect(findOwner({ kind: 'foe', id: 'Gone' }, s)).toBeUndefined();
		expect(findOwner({ kind: 'vow', charId: 'Kael', id: 'v2' }, s)).toBeUndefined();
		expect(findOwner({ kind: 'vow', charId: 'Bryn', id: 'v1' }, s)).toBeUndefined();
		expect(findOwner({ kind: 'vow', charId: 'Gone', id: 'v1' }, s)).toBeUndefined();
	});
});

describe('planScreenChange', () => {
	const me = { kind: 'character', id: 'Kael' } as const;

	it('to a value: planned as `=` would, with the command’s title and line', () => {
		const { kael, s } = world();
		expect(planScreenChange(me, 'health', { to: 2 }, {}, s)).toMatchObject({
			owner: kael,
			from: 4,
			to: 2,
			title: 'Kael — Health',
			line: '<div>Health: 4 → <strong>2</strong></div>',
			quiet: false,
		});
	});

	it('by an amount, down or up, as `-=` and `+=` would', () => {
		const { s } = world();
		expect(planScreenChange(me, 'health', { by: -3 }, {}, s)).toMatchObject({
			to: 1,
			line: '<div>Health: 4 → <strong>1</strong> (−3)</div>',
		});
		expect(planScreenChange(me, 'momentum', { by: 2 }, {}, s)).toMatchObject({
			to: 4,
			line: '<div>Momentum: 2 → <strong>4</strong> (+2)</div>',
		});
	});

	it('held to its range: what was asked is kept, for the rules', () => {
		const { s } = world();
		expect(planScreenChange(me, 'health', { by: -6 }, {}, s)).toMatchObject({
			to: 0,
			wanted: -2,
			line: '<div>Health: 4 → <strong>0</strong> (−6, min 0)</div>',
		});
	});

	it('quiet carries through', () => {
		const { s } = world();
		expect(planScreenChange(me, 'health', { to: 3 }, { quiet: true }, s)?.quiet).toBe(true);
	});

	it('a vow’s value and a foe’s, by their refs', () => {
		const { s } = world();
		const vow = { kind: 'vow', charId: 'Kael', id: 'v1' } as const;
		expect(planScreenChange(vow, 'status', { to: 'forsaken' }, {}, s)).toMatchObject({
			from: 'active',
			to: 'forsaken',
			title: 'Kael — Avenge Bjorn',
		});
		const raider = { kind: 'foe', id: 'Raider' } as const;
		expect(planScreenChange(raider, 'vanquished', { to: 1 }, {}, s)).toMatchObject({
			from: 0,
			to: 1,
			title: 'Raider — Vanquished',
		});
	});

	it('nothing to change: no owner, no such value, by 0, or already so', () => {
		const { s } = world();
		const gone = { kind: 'character', id: 'Gone' } as const;
		expect(planScreenChange(gone, 'health', { to: 2 }, {}, s)).toBeNull();
		expect(planScreenChange(me, 'nonesuch', { to: 2 }, {}, s)).toBeNull();
		expect(planScreenChange(me, 'health', { by: 0 }, {}, s)).toBeNull();
		expect(planScreenChange(me, 'health', { to: 4 }, {}, s)).toBeNull();
	});

	it('a field commands can’t change (`writable: false`), a control can', () => {
		const { kael, s } = world();
		expect(planScreenChange(me, 'touched', { to: 'prime' }, {}, s)).toMatchObject({
			from: 'pure',
			to: 'prime',
			line: '<div>Touched: Pure → <strong>Prime</strong></div>',
		});
		// Planned, not made: the character is as it was.
		expect(kael.data.fields?.touched).toBeUndefined();
	});

	it('a value it can’t take (no such option, a count): nothing, with a warning', () => {
		const { s } = world();
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(planScreenChange(me, 'initiative', { to: 'sideways' }, {}, s)).toBeNull();
		expect(planScreenChange(me, 'vowCount', { to: 3 }, {}, s)).toBeNull();
		expect(warn.mock.calls.map((c) => c[0])).toEqual([
			expect.stringContaining('Kael: Initiative has no option "sideways"'),
			'[changes] Kael: Vows is read-only.',
		]);
	});
});
