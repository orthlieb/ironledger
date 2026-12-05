/**
 * changePackRules.test.ts — a content pack's rules (#lib/changes/packRules.ts,
 * docs/extensions.md → Rules). Every condition, a test each: how a value
 * reads to a condition, what a rule is bound to, which rules run (and which
 * a pack replaces), a change rule's edge (false before, true after), an
 * offer and a `do`, and a roll rule's names (the roll's, the roller's,
 * `foe.*` and the pack's flags on the foe).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseCommand } from '@ironledger/shared';
import { planChange } from '../../src/lib/commands/change.js';
import { confusionPenalty, regenerationTicks } from '../../src/lib/foeExtras.js';
import { applyChange } from '../../src/lib/changes/pipeline.js';
import { CORE_RULES } from '../../src/lib/changes/rules.js';
import {
	ownerBinding,
	ownerReading,
	rollResults,
	specReading,
	withPackRules,
	type PackRuleSource,
	type RollFacts,
} from '../../src/lib/changes/packRules.js';
import { findValue, type ValueSpec } from '../../src/lib/commands/values.js';
import type { FoeEncounter, PackRuleDef } from '../../src/lib/types.js';
import {
	assetOf,
	cat,
	char,
	context,
	follow,
	foe,
	hawk,
	npc,
	planned,
	scene,
	shield,
	stores,
	vowOf,
} from './changesFixtures.js';

afterEach(() => vi.restoreAllMocks());

const spec = (s: Partial<ValueSpec>): ValueSpec =>
	({ key: 'x', label: 'X', writable: true, get: () => 0, set: () => {}, ...s }) as ValueSpec;

const pack = (rules: PackRuleDef[], over: Partial<PackRuleSource> = {}): PackRuleSource => ({
	pack: 'sample',
	name: 'Sample',
	rules,
	...over,
});

// ---------------------------------------------------------------------------
// Readings
// ---------------------------------------------------------------------------

describe('specReading: a value as a condition reads it', () => {
	it('a number, true/false, a track by its rank (1 a mark without one), text', () => {
		expect(specReading(spec({ kind: 'number', get: () => 3 }))).toEqual({
			kind: 'number',
			value: 3,
		});
		expect(specReading(spec({ kind: 'bool', get: () => 1 }))).toEqual({ kind: 'bool', value: 1 });
		expect(specReading(spec({ kind: 'bool', get: () => 0 }))).toEqual({ kind: 'bool', value: 0 });
		expect(specReading(spec({ kind: 'track', ticksPerMark: 8, get: () => 12 }))).toEqual({
			kind: 'track',
			value: 12,
			ticksPerMark: 8,
		});
		expect(specReading(spec({ kind: 'track', get: () => 3 }))).toMatchObject({ ticksPerMark: 1 });
		expect(specReading(spec({ kind: 'text', get: () => 'Wolf' }))).toEqual({
			kind: 'text',
			value: 4,
		});
	});

	it('a list: its option’s place (by id or label), −1 unset, past the last if typed in', () => {
		const options = [
			{ id: 'pure', label: 'Pure' },
			{ id: 'prime', label: 'Prime' },
		];
		const r = specReading(spec({ kind: 'list', options, get: () => 'prime' }));
		expect(r.value).toBe(1);
		expect([r.option!('PURE'), r.option!('Prime'), r.option!('third')]).toEqual([0, 1, -1]);
		expect(specReading(spec({ kind: 'list', options, get: () => '' })).value).toBe(-1);
		expect(specReading(spec({ kind: 'list', options, get: () => 'Wolf' })).value).toBe(2);
		expect(specReading(spec({ kind: 'list', get: () => '' })).value).toBe(-1);
	});

	it('a value given in place of its own', () => {
		expect(specReading(spec({ kind: 'number', get: () => 3 }), 5).value).toBe(5);
	});
});

describe('ownerReading: an owner’s values by name', () => {
	it('by key, whatever the case; a name that isn’t one reads nothing', () => {
		const read = ownerReading(char('Kael', { health: 3 }), cat);
		expect(read('Health')).toEqual({ kind: 'number', value: 3 });
		expect(read('nonesuch')).toEqual({ kind: 'exists', value: 0 });
	});

	it('the value that changed, as it was; the others as they are', () => {
		const read = ownerReading(char('Kael', { health: 3, spirit: 2 }), cat, {
			key: 'health',
			value: 5,
		});
		expect(read('health').value).toBe(5);
		expect(read('spirit').value).toBe(2);
	});
});

describe('ownerBinding: what an owner’s rule is bound to', () => {
	it('each kind', () => {
		const kael = char('Kael');
		expect(ownerBinding(kael)).toEqual({ charId: 'Kael' });
		expect(ownerBinding(foe('Raider'))).toEqual({ foeId: 'Raider' });
		expect(ownerBinding(vowOf(kael, 'v1'))).toEqual({ charId: 'Kael', vowId: 'v1' });
		expect(ownerBinding(assetOf(kael, hawk))).toEqual({
			charId: 'Kael',
			selfId: 'companion/hawk',
			companionId: 'companion/hawk',
		});
		expect(ownerBinding(assetOf(kael, shield))).toEqual({
			charId: 'Kael',
			selfId: 'path/shield-bearer',
		});
		expect(ownerBinding(scene('Ambush'))).toEqual({ expId: 'Ambush' });
		expect(ownerBinding(npc('Torvald'))).toEqual({});
	});
});

// ---------------------------------------------------------------------------
// Which rules run
// ---------------------------------------------------------------------------

describe('withPackRules: the built-in rules and the packs’', () => {
	const swornOffer: PackRuleDef = {
		id: 'sworn',
		on: 'change',
		owner: 'character',
		if: 'sworn',
		offer: 'x',
	};
	const twist: PackRuleDef = { id: 'twist', on: 'roll', if: 'strong & match', offer: 'x' };

	it('the built-in ones first, then each pack’s change rules; roll rules apart', () => {
		const r = withPackRules(CORE_RULES, [pack([swornOffer, twist]), pack([], { pack: 'other' })]);
		expect(r.change.map((x) => x.id)).toEqual([...CORE_RULES.map((x) => x.id), 'sample/sworn']);
		expect(r.change.at(-1)).toMatchObject({ owners: ['character'], keys: ['sworn'] });
		expect(r.roll.map((x) => x.id)).toEqual(['sample/twist']);
	});

	it('a rule a pack replaces is left out, a built-in one or a pack’s', () => {
		const r = withPackRules(CORE_RULES, [
			pack([swornOffer, twist]),
			pack([], { pack: 'other', supersedesRules: ['fight-ends', 'sample/twist'] }),
		]);
		expect(r.change.map((x) => x.id)).not.toContain('fight-ends');
		expect(r.change.map((x) => x.id)).toContain('sample/sworn');
		expect(r.roll).toEqual([]);
	});

	it('a rule whose `if` doesn’t parse never acts', () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const r = withPackRules([], [pack([{ ...swornOffer, if: 'sworn &' }])]);
		expect(r.change).toEqual([]);
	});

	it('a pack with no rules, only supersedesRules', () => {
		expect(withPackRules(CORE_RULES, [pack([], { rules: undefined })]).change).toHaveLength(
			CORE_RULES.length,
		);
	});
});

// ---------------------------------------------------------------------------
// Change rules
// ---------------------------------------------------------------------------

describe('a change rule', () => {
	const run = (
		def: PackRuleDef,
		p: ReturnType<typeof planned>,
		followUps = () => [] as never[],
	) => {
		const s = stores([p.owner]);
		const { change } = withPackRules([], [pack([def])]);
		applyChange(p, change, { ...context([]), followUps }, s.io);
		return s;
	};
	const low: PackRuleDef = {
		id: 'low',
		on: 'change',
		owner: 'character',
		if: 'health <= 1',
		title: '{name} is badly hurt',
		offer: '{name} ({character}){foe}: [Heal](/move heal)',
	};

	it('offers when its `if` goes from false to true: an entry, its links bound, names filled', () => {
		const s = run(low, planned(char('Kael', { health: 3 }), 'health', 1));
		expect(s.log[1]).toMatchObject({ title: 'Kael is badly hurt', bind: { charId: 'Kael' } });
		expect(s.log[1]!.html).toContain('Kael (Kael):');
		expect(s.log[1]!.html).toContain('data-cmd="/move heal"');
	});

	it('nothing while its `if` was already true, or isn’t after', () => {
		expect(run(low, planned(char('Kael', { health: 1 }), 'health', 0)).log).toHaveLength(1);
		expect(run(low, planned(char('Kael', { health: 5 }), 'health', 3)).log).toHaveLength(1);
	});

	it('a name with an owner reads nothing in a change rule', () => {
		const s = run(
			{ ...low, if: 'me.health <= 1' },
			planned(char('Kael', { health: 3 }), 'health', 1),
		);
		expect(s.log).toHaveLength(1);
	});

	it('titled with the pack’s name when it gives none; a foe’s name fills {foe}', () => {
		const vanquished: PackRuleDef = {
			id: 'down',
			on: 'change',
			owner: 'foe',
			if: 'vanquished',
			offer: '{foe} falls.',
		};
		const s = run(vanquished, planned(foe('Raider'), 'vanquished', 1));
		expect(s.log[1]).toMatchObject({ title: 'Sample', bind: { foeId: 'Raider' } });
		expect(s.log[1]!.html).toContain('Raider falls.');
	});

	it('`do`: its commands as follow-ups, through the rules, with its title as their reason', () => {
		const kael = char('Kael', { health: 3, momentum: 2 });
		const followUps = vi.fn(() => [follow(kael, 'momentum', 5)]);
		const s = run(
			{
				id: 'rally',
				on: 'change',
				owner: 'character',
				if: 'health <= 1',
				title: 'Rally',
				do: ['/momentum=5'],
			},
			planned(kael, 'health', 1),
			followUps as never,
		);
		expect(followUps).toHaveBeenCalledWith('/momentum=5', { charId: 'Kael' });
		expect(s.log[1]).toEqual({
			title: 'Kael — Momentum',
			html: '<div>Momentum: 2 → <strong>5</strong> (Rally)</div>',
		});
	});
});

// ---------------------------------------------------------------------------
// Roll rules
// ---------------------------------------------------------------------------

describe('a roll rule', () => {
	const kael = char('Kael', { health: 4 });
	const amber = foe('Amber Raider');
	amber.enc.foeId = 'yrt/amber';
	const facts = (over: Partial<RollFacts> = {}): RollFacts => ({
		moveId: 'move/strike',
		kind: 'action',
		hits1: false,
		hits2: false,
		match: false,
		roller: kael,
		foe: amber,
		foeExtras: { sample: { escalates: true } },
		bind: { charId: 'Kael', foeId: 'Amber Raider' },
		...over,
	});
	const holds = (cond: string, f = facts()) => {
		const { roll } = withPackRules([], [pack([{ id: 'r', on: 'roll', if: cond, offer: 'x' }])]);
		return rollResults(roll, f, context([kael])).entries.length === 1;
	};

	it('the outcome: a strong hit, a weak hit, a miss, a hit, a match', () => {
		const strong = facts({ hits1: true, hits2: true, match: true });
		const weak = facts({ hits1: true });
		expect([holds('strong', strong), holds('strong', weak)]).toEqual([true, false]);
		expect([holds('weak', weak), holds('weak', strong), holds('weak')]).toEqual([
			true,
			false,
			false,
		]);
		expect([holds('miss'), holds('miss', weak)]).toEqual([true, false]);
		expect([holds('hit', weak), holds('hit')]).toEqual([true, false]);
		expect([holds('match', strong), holds('match')]).toEqual([true, false]);
	});

	it('its kind and its move', () => {
		expect([holds('action'), holds('progress')]).toEqual([true, false]);
		expect(holds('progress', facts({ kind: 'progress' }))).toBe(true);
		expect([holds('move/strike'), holds('move/clash')]).toEqual([true, false]);
	});

	it('the roller’s values, by name or as me.; none without a roller', () => {
		expect([holds('health >= 4'), holds('me.health >= 4'), holds('health > 4')]).toEqual([
			true,
			true,
			false,
		]);
		expect(holds('health >= 4', facts({ roller: undefined }))).toBe(false);
	});

	it('foe.: its values, then the pack’s flags on it; none without one; another owner, none', () => {
		expect([holds('foe.harm == 1'), holds('foe.escalates'), holds('foe.escalatesDefense')]).toEqual(
			[true, true, false],
		);
		expect(holds('foe.escalates', facts({ foeExtras: undefined }))).toBe(false);
		// YRT's Ensnaring: a miss, or a weak Clash, against a foe that ensnares;
		// never on the Endure Harm roll that follows.
		const net = (over: Partial<RollFacts> = {}) =>
			facts({ foeExtras: { sample: { ensnares: true } }, ...over });
		const ens =
			'foe.ensnares & !move/endure-harm & !move/endure-stress & (miss | move/clash & weak)';
		expect([
			holds(ens, net()),
			holds(ens, net({ moveId: 'move/clash', hits1: true })),
			holds(ens, net({ hits1: true })),
			holds(ens, net({ moveId: 'move/endure-harm' })),
			holds(ens),
		]).toEqual([true, true, false, false, false]);
		// YRT's Haunting: the same rolls, against a foe that haunts.
		const voice = (over: Partial<RollFacts> = {}) =>
			facts({ foeExtras: { sample: { haunts: true } }, ...over });
		const haunt =
			'foe.haunts & !move/endure-harm & !move/endure-stress & (miss | move/clash & weak)';
		expect([
			holds(haunt, voice()),
			holds(haunt, voice({ moveId: 'move/clash', hits1: true })),
			holds(haunt, voice({ moveId: 'move/endure-stress' })),
			holds(haunt, net()),
		]).toEqual([true, true, false, false]);
		// `!` on a flag: YRT's shake-loose rule passes over a foe whose harm sticks.
		const sticks = facts({ foeExtras: { sample: { escalates: true, harmSticks: true } } });
		expect([
			holds('foe.escalates & !foe.harmSticks'),
			holds('foe.escalates & !foe.harmSticks', sticks),
		]).toEqual([true, false]);
		expect(holds('foe.progress', facts({ foe: undefined }))).toBe(false);
		expect(holds('vow.progress')).toBe(false);
	});

	it('what it makes: offers, names filled and bound; `do` follow-ups by rule, none if none', () => {
		const rules: PackRuleDef[] = [
			{
				id: 'esc',
				on: 'roll',
				if: 'miss & foe.escalates',
				title: '{foe}',
				offer: '{character} misses',
			},
			{ id: 'none', on: 'roll', if: 'strong', offer: 'never' },
			{ id: 'lose', on: 'roll', if: 'miss', do: ['/momentum--'] },
			{ id: 'nought', on: 'roll', if: 'miss', do: ['/xp++'] },
		];
		const { roll } = withPackRules([], [pack(rules)]);
		const ctx = {
			...context([kael]),
			followUps: (cmd: string) => (cmd === '/momentum--' ? [follow(kael, 'momentum', 1)] : []),
		};
		const done = rollResults(roll, facts(), ctx);
		expect(done.entries).toEqual([
			{
				title: 'Amber Raider',
				html: expect.stringContaining('Kael misses'),
				bind: { charId: 'Kael', foeId: 'Amber Raider' },
			},
		]);
		expect(done.then).toEqual([
			{ rule: 'sample/lose', followUps: [{ ...follow(kael, 'momentum', 1), why: '(Sample)' }] },
		]);
	});

	it('a name not known fills in as nothing', () => {
		const { roll } = withPackRules(
			[],
			[pack([{ id: 'r', on: 'roll', if: 'miss', offer: '[{foe}]' }])],
		);
		const done = rollResults(roll, facts({ foe: undefined }), context([kael]));
		expect(done.entries[0]!.html).toContain('[]');
	});
});

// ---------------------------------------------------------------------------
// The registry's values, as the readings use them
// ---------------------------------------------------------------------------

describe('readings of the registry’s values', () => {
	it('a list field (Touched) compares by its options’ order', () => {
		const touched = findValue(char('Kael', { fields: { touched: 'prime' } }), 'touched', cat)!;
		const r = specReading(touched);
		expect(r.value).toBe(1);
		expect(r.option!('second')).toBe(2);
	});
});

// ---------------------------------------------------------------------------
// YRT's Regeneration and Confusion, as its extension.json gives them
// ---------------------------------------------------------------------------

describe('YRT’s Regeneration and Confusion rules', () => {
	const yrt = JSON.parse(
		readFileSync(resolve(__dirname, '../../../../extensions/yrt/extension.json'), 'utf8'),
	) as { rules: PackRuleDef[] };
	const { roll } = withPackRules([], [{ pack: 'yrt', name: 'YRT', rules: yrt.rules }]);

	/** The `do` commands YRT's rules make of a miss (or a hit) by Kael against
	 *  a foe at `rank` with these flags. */
	function commands(rank: number, flags: Record<string, unknown>, hit = false): string[] {
		const kael = char('Kael');
		const f = foe('Tainted');
		f.enc.effectiveRank = rank as FoeEncounter['effectiveRank'];
		f.enc.ticks = 1;
		const cmds: string[] = [];
		const ctx = {
			...context([kael], [f]),
			followUps: (cmd: string) => (cmds.push(cmd), []),
		};
		rollResults(
			roll,
			{
				moveId: 'move/strike',
				kind: 'action',
				hits1: hit,
				hits2: hit,
				match: false,
				roller: kael,
				foe: f,
				foeExtras: { yrt: flags },
				bind: { charId: 'Kael', foeId: 'Tainted' },
			},
			ctx,
		);
		return cmds;
	}
	/** What a `do` command does to a value, from `from`. */
	function apply(cmd: string, s: ValueSpec, from: number) {
		const p = parseCommand(cmd);
		if (p.kind !== 'value' || !p.op) throw new Error(cmd);
		const r = planChange({ ...s, get: () => from }, p.op, p.operand ?? '');
		return r.ok ? r.to : r.message;
	}

	it('a miss against a foe that regenerates clears its rank’s ticks, never below 0', () => {
		for (const rank of [1, 2, 3, 4, 5]) {
			const cmds = commands(rank, { regenerates: true });
			expect(cmds).toEqual([`/foe.progress-=${regenerationTicks(rank)}t`]);
			const f = foe('Tainted');
			f.enc.effectiveRank = rank as FoeEncounter['effectiveRank'];
			const progress = findValue(f, 'progress', cat)!;
			expect(apply(cmds[0]!, progress, 10)).toBe(10 - regenerationTicks(rank));
			expect(apply(cmds[0]!, progress, 1)).toBe(0);
		}
		expect(commands(3, { regenerates: true }, true)).toEqual([]);
		expect(commands(3, {})).toEqual([]);
	});

	it('a miss against a foe that confuses puts its rank’s penalty on the roller’s next roll', () => {
		for (const rank of [1, 2, 3, 4, 5]) {
			const cmds = commands(rank, { confuses: true });
			expect(cmds).toHaveLength(1);
			expect(cmds[0]!.startsWith('/nextRoll')).toBe(true);
			const next = findValue(char('Kael'), 'nextRoll', cat)!;
			expect(apply(cmds[0]!, next, 0)).toBe(-confusionPenalty(rank));
		}
		expect(commands(4, { confuses: true }, true)).toEqual([]);
		expect(commands(4, { regenerates: true })).not.toContain('/nextRoll--');
	});
});
