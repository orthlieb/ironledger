/**
 * changeRules.test.ts — the built-in rules of the change pipeline
 * (#lib/changes/rules.ts, docs/change-rules.md → The built-in rules). Every
 * condition each rule has, a test each, through applyChange with all the
 * rules, as the app runs them.
 */
import { describe, it, expect } from 'vitest';
import { applyChange, type Planned } from '../../src/lib/changes/pipeline.js';
import { CORE_RULES, counterCapFollowUps, fightEndFollowUps } from '../../src/lib/changes/rules.js';
import type { CharacterOwner, FoeOwner } from '../../src/lib/commands/values.js';
import {
	assetOf,
	char,
	context,
	FIELDS,
	foe,
	hawk,
	planned,
	shield,
	site,
	stores,
	varou,
	vowOf,
} from './changesFixtures.js';

/** Make a change with the built-in rules; what was logged, saved and shared. */
function run(
	p: Planned,
	chars: CharacterOwner[],
	foes: FoeOwner[] = [],
	ctx = context(chars, foes),
) {
	const s = stores([...chars, ...foes]);
	applyChange(p, CORE_RULES, ctx, s.io);
	return s;
}
const titles = (s: ReturnType<typeof stores>) => s.log.map((e) => e.title);

// ---------------------------------------------------------------------------
// hidden-fields
// ---------------------------------------------------------------------------

describe('hidden-fields', () => {
	it('a change to a value that isn’t a field: nothing', () => {
		const kael = char('Kael', { health: 5, fields: { touched: 'prime', animal: 'lynx' } });
		const s = run(planned(kael, 'health', 3), [kael]);
		expect(s.log[0]!.html).toBe('<div>Health: 5 → <strong>3</strong></div>');
		expect(kael.data.fields).toEqual({ touched: 'prime', animal: 'lynx' });
	});

	it('a field change that hides nothing: no note', () => {
		const kael = char('Kael', { fields: { touched: 'prime', animal: 'lynx' } });
		const s = run(planned(kael, 'touched', 'second'), [kael]);
		expect(s.log[0]!.html).not.toContain(';');
		expect(kael.data.fields).toEqual({ touched: 'second', animal: 'lynx' });
	});

	it('hiding a character’s field clears it, noted on the line, the character saved', () => {
		const kael = char('Kael', { fields: { touched: 'prime', animal: 'lynx' } });
		const s = run(planned(kael, 'touched', 'pure'), [kael]);
		expect(kael.data.fields).toEqual({ touched: 'pure' });
		expect(s.log).toEqual([
			{
				title: 'Kael — Touched',
				html: '<div>Touched: prime → <strong>pure</strong>; cleared Animal (was Lynx)</div>',
			},
		]);
		expect(s.saved).toEqual(['Kael']);
		expect(s.party).toEqual([]);
	});

	it('hiding a party field clears it for every character', () => {
		const kael = char('Kael', { fields: { sworn: '1', oath: 'iron' } });
		const s = run(planned(kael, 'sworn', 0), [kael]);
		expect(s.log[0]!.html).toContain('; cleared Oath (was Iron)');
		// Sworn is the party's too: shared with Oath's default, and the
		// character not saved on its own (nothing of its own changed).
		expect(s.party).toEqual([{ sworn: '0', oath: '' }]);
		expect(s.saved).toEqual([]);
	});

	it('a party field that clears a character’s own field saves the character too', () => {
		// Here the Animal shows only while the party is Sworn.
		const fields = FIELDS.map((f) => (f.id === 'animal' ? { ...f, if: 'sworn' } : f));
		const kael = char('Kael', { fields: { sworn: '1', touched: 'prime', animal: 'lynx' } });
		const s = run(planned(kael, 'sworn', 0), [kael], [], context([kael], [], fields));
		expect(kael.data.fields).toEqual({ sworn: '0', touched: 'prime' });
		expect(s.log[0]!.html).toContain('; cleared Animal (was Lynx)');
		expect(s.party).toEqual([{ sworn: '0' }]);
		expect(s.saved).toEqual(['Kael']);
	});

	it('holds an asset’s abilities to the new value of a field they follow', () => {
		const kael = char('Kael', { fields: { touched: 'second' } });
		assetOf(kael, varou);
		const s = run(planned(kael, 'touched', 'prime'), [kael]);
		expect(s.log[0]!.html).toContain('; unmarked 2 abilities on Varou');
		expect(kael.data.assets[0]!.abilities).toEqual([true, false, false]);
	});

	it('…and to a field it cleared, at that field’s default', () => {
		// Touched to Pure (no limit) clears the Animal; with none, one ability.
		const kael = char('Kael', { fields: { touched: 'prime', animal: 'lynx' } });
		assetOf(kael, varou);
		const s = run(planned(kael, 'touched', 'pure'), [kael]);
		expect(s.log[0]!.html).toContain(
			'; cleared Animal (was Lynx); unmarked 2 abilities on Varou</div>',
		);
		expect(kael.data.assets[0]!.abilities).toEqual([true, false, false]);
	});

	it('the picks past the slots it leaves go too, the last first, noted', () => {
		const kael = char('Kael', { fields: { touched: 'second' } });
		assetOf(kael, varou).asset.selections = ['howl', 'prowl', 'stalk'];
		const s = run(planned(kael, 'touched', 'prime'), [kael]);
		expect(s.log[0]!.html).toContain('; unmarked 2 abilities on Varou (dropped Prowl and Stalk)');
		expect(kael.data.assets[0]!.selections).toEqual(['howl']);
	});

	it('an ability it unmarks lowers a counter’s top: one above it comes down, logged', () => {
		// Claws 4, while the second ability raises its top from 2.
		const kael = char('Kael', { fields: { touched: 'second' } });
		assetOf(kael, varou, { claws: '4' });
		const s = run(planned(kael, 'touched', 'prime'), [kael]);
		expect(s.log[1]).toEqual({
			title: 'Kael — Varou',
			html: '<div>Claws: 4 → <strong>2</strong> (max 2)</div>',
		});
		expect(kael.data.assets[0]!.customValues!.claws).toBe('2');
		// The asset saved (its character, in the app).
		expect(s.saved).toEqual(['Kael', 'touched/varou']);
	});
});

describe('counterCapFollowUps', () => {
	it('a counter above its top: brought down to it; at or below: nothing', () => {
		const kael = char('Kael');
		const a = assetOf(kael, varou, { claws: '4' });
		expect(counterCapFollowUps(kael, context([kael]).cat)).toEqual([]);
		a.asset.abilities = [true, false, true];
		expect(counterCapFollowUps(kael, context([kael]).cat)).toEqual([
			{
				owner: expect.objectContaining({ id: 'touched/varou' }),
				key: 'claws',
				to: 2,
				why: '(max 2)',
			},
		]);
	});

	it('another value of an asset (no top, not a counter), or no asset: nothing', () => {
		const kael = char('Kael');
		expect(counterCapFollowUps(kael, context([kael]).cat)).toEqual([]);
		assetOf(kael, hawk, { health: '9' });
		assetOf(kael, shield);
		// Hawk's health is held at 3, but above it on a save from elsewhere: down.
		expect(counterCapFollowUps(kael, context([kael]).cat).map((f) => f.to)).toEqual([3]);
	});
});

// ---------------------------------------------------------------------------
// debility-caps-momentum
// ---------------------------------------------------------------------------

describe('debility-caps-momentum', () => {
	it('a debility marked brings momentum above its new top down to it, in its own entry', () => {
		const kael = char('Kael', { momentum: 10 });
		const s = run(planned(kael, 'wounded', 1), [kael]);
		expect(s.log).toEqual([
			{ title: 'Kael — Wounded', html: '<div>Wounded: 0 → <strong>1</strong></div>' },
			{ title: 'Kael — Momentum', html: '<div>Momentum: 10 → <strong>9</strong> (max 9)</div>' },
		]);
		expect(kael.data.momentum).toBe(9);
		expect(s.saved).toEqual(['Kael', 'Kael']);
	});

	it.each([
		['momentum under the new top', { momentum: 4 }, 'shaken', 1],
		['momentum at the new top', { momentum: 9 }, 'shaken', 1],
		['a debility cleared', { momentum: 10, shaken: true }, 'shaken', 0],
		['a debility already marked', { momentum: 10, shaken: true }, 'shaken', 1],
	] as const)('%s: nothing more', (_, data, key, to) => {
		const kael = char('Kael', data);
		const s = run(planned(kael, key, to), [kael]);
		expect(titles(s)).toEqual(['Kael — Shaken']);
	});

	it('a value that isn’t a number: nothing', () => {
		const kael = char('Kael', { momentum: 10 });
		const s = run({ ...planned(kael, 'shaken', 1), to: 'yes' }, [kael]);
		expect(titles(s)).toEqual(['Kael — Shaken']);
	});
});

// ---------------------------------------------------------------------------
// resource-floors
// ---------------------------------------------------------------------------

describe('resource-floors', () => {
	it.each([
		// [what, data, key, to, wanted, the entries after the change's]
		['health past 0: the rest off momentum', { health: 1 }, 'health', 0, -2, ['Health: Zero']],
		['spirit past 0: the rest off momentum', { spirit: 1 }, 'spirit', 0, -1, ['Spirit: Zero']],
		[
			'health at 0, taken further: the rest and Face Death',
			{ health: 0 },
			'health',
			0,
			-1,
			['Health: Zero', 'Face Death'],
		],
		[
			'spirit at 0, taken further: the rest and Face Desolation',
			{ spirit: 0 },
			'spirit',
			0,
			-2,
			['Spirit: Zero', 'Face Desolation'],
		],
		[
			'momentum at −6, taken further: Face a Setback',
			{ momentum: -6 },
			'momentum',
			-6,
			-8,
			['Face a Setback'],
		],
		[
			'supply at 0, taken further: Out of Supply',
			{ supply: 0 },
			'supply',
			0,
			-1,
			['Out of Supply'],
		],
		[
			'momentum reaching −6: Desperate',
			{ momentum: -5 },
			'momentum',
			-6,
			undefined,
			['Momentum: Desperate'],
		],
		['supply reaching 0: Exhausted', { supply: 1 }, 'supply', 0, undefined, ['Supply: Exhausted']],
		['health reaching 0, no further: nothing', { health: 2 }, 'health', 0, undefined, []],
		['health down, not to 0: nothing', { health: 5 }, 'health', 3, undefined, []],
		[
			'momentum down past −6 from above it: Desperate',
			{ momentum: -4 },
			'momentum',
			-6,
			-9,
			['Momentum: Desperate'],
		],
		['health up: nothing', { health: 3 }, 'health', 5, undefined, []],
		['health up past its top: nothing', { health: 5 }, 'health', 5, 7, []],
	] as const)('%s', (_, data, key, to, wanted, entries) => {
		const kael = char('Kael', data);
		const s = run(planned(kael, key, to, wanted), [kael]);
		expect(titles(s).slice(1)).toEqual(entries);
	});

	it('the rest off momentum is a link for the character, of what the range cut', () => {
		const kael = char('Kael', { health: 1 });
		const s = run(planned(kael, 'health', 0, -2), [kael]);
		expect(s.log[1]!.html).toContain('data-cmd="/momentum-=2"');
	});

	it('a value that isn’t a number, before or after: nothing', () => {
		const kael = char('Kael', { health: 1 });
		const before = run({ ...planned(kael, 'health', 0, -2), from: '1' }, [kael]);
		const after = run({ ...planned(kael, 'health', 0, -2), to: '0' }, [kael]);
		expect([titles(before), titles(after)]).toEqual([['Kael — Health'], ['Kael — Health']]);
	});
});

// ---------------------------------------------------------------------------
// fight-ends
// ---------------------------------------------------------------------------

/** A character's initiative ending with the fight, as it's logged. */
const ended = (from: string) =>
	`<div>Initiative: ${from} → <strong>None</strong> (the fight is over)</div>`;

describe('fight-ends', () => {
	it('the last foe vanquished: every character’s initiative ends, logged and saved', () => {
		const astrid = char('Astrid', { initiative: 1 });
		const bjorn = char('Bjorn', { initiative: 2 });
		const bryn = char('Bryn', { initiative: 0 });
		const one = foe('Raider One', true);
		const two = foe('Raider Two');
		const s = run(planned(two, 'vanquished', 1), [astrid, bjorn, bryn], [one, two]);
		expect(s.log).toEqual([
			{ title: 'Raider Two — Vanquished', html: '<div>Vanquished: 0 → <strong>1</strong></div>' },
			{ title: 'Astrid — Initiative', html: ended('Me') },
			{ title: 'Bjorn — Initiative', html: ended('Foe') },
		]);
		expect([astrid, bjorn, bryn].map((c) => c.data.initiative)).toEqual([0, 0, 0]);
		expect(s.saved).toEqual(['Raider Two', 'Astrid', 'Bjorn']);
	});

	it('a foe still in the fight: initiative stays', () => {
		const astrid = char('Astrid', { initiative: 1 });
		const one = foe('Raider One');
		const two = foe('Raider Two');
		const s = run(planned(one, 'vanquished', 1), [astrid], [one, two]);
		expect(s.log).toHaveLength(1);
		expect(astrid.data.initiative).toBe(1);
	});

	it('no one has initiative: the fight ends with nothing to change', () => {
		const astrid = char('Astrid', { initiative: 0 });
		const one = foe('Raider One');
		const s = run(planned(one, 'vanquished', 1), [astrid], [one]);
		expect(s.log).toHaveLength(1);
	});

	it('a foe marked active again, or one already vanquished: nothing', () => {
		const astrid = char('Astrid', { initiative: 1 });
		const back = foe('Raider One', true);
		const again = foe('Raider Two', true);
		const s = run(planned(back, 'vanquished', 0), [astrid], [back, again]);
		// Already vanquished, and set so again (a link clicked twice, say).
		const t = run({ ...planned(again, 'vanquished', 1), from: 1 }, [astrid], [back, again]);
		expect([s.log.length, t.log.length]).toEqual([1, 1]);
		expect(astrid.data.initiative).toBe(1);
	});

	it('fightEndFollowUps (a foe deleted): no foe left in the fight, initiative back to none', () => {
		const astrid = char('Astrid', { initiative: 1 });
		const bjorn = char('Bjorn', { initiative: 0 });
		// The last one deleted: only a vanquished foe left, or none.
		expect(fightEndFollowUps(context([astrid, bjorn], [foe('Raider One', true)]))).toEqual([
			{ owner: astrid, key: 'initiative', to: 'none', why: '(the fight is over)' },
		]);
		expect(fightEndFollowUps(context([astrid, bjorn]))).toHaveLength(1);
		// Another still in it: nothing.
		expect(fightEndFollowUps(context([astrid], [foe('Raider Two')]))).toEqual([]);
	});
});

// ---------------------------------------------------------------------------
// site-nature
// ---------------------------------------------------------------------------

describe('site-nature', () => {
	it('a theme changed clears the Feature and Danger rolled on the old one, noted', () => {
		const barrow = site('The Barrow', {
			currentFeature: 'A forgotten shrine',
			currentDanger: 'Collapsing tunnel',
		});
		const s = run(planned(barrow, 'theme', 'Haunted'), []);
		expect(s.log).toEqual([
			{
				title: 'The Barrow — Theme',
				html: '<div>Theme: Ancient → <strong>Haunted</strong>; cleared Feature (was A forgotten shrine); cleared Danger (was Collapsing tunnel)</div>',
			},
		]);
		expect(barrow.exp).not.toHaveProperty('currentFeature');
		expect(barrow.exp).not.toHaveProperty('currentDanger');
		expect(s.saved).toEqual(['The Barrow']);
	});

	it('a domain changed: the same, for what there is (a Danger only)', () => {
		const barrow = site('The Barrow', { currentDanger: 'Collapsing tunnel' });
		const s = run(planned(barrow, 'domain', 'Cavern'), []);
		expect(s.log[0]!.html).toContain('; cleared Danger (was Collapsing tunnel)</div>');
		expect(s.log[0]!.html).not.toContain('Feature');
	});

	it('nothing rolled yet: the change’s line alone', () => {
		const barrow = site('The Barrow');
		const s = run(planned(barrow, 'theme', 'Haunted'), []);
		expect(s.log[0]!.html).toBe('<div>Theme: Ancient → <strong>Haunted</strong></div>');
	});

	it('another value of the site (its progress): its Feature and Danger stay', () => {
		const barrow = site('The Barrow', { currentFeature: 'A forgotten shrine' });
		run(planned(barrow, 'progress', 8), []);
		expect(barrow.exp).toHaveProperty('currentFeature', 'A forgotten shrine');
	});
});

// ---------------------------------------------------------------------------
// forsaken-vow
// ---------------------------------------------------------------------------

describe('forsaken-vow', () => {
	it('a vow forsaken writes Endure Stress at its rank, bound to the character and vow', () => {
		const kael = char('Kael');
		const owner = vowOf(kael);
		const s = run(planned(owner, 'status', 'forsaken'), [kael]);
		expect(titles(s)).toEqual(['Kael — Avenge Bjorn', 'Kael — Vow']);
		expect(s.log[1]!.html).toContain('Forsook the iron vow <strong>Avenge Bjorn</strong>');
		expect(s.log[1]!.html).toContain('data-cmd="/move endure-stress 2"');
		expect(s.log[1]!.bind).toEqual({ charId: 'Kael', vowId: 'v1' });
	});

	it('another status (fulfilled): nothing', () => {
		const kael = char('Kael');
		const s = run(planned(vowOf(kael), 'status', 'fulfilled'), [kael]);
		expect(titles(s)).toEqual(['Kael — Avenge Bjorn']);
	});
});

// ---------------------------------------------------------------------------
// companion-health-overflow
// ---------------------------------------------------------------------------

describe('companion-health-overflow', () => {
	it('a companion’s health past 0: the rest off the character’s momentum, as a link', () => {
		const kael = char('Kael');
		const ash = assetOf(kael, hawk, { health: '1' });
		const s = run(planned(ash, 'health', 0, -2), [kael]);
		expect(titles(s)).toEqual(['Kael — Hawk', 'Companion Health: Zero']);
		expect(s.log[1]!.html).toContain('Hawk’s health is zero');
		expect(s.log[1]!.html).toContain('data-cmd="/momentum-=2"');
	});

	it.each([
		['down, not past 0', hawk, '3', 1, undefined],
		['to 0 and no further', hawk, '2', 0, undefined],
		['not a companion’s', shield, '1', 0, -2],
	] as const)('%s: nothing', (_, def, health, to, wanted) => {
		const kael = char('Kael');
		const s = run(planned(assetOf(kael, def, { health }), 'health', to, wanted), [kael]);
		expect(s.log).toHaveLength(1);
	});

	it('a value that isn’t a number, or one already further below: nothing', () => {
		const kael = char('Kael');
		const ash = assetOf(kael, hawk, { health: '1' });
		const text = run({ ...planned(ash, 'health', 0, -2), from: '1' }, [kael]);
		const below = run({ ...planned(ash, 'health', 0, -2), from: -5 }, [kael]);
		expect([text.log.length, below.log.length]).toEqual([1, 1]);
	});
});
