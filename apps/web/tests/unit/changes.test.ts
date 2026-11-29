/**
 * changes.test.ts — the change pipeline (#lib/changes/pipeline.ts):
 * docs/change-rules.md. Every condition it has, a test each: which rules see
 * a change, the log line, saving and the party, entries, follow-ups and their
 * guards, and the cycle check. The built-in rules are in changeRules.test.ts,
 * a control's change on screen in changeScreen.test.ts.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
	applyChange,
	characterOf,
	MAX_DEPTH,
	applyFollowUps,
	type Change,
	type Rule,
} from '../../src/lib/changes/pipeline.js';
import { CORE_RULES } from '../../src/lib/changes/rules.js';
import { CORE_RULE_SHAPES, ruleCycle } from '@ironledger/shared';
import { planSet } from '../../src/lib/commands/change.js';
import { findValue, type ValueSpec } from '../../src/lib/commands/values.js';
import {
	assetOf,
	cat,
	char,
	follow,
	foe,
	hawk,
	planned,
	stores,
	vowOf,
} from './changesFixtures.js';

afterEach(() => vi.restoreAllMocks());

// ---------------------------------------------------------------------------
// characterOf
// ---------------------------------------------------------------------------

describe('characterOf', () => {
	it('a character is its own; a vow’s and an asset’s is theirs; a foe’s is none', () => {
		const kael = char('Kael');
		expect(characterOf(kael)).toBe(kael);
		expect(characterOf(vowOf(kael))).toBe(kael);
		expect(characterOf(assetOf(kael, hawk))).toBe(kael);
		expect(characterOf(foe('Raider'))).toBeUndefined();
	});
});

// ---------------------------------------------------------------------------
// Which rules see a change
// ---------------------------------------------------------------------------

describe('applyChange: which rules see a change', () => {
	it('a rule with no owners or keys sees every change; one for others doesn’t', () => {
		const kael = char('Kael', { health: 5 });
		const s = stores([kael]);
		const seen: string[] = [];
		const saw = (id: string) => () => void seen.push(id);
		const rules: Rule<null>[] = [
			{ id: 'any', apply: saw('any') },
			{ id: 'foes', owners: ['foe'], apply: saw('foes') },
			{ id: 'spirit', keys: ['spirit'], apply: saw('spirit') },
			{ id: 'health', owners: ['character'], keys: ['health'], apply: saw('health') },
		];
		applyChange(planned(kael, 'health', 3), rules, null, s.io);
		expect(seen).toEqual(['any', 'health']);
	});

	it('a rule sees the value written, the fields as they were, and whose change it is', () => {
		const kael = char('Kael', { health: 5, fields: { touched: 'prime' } });
		const s = stores([kael]);
		const changes: Change[] = [];
		const rules: Rule<null>[] = [
			{
				id: 'look',
				apply: (c) => {
					changes.push({ ...c, from: c.spec.get() === c.to ? 'written' : 'not yet' });
					if (c.spec.key === 'health') {
						kael.data.fields = { touched: 'pure' };
						return { then: [follow(kael, 'spirit', 4)] };
					}
				},
			},
		];
		applyChange(planned(kael, 'health', 3), rules, null, s.io);
		// A person's change: no rule made it.
		expect(changes[0]).toMatchObject({ from: 'written', rule: undefined });
		expect(changes[0]!.fieldsBefore).toEqual({ touched: 'prime' });
		// The rule's follow-up carries the rule's id, and the fields as the
		// rule left them.
		expect(changes[1]).toMatchObject({ rule: 'look', fieldsBefore: { touched: 'pure' } });
	});

	it('a vow’s change has its character’s fields before it; a foe’s has none', () => {
		const kael = char('Kael', { fields: { touched: 'prime' } });
		const raider = foe('Raider');
		const s = stores([kael, raider]);
		const before: (Record<string, string> | undefined)[] = [];
		const rules: Rule<null>[] = [{ id: 'look', apply: (c) => void before.push(c.fieldsBefore) }];
		applyChange(planned(vowOf(kael), 'menace', 2), rules, null, s.io);
		applyChange(planned(raider, 'vanquished', 1), rules, null, s.io);
		expect(before).toEqual([{ touched: 'prime' }, undefined]);
	});
});

// ---------------------------------------------------------------------------
// The change's own line
// ---------------------------------------------------------------------------

describe('applyChange: the log line', () => {
	it('a change with no notes logs its line as it is', () => {
		const kael = char('Kael', { health: 5 });
		const s = stores([kael]);
		applyChange(planned(kael, 'health', 3), [], null, s.io);
		expect(s.log).toEqual([
			{ title: 'Kael — Health', html: '<div>Health: 5 → <strong>3</strong></div>' },
		]);
		expect(kael.data.health).toBe(3);
	});

	it('every rule’s notes go on it, in the rules’ order, escaped', () => {
		const kael = char('Kael', { health: 5 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{ id: 'a', apply: () => ({ notes: ['hurt', 'bleeding'] }) },
			{ id: 'b', apply: () => ({ notes: ['<b>bad</b>'] }) },
		];
		applyChange(planned(kael, 'health', 3), rules, null, s.io);
		expect(s.log[0]!.html).toBe(
			'<div>Health: 5 → <strong>3</strong>; hurt; bleeding; &lt;b&gt;bad&lt;/b&gt;</div>',
		);
	});

	it('a line with no closing div takes its notes at the end', () => {
		const kael = char('Kael', { health: 5 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [{ id: 'a', apply: () => ({ notes: ['hurt'] }) }];
		applyChange({ ...planned(kael, 'health', 3), line: 'Health: 3' }, rules, null, s.io);
		expect(s.log[0]!.html).toBe('Health: 3; hurt');
	});
});

// ---------------------------------------------------------------------------
// Saving and the party
// ---------------------------------------------------------------------------

describe('applyChange: saving and the party', () => {
	it('a character’s own value is saved, and nothing is shared', () => {
		const kael = char('Kael', { health: 5 });
		const s = stores([kael]);
		applyChange(planned(kael, 'health', 3), [], null, s.io);
		expect(s.saved).toEqual(['Kael']);
		expect(s.party).toEqual([]);
	});

	it('…with a party field a rule cleared: every character takes it', () => {
		const kael = char('Kael', { health: 5 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{ id: 'a', apply: () => ({ party: { oath: '' } }) },
			{ id: 'b', apply: () => ({ party: { sworn: '0' } }) },
		];
		applyChange(planned(kael, 'health', 3), rules, null, s.io);
		expect(s.saved).toEqual(['Kael']);
		expect(s.party).toEqual([{ oath: '', sworn: '0' }]);
	});

	it('supply is the party’s: shared with every character, not saved on its own', () => {
		const kael = char('Kael', { supply: 5 });
		const s = stores([kael]);
		applyChange(planned(kael, 'supply', 3), [], null, s.io);
		expect(s.party).toEqual([{ supply: '3' }]);
		expect(s.saved).toEqual([]);
	});

	it('a party field: shared with its value and the party fields a rule cleared', () => {
		const kael = char('Kael');
		const s = stores([kael]);
		const rules: Rule<null>[] = [{ id: 'a', apply: () => ({ party: { oath: '' } }) }];
		applyChange(planned(kael, 'sworn', 1), rules, null, s.io);
		expect(s.party).toEqual([{ sworn: '1', oath: '' }]);
		expect(s.saved).toEqual([]);
	});

	it('a party value that changed the character’s own data too is saved as well', () => {
		const kael = char('Kael');
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{ id: 'a', apply: () => ({ changedOwn: false }) },
			{ id: 'b', apply: () => ({ changedOwn: true }) },
		];
		applyChange(planned(kael, 'sworn', 1), rules, null, s.io);
		expect(s.saved).toEqual(['Kael']);
	});
});

// ---------------------------------------------------------------------------
// Entries and follow-ups
// ---------------------------------------------------------------------------

describe('applyChange: entries and follow-ups', () => {
	it('an entry is logged after the change, its links bound as the rule says', () => {
		const kael = char('Kael', { health: 5 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{
				id: 'a',
				apply: () => ({
					entries: [
						{ title: 'Offer', html: '<p>offer</p>', bind: { charId: 'Kael', vowId: 'v1' } },
						{ title: 'Note', html: '<p>note</p>' },
					],
				}),
			},
		];
		applyChange(planned(kael, 'health', 3), rules, null, s.io);
		expect(s.log.slice(1)).toEqual([
			{ title: 'Offer', html: '<p>offer</p>', bind: { charId: 'Kael', vowId: 'v1' } },
			{ title: 'Note', html: '<p>note</p>' },
		]);
	});

	it('follow-ups go through the rules, depth first, after the rule’s entries', () => {
		const kael = char('Kael', { momentum: 5 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{
				id: 'a',
				keys: ['wounded'],
				writes: ['momentum'],
				apply: () => ({
					entries: [{ title: 'Offer', html: '<p>offer</p>' }],
					then: [follow(kael, 'momentum', 4)],
				}),
			},
			{ id: 'b', keys: ['momentum'], apply: () => ({ entries: [{ title: 'Low', html: '' }] }) },
			{ id: 'c', keys: ['wounded'], apply: () => ({ entries: [{ title: 'Last', html: '' }] }) },
		];
		applyChange(planned(kael, 'wounded', 1), rules, null, s.io);
		expect(s.log.map((e) => e.title)).toEqual([
			'Kael — Wounded',
			'Offer',
			'Kael — Momentum',
			'Low',
			'Last',
		]);
		expect(kael.data.momentum).toBe(4);
		expect(s.saved).toEqual(['Kael', 'Kael']);
	});

	it('a follow-up’s line is the command’s, then why; with no why, the command’s alone', () => {
		const kael = char('Kael', { momentum: 5, health: 5 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{
				id: 'a',
				keys: ['wounded'],
				apply: () => ({
					then: [follow(kael, 'momentum', 4, '(why)'), follow(kael, 'health', 9)],
				}),
			},
		];
		applyChange(planned(kael, 'wounded', 1), rules, null, s.io);
		expect(s.log.slice(1)).toEqual([
			{ title: 'Kael — Momentum', html: '<div>Momentum: 5 → <strong>4</strong> (why)</div>' },
			// Held to its range, and the line says so, as `/health=9` does.
			{ title: 'Kael — Health', html: '<div>Health: 5 → <strong>5</strong> (= 9, max 5)</div>' },
		]);
	});

	it('a follow-up may set a field commands can’t (`writable: false`)', () => {
		const kael = char('Kael', { health: 5 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{ id: 'a', keys: ['health'], apply: () => ({ then: [follow(kael, 'touched', 'second')] }) },
		];
		applyChange(planned(kael, 'health', 3), rules, null, s.io);
		expect(kael.data.fields?.touched).toBe('second');
		expect(s.log[1]).toEqual({
			title: 'Kael — Touched',
			html: '<div>Touched: Pure → <strong>Second</strong></div>',
		});
	});

	it('a follow-up is made to its owner as the stores hold it now', () => {
		const kael = char('Kael', { momentum: 5 });
		// The stores replaced Kael's object since (a party value shared).
		const fresh = char('Kael', { momentum: 5 });
		const s = stores([fresh]);
		const rules: Rule<null>[] = [
			{ id: 'a', keys: ['wounded'], apply: () => ({ then: [follow(kael, 'momentum', 4)] }) },
		];
		applyChange(planned(kael, 'wounded', 1), rules, null, s.io);
		expect([fresh.data.momentum, kael.data.momentum]).toEqual([4, 5]);
	});
});

// ---------------------------------------------------------------------------
// The guards on follow-ups
// ---------------------------------------------------------------------------

describe('applyChange: what stops a follow-up', () => {
	it('a value the stores no longer have: no owner, or no such value', () => {
		const kael = char('Kael', { health: 5 });
		const gone = char('Gone');
		const s = stores([kael]);
		s.io.value = (o, key) =>
			o.id === 'Gone' ? undefined : { owner: kael, spec: findValue(kael, key, cat)! };
		const rules: Rule<null>[] = [
			{ id: 'a', keys: ['health'], apply: () => ({ then: [follow(gone, 'spirit', 1)] }) },
		];
		applyChange(planned(kael, 'health', 3), rules, null, s.io);
		const t = stores([kael]);
		const unknown: Rule<null>[] = [
			{ id: 'a', keys: ['health'], apply: () => ({ then: [follow(kael, 'nonesuch', 1)] }) },
		];
		applyChange(planned(kael, 'health', 2), unknown, null, t.io);
		expect([s.log.length, t.log.length]).toEqual([1, 1]);
	});

	it('each value changes once per change: a cycle stops, and a second rule’s is skipped', () => {
		const kael = char('Kael', { health: 5, spirit: 5 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{ id: 'x', keys: ['health'], apply: () => ({ then: [follow(kael, 'spirit', 4)] }) },
			{ id: 'y', keys: ['spirit'], apply: () => ({ then: [follow(kael, 'health', 2)] }) },
			{ id: 'z', keys: ['health'], apply: () => ({ then: [follow(kael, 'spirit', 1)] }) },
		];
		applyChange(planned(kael, 'health', 4), rules, null, s.io);
		expect(s.log.map((e) => e.title)).toEqual(['Kael — Health', 'Kael — Spirit']);
		expect([kael.data.health, kael.data.spirit]).toEqual([4, 4]);
	});

	it('a vow of another character with the same id is another value', () => {
		const kael = char('Kael');
		const bryn = char('Bryn');
		const kaels = vowOf(kael, 'v1');
		const bryns = vowOf(bryn, 'v1');
		const s = stores([kael, bryn]);
		s.io.value = (o, key) => ({ owner: o, spec: findValue(o, key, cat)! });
		const rules: Rule<null>[] = [
			{
				id: 'a',
				owners: ['vow'],
				apply: (c) => (c.rule ? undefined : { then: [follow(bryns, 'menace', 3)] }),
			},
		];
		applyChange(planned(kaels, 'menace', 3), rules, null, s.io);
		expect([kaels.vow.menace, bryns.vow.menace]).toEqual([3, 3]);
	});

	it('already so: nothing changes, nothing is logged', () => {
		const kael = char('Kael', { supply: 5, momentum: 2 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{ id: 'same', keys: ['supply'], apply: () => ({ then: [follow(kael, 'momentum', 2)] }) },
		];
		applyChange(planned(kael, 'supply', 3), rules, null, s.io);
		expect(s.log).toHaveLength(1);
	});

	it('a value it can’t take (no such option, a read-only value): skipped, with a warning', () => {
		const kael = char('Kael', { health: 5 });
		const s = stores([kael]);
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const rules: Rule<null>[] = [
			{
				id: 'bad',
				keys: ['health'],
				apply: () => ({
					then: [follow(kael, 'initiative', 'sideways'), follow(kael, 'vowCount', 3)],
				}),
			},
		];
		applyChange(planned(kael, 'health', 3), rules, null, s.io);
		expect(s.log).toHaveLength(1);
		expect(kael.data.initiative ?? 0).toBe(0);
		expect(warn).toHaveBeenCalledTimes(2);
		expect(warn.mock.calls[0]![0]).toContain('bad: Initiative has no option "sideways"');
		expect(warn.mock.calls[1]![0]).toContain('bad: Vows is read-only.');
	});

	it('a chain stops at MAX_DEPTH, with a warning', () => {
		const keys = ['momentum', 'health', 'spirit', 'xp', 'edge', 'heart', 'iron', 'shadow', 'wits'];
		keys.push('bonds', 'failures');
		const kael = char('Kael');
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{
				id: 'chain',
				apply: (c) => {
					const next = keys[keys.indexOf(c.spec.key) + 1];
					return next ? { then: [follow(kael, next, 3)] } : undefined;
				},
			},
		];
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		applyChange(planned(kael, 'momentum', 7), rules, null, s.io);
		// The change and MAX_DEPTH follow-ups; the next is stopped.
		expect(s.log).toHaveLength(MAX_DEPTH + 1);
		expect(kael.data.bonds).toBe(0);
		expect(warn).toHaveBeenCalledOnce();
		expect(warn.mock.calls[0]![0]).toContain('chain: a chain of changes stopped at depth 8');
	});
});

// ---------------------------------------------------------------------------
// applyFollowUps
// ---------------------------------------------------------------------------

describe('applyFollowUps: a rule’s changes with no change of a person’s behind them', () => {
	it('each through the rules, logged with why, saved; one value once', () => {
		const kael = char('Kael', { momentum: 5, health: 5 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{ id: 'note', keys: ['momentum'], apply: (c) => ({ notes: [`by ${c.rule}`] }) },
		];
		applyFollowUps(
			[
				follow(kael, 'momentum', 3, '(max 3)'),
				follow(kael, 'momentum', 2),
				follow(kael, 'health', 4),
			],
			'caps',
			rules,
			null,
			s.io,
		);
		expect(s.log).toEqual([
			{
				title: 'Kael — Momentum',
				html: '<div>Momentum: 5 → <strong>3</strong> (max 3); by caps</div>',
			},
			{ title: 'Kael — Health', html: '<div>Health: 5 → <strong>4</strong></div>' },
		]);
		expect(kael.data.momentum).toBe(3);
		expect(s.saved).toEqual(['Kael', 'Kael']);
	});

	it('none: nothing', () => {
		const s = stores([]);
		applyFollowUps([], 'caps', [], null, s.io);
		expect(s.log).toEqual([]);
	});
});

// ---------------------------------------------------------------------------
// ruleCycle
// ---------------------------------------------------------------------------

describe('ruleCycle', () => {
	it('none among no rules, or rules that write nothing', () => {
		expect(ruleCycle([])).toBeNull();
		expect(ruleCycle([{ id: 'a' }, { id: 'b', keys: ['health'] }])).toBeNull();
	});

	it('finds one between two rules, and a rule that looks at every key reaching itself', () => {
		expect(
			ruleCycle([
				{ id: 'x', keys: ['health'], writes: ['spirit'] },
				{ id: 'y', keys: ['spirit'], writes: ['health'] },
			]),
		).toEqual(['x', 'y', 'x']);
		expect(ruleCycle([{ id: 'any', writes: ['momentum'] }])).toEqual(['any', 'any']);
	});

	it('names a cycle from where it starts, past the rules that lead to it', () => {
		expect(
			ruleCycle([
				{ id: 'a', keys: ['health'], writes: ['spirit'] },
				{ id: 'b', keys: ['spirit'], writes: ['supply'] },
				{ id: 'c', keys: ['supply'], writes: ['spirit'] },
			]),
		).toEqual(['b', 'c', 'b']);
	});

	it('two ways to one rule (a diamond) isn’t a cycle', () => {
		expect(
			ruleCycle([
				{ id: 'top', keys: ['health'], writes: ['spirit', 'supply'] },
				{ id: 'left', keys: ['spirit'], writes: ['momentum'] },
				{ id: 'right', keys: ['supply'], writes: ['momentum'] },
				{ id: 'bottom', keys: ['momentum'] },
			]),
		).toBeNull();
	});

	it('finds none in the built-in rules', () => {
		expect(ruleCycle(CORE_RULES)).toBeNull();
	});

	it('the built-in rules’ shapes, as the content checker knows them, are CORE_RULES’', () => {
		expect(CORE_RULE_SHAPES).toEqual(
			CORE_RULES.map((r) => ({
				id: r.id,
				owners: r.owners,
				...(r.keys ? { keys: r.keys } : {}),
				...(r.writes ? { writes: r.writes } : {}),
			})),
		);
	});
});

// ---------------------------------------------------------------------------
// planSet: how a follow-up and a control set a value
// ---------------------------------------------------------------------------

describe('planSet', () => {
	it('sets a value exactly, as = does: a track in ticks, a list by its id', () => {
		const kael = char('Kael', { bonds: 0 });
		const bonds = planSet(findValue(kael, 'bonds', cat)!, 6);
		expect(bonds).toMatchObject({ ok: true, from: 0, to: 6 });
		const ini = planSet(findValue(kael, 'initiative', cat)!, 'foe');
		expect(ini).toMatchObject({ ok: true, from: 'none', to: 'foe' });
		expect(ini.ok && ini.line).toBe('<div>Initiative: None → <strong>Foe</strong></div>');
	});

	it('holds a number to its range, and says so', () => {
		const kael = char('Kael', { health: 4 });
		const r = planSet(findValue(kael, 'health', cat)!, 9);
		expect(r).toMatchObject({ ok: true, to: 5 });
		expect(r.ok && r.line).toContain('(= 9, max 5)');
	});

	it('clears a list with an empty value (`=""`), its options or not', () => {
		let animal = 'lynx';
		const spec: ValueSpec = {
			key: 'animal',
			label: 'Animal',
			kind: 'list',
			writable: true,
			options: [{ id: 'lynx', label: 'Lynx' }],
			get: () => animal,
			set: (v) => void (animal = String(v)),
		};
		const r = planSet(spec, '');
		expect(r).toMatchObject({ ok: true, from: 'lynx', to: '', nothing: false });
		expect(r.ok && r.line).toBe('<div>Animal: Lynx → <strong>—</strong></div>');
	});
});
