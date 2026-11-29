/**
 * The ranges the value registry holds a character's resources to
 * (#lib/commands/values.ts): what a command, a log link and the sheet's
 * controls all change them within. Holding a change to them is in
 * commands.test.ts ("Health 4 → 5 (max 5)").
 */
import { describe, it, expect } from 'vitest';
import {
	counterTop,
	findValue,
	type Catalogue,
	type CharacterOwner,
} from '../../src/lib/commands/values.js';
import {
	DEFAULT_CHARACTER,
	type AssetDefinition,
	type CharacterData,
	type CustomFieldDef,
} from '../../src/lib/types.js';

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

describe('an asset counter’s top (counterTop)', () => {
	const health: CustomFieldDef = { id: 'health', type: 'counter', label: 'Health', maxValue: 3 };
	/** Awakening: 3 health, 6 with its second ability; a third that raises
	 *  nothing. */
	const awakening = {
		id: 'ritual/awakening',
		abilities: [{}, { counterMax: { health: 6 } }, {}],
	} as unknown as AssetDefinition;
	const top = (abilities: boolean[], def: AssetDefinition | undefined = awakening, cf = health) =>
		counterTop(cf, { assetId: 'ritual/awakening', abilities }, def);

	it('its maxValue; raised while the ability that says so is marked', () => {
		expect(top([true, false, false])).toBe(3);
		expect(top([true, true, false])).toBe(6);
		expect(top([true, true, true])).toBe(6);
	});

	it('not by an ability after it, unmarked or marked out of order', () => {
		expect(top([true, false, true])).toBe(3);
	});

	it('the highest of two that raise it; no maxValue, no top; no definition, its own', () => {
		const two = {
			abilities: [{ counterMax: { health: 4 } }, { counterMax: { health: 5 } }],
		} as unknown as AssetDefinition;
		expect(top([true, true], two)).toBe(5);
		expect(top([true], awakening, { ...health, maxValue: undefined })).toBe(Infinity);
		expect(top([true], undefined)).toBe(3);
	});
});
