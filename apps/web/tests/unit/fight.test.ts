/**
 * fight.test.ts — a fight is over when every foe in it is vanquished, and
 * initiative ends with it (fightCore.ts; fight.svelte.ts runs it on the
 * stores when a foe is vanquished).
 */
import { describe, it, expect } from 'vitest';
import { endFight, initiativeEndedHtml } from '../../src/lib/fightCore.js';

const char = (id: string, initiative?: number) => ({ id, data: { initiative } });

describe('endFight', () => {
	it('the last foe vanquished: every character’s initiative goes back to none', () => {
		const kael = char('kael', 1);
		const ash = char('ash', 2);
		const bryn = char('bryn', 0);
		const ended = endFight([{ vanquished: true }, { vanquished: true }], [kael, ash, bryn]);
		expect(ended).toEqual([
			{ character: kael, was: 1 },
			{ character: ash, was: 2 },
		]);
		expect([kael, ash, bryn].map((c) => c.data.initiative)).toEqual([0, 0, 0]);
	});

	it('a foe still in the fight: initiative stays', () => {
		const kael = char('kael', 1);
		expect(endFight([{ vanquished: true }, { vanquished: false }], [kael])).toEqual([]);
		expect(kael.data.initiative).toBe(1);
	});

	it('no one with initiative: nothing changes', () => {
		const kael = char('kael');
		expect(endFight([{ vanquished: true }], [kael])).toEqual([]);
		expect(kael.data.initiative).toBeUndefined();
	});
});

describe('initiativeEndedHtml', () => {
	it('reads as the sheet does', () => {
		expect(initiativeEndedHtml(1)).toBe(
			'<div>Initiative: Character → <strong>None</strong> (the fight is over)</div>',
		);
		expect(initiativeEndedHtml(2)).toContain('Initiative: Foe → ');
	});
});
