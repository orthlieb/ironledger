/**
 * changeScreen.test.ts — a control's change on screen, planned for the change
 * pipeline (#lib/changes/screen.ts; commands/run.svelte.ts's changeValue
 * makes it). Every condition, a test each: the owner found or not, the value
 * found or not, to a value or by an amount (a track's in marks, boxes or
 * ticks), a change of nothing, one the value can't take.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
	amountText,
	findOwner,
	planScreenChange,
	type Stores,
} from '../../src/lib/changes/screen.js';
import { findValue } from '../../src/lib/commands/values.js';
import { assetOf, cat, char, foe, hawk, npc, scene, vowOf } from './changesFixtures.js';

afterEach(() => vi.restoreAllMocks());

function world() {
	const kael = char('Kael', { health: 4, momentum: 2, bonds: 5 });
	const vow = vowOf(kael, 'v1');
	const ash = assetOf(kael, hawk, { health: '3' });
	const raider = foe('Raider');
	const amber = foe('Amber Raider');
	amber.enc.foeId = 'yrt/amber';
	const ambush = scene('Ambush');
	const s: Stores = {
		characters: [kael, char('Bryn')],
		foes: [raider, amber],
		expeditions: [ambush],
		npcs: [npc('Torvald')],
		cat,
	};
	return { kael, vow, ash, raider, amber, ambush, s };
}

describe('findOwner', () => {
	it('a character, a foe and an expedition by id; a vow and an asset by their character’s id and their own', () => {
		const { kael, raider, ambush, s } = world();
		expect(findOwner({ kind: 'character', id: 'Kael' }, s)).toBe(kael);
		expect(findOwner({ kind: 'foe', id: 'Raider' }, s)).toBe(raider);
		expect(findOwner({ kind: 'expedition', id: 'Ambush' }, s)).toBe(ambush);
		expect(findOwner({ kind: 'npc', id: 'Torvald' }, s)).toMatchObject({
			kind: 'npc',
			id: 'Torvald',
		});
		expect(findOwner({ kind: 'asset', charId: 'Kael', id: 'companion/hawk' }, s)).toMatchObject({
			kind: 'asset',
			id: 'companion/hawk',
			name: 'Hawk',
			character: kael,
		});
		expect(findOwner({ kind: 'vow', charId: 'Kael', id: 'v1' }, s)).toMatchObject({
			kind: 'vow',
			id: 'v1',
			name: 'Avenge Bjorn',
			character: kael,
		});
	});

	it('none that isn’t there: a character, a foe, an expedition, a vow or asset, or its character', () => {
		const { s } = world();
		expect(findOwner({ kind: 'character', id: 'Gone' }, s)).toBeUndefined();
		expect(findOwner({ kind: 'foe', id: 'Gone' }, s)).toBeUndefined();
		expect(findOwner({ kind: 'expedition', id: 'Gone' }, s)).toBeUndefined();
		expect(findOwner({ kind: 'npc', id: 'Gone' }, s)).toBeUndefined();
		expect(findOwner({ kind: 'vow', charId: 'Kael', id: 'v2' }, s)).toBeUndefined();
		expect(findOwner({ kind: 'vow', charId: 'Bryn', id: 'v1' }, s)).toBeUndefined();
		expect(findOwner({ kind: 'vow', charId: 'Gone', id: 'v1' }, s)).toBeUndefined();
		const hawkOf = (charId: string) => ({ kind: 'asset', charId, id: 'companion/hawk' }) as const;
		expect(findOwner(hawkOf('Bryn'), s)).toBeUndefined();
		expect(findOwner(hawkOf('Gone'), s)).toBeUndefined();
	});
});

describe('amountText: a ± as the command writes its amount', () => {
	const { s, kael, vow, ambush } = world();
	const progress = findValue(vow, 'progress', s.cat)!; // Dangerous: 8 ticks a mark
	const bonds = findValue(kael, 'bonds', s.cat)!; // no rank: ticks
	const countdown = findValue(ambush, 'countdown', s.cat)!;

	it('a track’s ticks as whole marks, else whole boxes, else ticks', () => {
		expect(amountText(progress, 16)).toBe('2');
		expect(amountText(progress, 4)).toBe('1b');
		expect(amountText(progress, 3)).toBe('3t');
		expect(amountText(bonds, 4)).toBe('1b');
		expect(amountText(bonds, 1)).toBe('1t');
	});

	it('a number as it is', () => {
		expect(amountText(countdown, 4)).toBe('4');
	});
});

describe('planScreenChange', () => {
	const me = { kind: 'character', id: 'Kael' } as const;

	it('to a value: planned as `=` would, with the command’s title and line', () => {
		const { kael, s } = world();
		expect(planScreenChange(me, 'health', { to: 2 }, s)).toMatchObject({
			owner: kael,
			from: 4,
			to: 2,
			title: 'Kael — Health',
			line: '<div>Health: 4 → <strong>2</strong></div>',
		});
	});

	it('by an amount, down or up, as `-=` and `+=` would', () => {
		const { s } = world();
		expect(planScreenChange(me, 'health', { by: -3 }, s)).toMatchObject({
			to: 1,
			line: '<div>Health: 4 → <strong>1</strong> (−3)</div>',
		});
		expect(planScreenChange(me, 'momentum', { by: 2 }, s)).toMatchObject({
			to: 4,
			line: '<div>Momentum: 2 → <strong>4</strong> (+2)</div>',
		});
	});

	it('held to its range: what was asked is kept, for the rules', () => {
		const { s } = world();
		expect(planScreenChange(me, 'health', { by: -6 }, s)).toMatchObject({
			to: 0,
			wanted: -2,
			line: '<div>Health: 4 → <strong>0</strong> (−6, min 0)</div>',
		});
	});

	it('a ± on a track, by ticks: logged in marks, boxes or ticks', () => {
		const { s } = world();
		const vow = { kind: 'vow', charId: 'Kael', id: 'v1' } as const;
		expect(planScreenChange(vow, 'progress', { by: 8 }, s)).toMatchObject({
			to: 8,
			line: '<div>Progress: 0 boxes → <strong>2 boxes</strong> (+1 mark)</div>',
		});
		expect(planScreenChange(vow, 'progress', { by: 4 }, s)?.line).toContain('(+1 box)');
		const me = { kind: 'character', id: 'Kael' } as const;
		expect(planScreenChange(me, 'bonds', { by: -1 }, s)).toMatchObject({
			from: 5,
			to: 4,
			line: '<div>Bonds: 1 box, 1 tick → <strong>1 box</strong> (−1 tick)</div>',
		});
	});

	it('a ± on an asset’s counter, an expedition’s countdown, a foe’s escalation', () => {
		const { s } = world();
		const ash = { kind: 'asset', charId: 'Kael', id: 'companion/hawk' } as const;
		expect(planScreenChange(ash, 'health', { by: -1 }, s)).toMatchObject({
			from: 3,
			to: 2,
			title: 'Kael — Hawk',
			line: '<div>Health: 3 → <strong>2</strong> (−1)</div>',
		});
		const ambush = { kind: 'expedition', id: 'Ambush' } as const;
		expect(planScreenChange(ambush, 'countdown', { by: 1 }, s)).toMatchObject({
			title: 'Ambush — Countdown',
			line: '<div>Countdown: 0 → <strong>1</strong> (+1)</div>',
		});
		const amber = { kind: 'foe', id: 'Amber Raider' } as const;
		expect(planScreenChange(amber, 'harm', { by: 1 }, s)).toMatchObject({
			from: 1,
			to: 2,
			title: 'Amber Raider — Harm',
		});
		expect(planScreenChange(amber, 'defense', { by: 1 }, s)).toMatchObject({
			from: 0,
			to: 1,
			title: 'Amber Raider — Defense',
		});
		// A foe that doesn't escalate has neither.
		const raider = { kind: 'foe', id: 'Raider' } as const;
		expect(planScreenChange(raider, 'harm', { by: 1 }, s)).toBeNull();
	});

	it('a status: a foe’s, an expedition’s, a vow’s, an NPC’s', () => {
		const { s } = world();
		const raider = { kind: 'foe', id: 'Raider' } as const;
		expect(planScreenChange(raider, 'vanquished', { to: 1 }, s)?.line).toBe(
			'<div>Vanquished: <strong>Yes</strong></div>',
		);
		const ambush = { kind: 'expedition', id: 'Ambush' } as const;
		expect(planScreenChange(ambush, 'complete', { to: 1 }, s)).toMatchObject({
			title: 'Ambush — Complete',
			line: '<div>Complete: <strong>Yes</strong></div>',
		});
		const vow = { kind: 'vow', charId: 'Kael', id: 'v1' } as const;
		expect(planScreenChange(vow, 'status', { to: 'fulfilled' }, s)?.line).toBe(
			'<div>Status: Active → <strong>Fulfilled</strong></div>',
		);
		const torvald = { kind: 'npc', id: 'Torvald' } as const;
		const p = planScreenChange(torvald, 'status', { to: 'deceased' }, s);
		expect(p).toMatchObject({
			from: 'alive',
			to: 'deceased',
			title: 'Torvald — Status',
			line: '<div>Status: Alive → <strong>Deceased</strong></div>',
		});
		p!.spec.set(p!.to);
		expect(s.npcs[0]!.npc.deceased).toBe(true);
		expect(p!.spec.get()).toBe('deceased');
	});

	it('a vow’s value and a foe’s, by their refs', () => {
		const { s } = world();
		const vow = { kind: 'vow', charId: 'Kael', id: 'v1' } as const;
		expect(planScreenChange(vow, 'status', { to: 'forsaken' }, s)).toMatchObject({
			from: 'active',
			to: 'forsaken',
			title: 'Kael — Avenge Bjorn',
		});
		const raider = { kind: 'foe', id: 'Raider' } as const;
		expect(planScreenChange(raider, 'vanquished', { to: 1 }, s)).toMatchObject({
			from: 0,
			to: 1,
			title: 'Raider — Vanquished',
		});
	});

	it('nothing to change: no owner, no such value, by 0, or already so', () => {
		const { s } = world();
		const gone = { kind: 'character', id: 'Gone' } as const;
		expect(planScreenChange(gone, 'health', { to: 2 }, s)).toBeNull();
		expect(planScreenChange(me, 'nonesuch', { to: 2 }, s)).toBeNull();
		expect(planScreenChange(me, 'health', { by: 0 }, s)).toBeNull();
		expect(planScreenChange(me, 'health', { to: 4 }, s)).toBeNull();
	});

	it('a field commands can’t change (`writable: false`), a control can', () => {
		const { kael, s } = world();
		expect(planScreenChange(me, 'touched', { to: 'prime' }, s)).toMatchObject({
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
		expect(planScreenChange(me, 'initiative', { to: 'sideways' }, s)).toBeNull();
		expect(planScreenChange(me, 'vowCount', { to: 3 }, s)).toBeNull();
		expect(warn.mock.calls.map((c) => c[0])).toEqual([
			expect.stringContaining('Kael: Initiative has no option "sideways"'),
			'[changes] Kael: Vows is read-only.',
		]);
	});
});
