/**
 * changesFixtures.ts — what the change-pipeline tests share: owners, a
 * catalogue with a few fields and assets, and stores that record what's
 * logged, saved and shared (changes.test.ts, changeRules.test.ts,
 * changeScreen.test.ts).
 */
import type { ChangeIO, Planned, Value } from '../../src/lib/changes/pipeline.js';
import type { RuleContext } from '../../src/lib/changes/rules.js';
import type { LinkBinding } from '../../src/lib/commands/links.js';
import {
	findValue,
	type AssetOwner,
	type Catalogue,
	type CharacterOwner,
	type ExpeditionOwner,
	type FoeOwner,
	type NpcOwner,
	type Owner,
	type VowOwner,
} from '../../src/lib/commands/values.js';
import { logTitle } from '../../src/lib/commands/resolve.js';
import type { ResolvedField } from '../../src/lib/characterFieldsCore.js';
import {
	DEFAULT_CHARACTER,
	type AssetDefinition,
	type CharacterData,
	type FoeEncounter,
	type Scene,
	type Site,
	type Vow,
} from '../../src/lib/types.js';

const opts = (...labels: string[]) => labels.map((l) => ({ id: l.toLowerCase(), label: l }));

export const field = (f: Partial<ResolvedField> & { id: string }): ResolvedField =>
	({
		label: f.id.charAt(0).toUpperCase() + f.id.slice(1),
		type: 'dropdown',
		default: '',
		source: 'x',
		options: [],
		...f,
	}) as ResolvedField;

/** Touched, its Animal (cleared when Touched hides it), an Oath for the
 *  party (cleared when Sworn goes off), and Sworn. */
export const FIELDS: ResolvedField[] = [
	// Read-only to commands, as YRT declares it; the sheet and rules set it.
	field({
		id: 'touched',
		options: opts('Pure', 'Prime', 'Second'),
		default: 'pure',
		writable: false,
	}),
	field({
		id: 'animal',
		options: opts('Lynx', 'Boar'),
		if: 'touched >= prime',
		clearWhenHidden: true,
	}),
	field({ id: 'sworn', type: 'switch', default: '0', scope: 'party' }),
	field({
		id: 'oath',
		options: opts('Iron', 'Silver'),
		if: 'sworn',
		clearWhenHidden: true,
		scope: 'party',
	}),
];

export const hawk = {
	id: 'companion/hawk',
	name: 'Hawk',
	category: 'Companion',
	abilities: [],
	customFields: [{ id: 'health', type: 'counter', label: 'Health', maxValue: 3, default: 3 }],
} as unknown as AssetDefinition;
/** A path with a health of its own, which isn't a companion's. */
export const shield = {
	...hawk,
	id: 'path/shield-bearer',
	name: 'Shield-Bearer',
	category: 'Path',
} as AssetDefinition;
/** An asset whose abilities follow Touched (one on Prime, two on Second)
 *  and the Animal (one with none), with Claws: 2, 4 while its second
 *  ability is marked (`counterMax`), and a pick a marked ability. */
export const varou = {
	id: 'touched/varou',
	name: 'Varou',
	category: 'Touched',
	abilities: [{}, { counterMax: { claws: 4 } }, {}],
	abilityMaxByField: { touched: { prime: 1, second: 2 }, animal: { '': 1 } },
	// A pick a marked ability: Howl, Prowl, Stalk.
	cantrips: [
		{ key: 'howl', name: 'Howl' },
		{ key: 'prowl', name: 'Prowl' },
		{ key: 'stalk', name: 'Stalk' },
	],
	cantripSlots: [1, 1, 1],
	customFields: [{ id: 'claws', type: 'counter', label: 'Claws', maxValue: 2, default: 2 }],
} as unknown as AssetDefinition;
const ASSETS = [hawk, shield, varou];

export const cat: Catalogue = {
	fields: FIELDS,
	globals: [],
	findAsset: (id) => ASSETS.find((a) => a.id === id),
	assets: ASSETS,
	// An Amber-touched foe (YRT) escalates: harm to 3, defense to 7.
	foe: (enc) => ({
		name: 'Raider',
		rank: 'Dangerous',
		ticksPerMark: 8,
		harm: 2,
		...(enc.foeId === 'yrt/amber' ? { escalates: { harm: 3, defense: 7 } } : {}),
	}),
};

export function char(id: string, data: Partial<CharacterData> = {}): CharacterOwner {
	return {
		kind: 'character',
		id,
		name: id,
		data: { ...structuredClone(DEFAULT_CHARACTER), ...data },
	};
}

export function foe(id: string, vanquished = false): FoeOwner {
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

/** A scene: a Dangerous one (8 ticks a mark) with its countdown. */
export function scene(id: string, over: Partial<Scene> = {}): ExpeditionOwner {
	const exp: Scene = {
		id,
		type: 'scene',
		name: id,
		objective: '',
		consequences: '',
		difficulty: 'dangerous',
		ticks: 0,
		countdownFilled: 0,
		notes: '',
		complete: false,
		...over,
	};
	return { kind: 'scene', id, name: id, exp };
}

/** An NPC, alive. */
export function npc(id: string): NpcOwner {
	return {
		kind: 'npc',
		id,
		name: id,
		npc: { id, name: id, role: '', goal: '', descriptor: '', notes: '' } as NpcOwner['npc'],
	};
}

/** A site: a Dangerous Ancient Barrow, with what was rolled on its tables. */
export function site(id: string, over: Partial<Site> = {}): ExpeditionOwner {
	const exp: Site = {
		id,
		type: 'site',
		name: id,
		objective: '',
		notes: '',
		theme: 'Ancient',
		domain: 'Barrow',
		difficulty: 'dangerous',
		ticks: 0,
		denizens: [],
		complete: false,
		...over,
	};
	return { kind: 'site', id, name: id, exp };
}

/** A vow of a character's, added to its vows. */
export function vowOf(ch: CharacterOwner, id = 'v1', over: Partial<Vow> = {}): VowOwner {
	const vow: Vow = {
		id,
		name: 'Avenge Bjorn',
		difficulty: 'dangerous',
		ticks: 0,
		threat: '',
		menace: 0,
		notes: '',
		status: 'active',
		...over,
	};
	ch.data.vows = [...(ch.data.vows ?? []), vow];
	return { kind: 'vow', id, name: vow.name, vow, character: ch };
}

/** An asset of a character's, with its custom values. */
export function assetOf(
	ch: CharacterOwner,
	def: AssetDefinition,
	customValues?: Record<string, string>,
): AssetOwner {
	const asset = { assetId: def.id, abilities: def.abilities.map(() => true), customValues };
	ch.data.assets = [...(ch.data.assets ?? []), asset];
	return { kind: 'asset', id: def.id, name: def.name, given: '', asset, def, character: ch };
}

/** The stores, as a test holds them: what's logged, saved and shared. The
 *  owners it holds are what a follow-up's owner is found among. */
export function stores(owners: Owner[]) {
	const log: { title: string; html: string; bind?: LinkBinding }[] = [];
	const saved: string[] = [];
	const party: Record<string, string>[] = [];
	const io: ChangeIO = {
		value(o, key) {
			const fresh = owners.find((x) => x.kind === o.kind && x.id === o.id) ?? o;
			const spec = findValue(fresh, key, cat);
			return spec ? { owner: fresh, spec } : undefined;
		},
		title: logTitle,
		log: (title, html, bind) => void log.push(bind ? { title, html, bind } : { title, html }),
		save: (o) => void saved.push(o.id),
		setPartySupply: (n) => void party.push({ supply: String(n) }),
		setPartyFields: (v) => void party.push(v),
	};
	return { io, log, saved, party };
}

/** A change to plan: the value, what it becomes, and a plain line. */
export function planned(owner: Owner, key: string, to: Value, wanted?: number): Planned {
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

export const follow = (owner: Owner, key: string, to: Value, why?: string) => ({
	owner,
	key,
	to,
	why,
});

/** What the built-in rules read, from these characters and foes (and
 *  these fields, for a test that declares its own). */
export function context(
	chars: CharacterOwner[],
	foes: FoeOwner[] = [],
	fields: ResolvedField[] = FIELDS,
): RuleContext {
	return {
		cat: { ...cat, fields },
		findField: (id) => fields.find((f) => f.id === id),
		characters: () => chars,
		foes: () => foes.map((f) => f.enc),
		followUps: () => [],
	};
}
