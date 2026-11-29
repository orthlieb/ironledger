/**
 * changes.test.ts — the change pipeline (#lib/changes/pipeline.ts) and the
 * built-in rules (#lib/changes/rules.ts): docs/change-rules.md.
 */
import { describe, it, expect, vi } from 'vitest';
import {
	applyChange,
	MAX_DEPTH,
	ruleCycle,
	type ChangeIO,
	type Planned,
	type Rule,
	type Value,
} from '../../src/lib/changes/pipeline.js';
import { CORE_RULES, type RuleContext } from '../../src/lib/changes/rules.js';
import { planSet } from '../../src/lib/commands/change.js';
import {
	findValue,
	type Catalogue,
	type CharacterOwner,
	type FoeOwner,
	type Owner,
	type ValueSpec,
	type VowOwner,
} from '../../src/lib/commands/values.js';
import { logTitle } from '../../src/lib/commands/resolve.js';
import { DEFAULT_CHARACTER, type CharacterData, type FoeEncounter } from '../../src/lib/types.js';

const cat: Catalogue = {
	fields: [],
	globals: [],
	findAsset: () => undefined,
	foe: () => ({ name: 'Raider', rank: 'Dangerous', ticksPerMark: 8, harm: 2 }),
};

function char(id: string, data: Partial<CharacterData> = {}): CharacterOwner {
	return {
		kind: 'character',
		id,
		name: id,
		data: { ...structuredClone(DEFAULT_CHARACTER), ...data },
	};
}

function foe(id: string, vanquished = false): FoeOwner {
	const enc: FoeEncounter = {
		id,
		foeId: 'ironsworn/raider',
		quantity: 'solo',
		effectiveRank: 2,
		ticks: 0,
		notes: '',
		customName: id,
		vanquished,
	};
	return { kind: 'foe', id, name: id, enc };
}

/** The stores, as a test holds them: what's logged, saved and shared. */
function stores(owners: Owner[]) {
	const log: { title: string; html: string }[] = [];
	const saved: string[] = [];
	const party: Record<string, string>[] = [];
	const io: ChangeIO = {
		value(o, key) {
			const fresh = owners.find((x) => x.kind === o.kind && x.id === o.id) ?? o;
			const spec = findValue(fresh, key, cat);
			return spec ? { owner: fresh, spec } : undefined;
		},
		title: logTitle,
		log: (title, html) => void log.push({ title, html }),
		save: (o) => void saved.push(o.id),
		setPartySupply: (n) => void party.push({ supply: String(n) }),
		setPartyFields: (v) => void party.push(v),
	};
	return { io, log, saved, party };
}

/** A change to plan: the value, what it becomes, and the sheet's line. */
function planned(owner: Owner, key: string, to: Value, wanted?: number): Planned {
	const spec = findValue(owner, key, cat)!;
	const from = spec.get();
	return {
		owner,
		spec,
		from,
		to,
		wanted,
		title: logTitle(owner, spec),
		line: `<div>${spec.label}: ${from} → <strong>${to}</strong></div>`,
	};
}

const follow = (owner: Owner, key: string, to: Value, why?: string) => ({ owner, key, to, why });

// ---------------------------------------------------------------------------
// The pipeline
// ---------------------------------------------------------------------------

describe('applyChange', () => {
	it('writes the change, logs it with the rules’ notes, and saves it', () => {
		const kael = char('Kael', { health: 5 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{ id: 'note', keys: ['health'], apply: () => ({ notes: ['hurt'] }) },
		];
		applyChange(planned(kael, 'health', 3), rules, null, s.io);
		expect(kael.data.health).toBe(3);
		expect(s.log).toEqual([
			{ title: 'Kael — Health', html: '<div>Health: 5 → <strong>3</strong>; hurt</div>' },
		]);
		expect(s.saved).toEqual(['Kael']);
	});

	it('runs follow-ups through the rules, depth first, after the rule’s entries', () => {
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

	it('changes each value once per change: a cycle of follow-ups stops', () => {
		const kael = char('Kael', { health: 5, spirit: 5 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{ id: 'x', keys: ['health'], apply: () => ({ then: [follow(kael, 'spirit', 4)] }) },
			{ id: 'y', keys: ['spirit'], apply: () => ({ then: [follow(kael, 'health', 2)] }) },
		];
		applyChange(planned(kael, 'health', 4), rules, null, s.io);
		expect(s.log.map((e) => e.title)).toEqual(['Kael — Health', 'Kael — Spirit']);
		expect([kael.data.health, kael.data.spirit]).toEqual([4, 4]);
	});

	it('stops a chain of follow-ups at MAX_DEPTH', () => {
		const keys = ['momentum', 'health', 'spirit', 'xp', 'edge', 'heart', 'iron', 'shadow', 'wits'];
		keys.push('bonds', 'failures');
		const kael = char('Kael');
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{
				id: 'chain',
				apply: (c) => {
					const next = keys[keys.indexOf(c.spec.key) + 1];
					return next ? { then: [follow(kael, next, 7)] } : undefined;
				},
			},
		];
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		applyChange(planned(kael, 'momentum', 7), rules, null, s.io);
		expect(s.log).toHaveLength(MAX_DEPTH + 1);
		expect(warn).toHaveBeenCalledOnce();
		warn.mockRestore();
	});

	it('logs a follow-up as the command setting it would, then why', () => {
		const kael = char('Kael', { momentum: 5 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{
				id: 'a',
				keys: ['wounded'],
				apply: () => ({ then: [follow(kael, 'momentum', 4, '(why)')] }),
			},
		];
		applyChange(planned(kael, 'wounded', 1), rules, null, s.io);
		expect(s.log[1]).toEqual({
			title: 'Kael — Momentum',
			html: '<div>Momentum: 5 → <strong>4</strong> (why)</div>',
		});
	});

	it('quiet: its own line isn’t logged, what follows from it is', () => {
		const kael = char('Kael', { momentum: 5 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{
				id: 'a',
				keys: ['wounded'],
				apply: () => ({
					entries: [{ title: 'Offer', html: '' }],
					then: [follow(kael, 'momentum', 4)],
				}),
			},
		];
		applyChange({ ...planned(kael, 'wounded', 1), quiet: true }, rules, null, s.io);
		expect(s.log.map((e) => e.title)).toEqual(['Offer', 'Kael — Momentum']);
		expect(kael.data.wounded).toBe(true);
		expect(s.saved).toEqual(['Kael', 'Kael']);
	});

	it('quiet, with a rule’s note on its line: the line is logged', () => {
		const kael = char('Kael', { health: 5 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{ id: 'note', keys: ['health'], apply: () => ({ notes: ['hurt'] }) },
		];
		applyChange({ ...planned(kael, 'health', 3), quiet: true }, rules, null, s.io);
		expect(s.log).toEqual([
			{ title: 'Kael — Health', html: '<div>Health: 5 → <strong>3</strong>; hurt</div>' },
		]);
	});

	it('shares a party value with every character, and skips a follow-up already so', () => {
		const kael = char('Kael', { supply: 5, momentum: 2 });
		const s = stores([kael]);
		const rules: Rule<null>[] = [
			{ id: 'same', keys: ['supply'], apply: () => ({ then: [follow(kael, 'momentum', 2)] }) },
		];
		applyChange(planned(kael, 'supply', 3), rules, null, s.io);
		expect(s.party).toEqual([{ supply: '3' }]);
		// The party's value is every character's, saved as it's shared.
		expect(s.saved).toEqual([]);
		expect(s.log).toHaveLength(1);
	});
});

describe('ruleCycle', () => {
	it('finds a cycle among follow-ups', () => {
		const apply = () => undefined;
		expect(
			ruleCycle([
				{ id: 'x', keys: ['health'], writes: ['spirit'], apply },
				{ id: 'y', keys: ['spirit'], writes: ['health'], apply },
			]),
		).toEqual(['x', 'y', 'x']);
		// A rule that looks at every key and writes one reaches itself.
		expect(ruleCycle([{ id: 'any', writes: ['momentum'], apply }])).toEqual(['any', 'any']);
	});

	it('finds none in the built-in rules', () => {
		expect(ruleCycle(CORE_RULES)).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// The built-in rules
// ---------------------------------------------------------------------------

function context(chars: CharacterOwner[], foes: FoeOwner[]): RuleContext {
	return {
		cat,
		findField: () => undefined,
		characters: () => chars,
		foes: () => foes.map((f) => f.enc),
	};
}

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
		const s = stores([astrid, bjorn, bryn, one, two]);
		const ctx = context([astrid, bjorn, bryn], [one, two]);
		applyChange(planned(two, 'vanquished', 1), CORE_RULES, ctx, s.io);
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
		const s = stores([astrid, one, two]);
		applyChange(planned(one, 'vanquished', 1), CORE_RULES, context([astrid], [one, two]), s.io);
		expect(s.log).toHaveLength(1);
		expect(astrid.data.initiative).toBe(1);
	});
});

describe('debility-caps-momentum', () => {
	it('a debility marked brings momentum down to its new top, in its own entry', () => {
		const kael = char('Kael', { momentum: 10 });
		const s = stores([kael]);
		applyChange(planned(kael, 'wounded', 1), CORE_RULES, context([kael], []), s.io);
		expect(s.log).toEqual([
			{ title: 'Kael — Wounded', html: '<div>Wounded: 0 → <strong>1</strong></div>' },
			{ title: 'Kael — Momentum', html: '<div>Momentum: 10 → <strong>9</strong> (max 9)</div>' },
		]);
		expect(kael.data.momentum).toBe(9);
	});

	it('momentum already under it: nothing more', () => {
		const kael = char('Kael', { momentum: 4 });
		const s = stores([kael]);
		applyChange(planned(kael, 'shaken', 1), CORE_RULES, context([kael], []), s.io);
		expect(s.log).toHaveLength(1);
	});
});

describe('resource-floors', () => {
	it('health taken past 0 offers the rest off momentum', () => {
		const kael = char('Kael', { health: 1 });
		const s = stores([kael]);
		applyChange(planned(kael, 'health', 0, -2), CORE_RULES, context([kael], []), s.io);
		expect(s.log.map((e) => e.title)).toEqual(['Kael — Health', 'Health: Zero']);
		expect(s.log[1]!.html).toContain('data-cmd="/momentum-=2"');
	});

	it('health already at 0 and taken further offers Face Death', () => {
		const kael = char('Kael', { health: 0 });
		const s = stores([kael]);
		applyChange(planned(kael, 'health', 0, -1), CORE_RULES, context([kael], []), s.io);
		expect(s.log.map((e) => e.title)).toEqual(['Kael — Health', 'Health: Zero', 'Face Death']);
	});
});

describe('forsaken-vow', () => {
	it('a vow forsaken writes Endure Stress at its rank', () => {
		const kael = char('Kael');
		const vow = {
			id: 'v1',
			name: 'Avenge Bjorn',
			difficulty: 'dangerous' as const,
			ticks: 0,
			threat: '',
			menace: 0,
			status: 'active' as const,
		};
		kael.data.vows = [vow];
		const owner: VowOwner = { kind: 'vow', id: 'v1', name: vow.name, vow, character: kael };
		const s = stores([kael]);
		applyChange(planned(owner, 'status', 'forsaken'), CORE_RULES, context([kael], []), s.io);
		expect(s.log.map((e) => e.title)).toEqual(['Kael — Avenge Bjorn', 'Kael — Vow']);
		expect(s.log[1]!.html).toContain('Forsook the iron vow <strong>Avenge Bjorn</strong>');
	});
});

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
