/**
 * The ranges the value registry holds a character's resources to
 * (#lib/commands/values.ts): what a command, a log link and the sheet's
 * controls all change them within. Holding a change to them is in
 * commands.test.ts ("Health 4 → 5 (max 5)").
 */
import { describe, it, expect } from 'vitest';
import { findValue, type Catalogue, type CharacterOwner } from '../../src/lib/commands/values.js';
import { DEFAULT_CHARACTER, type CharacterData } from '../../src/lib/types.js';

const cat: Catalogue = {
	fields: [],
	globals: [],
	findAsset: () => undefined,
	foe: () => ({ name: 'Raider', rank: 'Dangerous', ticksPerMark: 8, harm: 2 }),
};

const char = (over: Partial<CharacterData> = {}): CharacterOwner => ({
	kind: 'character',
	id: 'c1',
	name: 'Kael',
	data: { ...structuredClone(DEFAULT_CHARACTER), ...over },
});

const range = (key: string, over?: Partial<CharacterData>) => {
	const spec = findValue(char(over), key, cat);
	return spec && { min: spec.min, max: spec.max };
};

describe('a character’s ranges', () => {
	it.each([
		['health', 0, 5],
		['spirit', 0, 5],
		['supply', 0, 5],
		['xp', 0, 30],
		['momentum', -6, 10],
	])('%s runs %i to %i', (key, min, max) => {
		expect(range(key)).toEqual({ min, max });
	});

	it("momentum's top falls with each debility", () => {
		expect(range('momentum', { wounded: true, shaken: true })).toEqual({ min: -6, max: 8 });
	});

	it('a track runs to 10 boxes', () => {
		const bonds = findValue(char(), 'bonds', cat)!;
		expect(bonds.kind).toBe('track');
		expect(bonds.max ?? 40).toBe(40);
	});
});
