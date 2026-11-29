// =============================================================================
// Iron Ledger — a content pack's rules (docs/extensions.md → Rules)
//
// A pack declares rules in its extension.json. A change rule looks at an
// owner's values: when one changes and the rule's `if` goes from false to
// true, it acts. A roll rule acts after a roll whose `if` holds (it reads the
// outcome, the move, the roller's values and `foe.*`). A rule offers (a log
// entry, markdown with command links) or does (value commands made at once,
// through the rules, as follow-ups).
//
// Here a pack's change rules become the pipeline's rules, after the built-in
// ones, and its roll rules are run after a roll. Pure: the stores come in
// through RuleContext and RollFacts (commands/run.svelte.ts).
// =============================================================================

import { conditionTests, evaluateCondition } from '@ironledger/shared';
import type { CondNode, Reading, TestNode } from '@ironledger/shared';
import type { PackRuleDef } from '#lib/types.js';
import { parsedCondition } from '#lib/conditionCache.js';
import { renderRich } from '#lib/dsl.js';
import { valuesOf } from '#lib/commands/values.js';
import type {
	Catalogue,
	CharacterOwner,
	FoeOwner,
	Owner,
	OwnerKind,
	ValueSpec,
} from '#lib/commands/values.js';
import { ownerLabel } from '#lib/commands/resolve.js';
import type { LinkBinding } from '#lib/commands/links.js';
import { characterOf, type FollowUp, type Rule, type RuleEntry } from './pipeline.js';
import type { RuleContext } from './rules.js';

/** One enabled pack's rules, as its extension.json declares them. */
export interface PackRuleSource {
	pack: string;
	/** Its name: an offer's title when the rule gives none. */
	name: string;
	rules?: PackRuleDef[];
	supersedesRules?: string[];
}

/** A pack's roll rule, ready to run after a roll. */
export interface RollRule {
	id: string;
	pack: string;
	name: string;
	def: PackRuleDef;
	node: CondNode;
}

/** What a roll rule reads of a roll. */
export interface RollFacts {
	moveId: string;
	kind: 'action' | 'progress';
	hits1: boolean;
	hits2: boolean;
	match: boolean;
	/** Who rolled. */
	roller?: CharacterOwner;
	/** The foe in the fight, and its definition's flags, by pack (`extras`). */
	foe?: FoeOwner;
	foeExtras?: Record<string, unknown>;
	/** What an offer's links, and a `do`'s commands, are bound to. */
	bind: LinkBinding;
}

/** The rules a set of packs adds and replaces. */
export interface PackRules {
	/** The built-in rules still running, then the packs' change rules. */
	change: Rule<RuleContext>[];
	roll: RollRule[];
}

/** A name that reads nothing: false alone, failing every comparison but
 *  `!=`. */
const NONE: Reading = { kind: 'exists', value: 0 };

/** A value as a condition reads it (`v`: what it reads instead of its own). */
export function specReading(spec: ValueSpec, v: number | string = spec.get()): Reading {
	switch (spec.kind) {
		case 'number':
			return { kind: 'number', value: Number(v) };
		case 'bool':
			return { kind: 'bool', value: Number(v) > 0 ? 1 : 0 };
		case 'track':
			return { kind: 'track', value: Number(v), ticksPerMark: spec.ticksPerMark ?? 1 };
		case 'list': {
			const opts = spec.options ?? [];
			const at = (word: string) => {
				const w = word.toLowerCase();
				return opts.findIndex((o) => o.id.toLowerCase() === w || o.label.toLowerCase() === w);
			};
			// A custom value (typed, not an option) is chosen but has no place
			// in the options' order: it reads past the last one.
			const value = String(v) === '' ? -1 : at(String(v));
			return {
				kind: 'list',
				value: value < 0 && String(v) !== '' ? opts.length : value,
				option: at,
			};
		}
		default:
			return { kind: 'text', value: String(v).length };
	}
}

/** An owner's values as a condition reads them, by name; `was`: one value
 *  as it was before the change. A name that isn't one reads nothing. */
export function ownerReading(
	owner: Owner,
	cat: Catalogue,
	was?: { key: string; value: number | string },
): (name: string) => Reading {
	const specs = valuesOf(owner, cat);
	return (name) => {
		const n = name.toLowerCase();
		const spec = specs.find((s) => s.key.toLowerCase() === n);
		if (!spec) return NONE;
		return was && spec.key === was.key ? specReading(spec, was.value) : specReading(spec);
	};
}

/** What a rule's links and commands are bound to, for an owner. */
export function ownerBinding(owner: Owner): LinkBinding {
	switch (owner.kind) {
		case 'character':
			return { charId: owner.id };
		case 'foe':
			return { foeId: owner.id };
		case 'vow':
			return { charId: owner.character.id, vowId: owner.id };
		case 'asset':
			return {
				charId: owner.character.id,
				selfId: owner.id,
				...(owner.def?.category === 'Companion' ? { companionId: owner.id } : {}),
			};
		case 'npc':
			return {};
		default:
			return { expId: owner.id };
	}
}

/** What `{character}`, `{foe}` and `{name}` fill in as. */
interface Names {
	character?: string;
	foe?: string;
	name?: string;
}

/** A rule's text with its names filled in (a name not known, as nothing). */
function fill(text: string, names: Names): string {
	return text.replace(/\{(character|foe|name)\}/g, (_m, k: keyof Names) => names[k] ?? '');
}

/** What a rule does once its `if` holds: an offer (a log entry, its links
 *  bound), or its `do` commands as follow-ups, the title as their reason. */
function act(
	pack: { name: string },
	def: PackRuleDef,
	bind: LinkBinding,
	names: Names,
	ctx: RuleContext,
): { entries?: RuleEntry[]; then?: FollowUp[] } {
	const title = fill(def.title ?? pack.name, names);
	if (def.do)
		return {
			then: def.do
				.flatMap((cmd) => ctx.followUps(cmd, bind))
				.map((f) => ({ ...f, why: `(${title})` })),
		};
	// A rule without `do` has an `offer` (the build checks every rule).
	return { entries: [{ title, html: renderRich(fill(def.offer as string, names)), bind }] };
}

/** A pack's change rule as the pipeline runs it: it looks at the values its
 *  `if` names, of its owner, and acts when the `if` was false before the
 *  change and is true after it. */
function changeRule(src: PackRuleSource, def: PackRuleDef, node: CondNode): Rule<RuleContext> {
	const read =
		(byName: (name: string) => Reading) =>
		(t: TestNode): Reading =>
			t.owner ? NONE : byName(t.name);
	return {
		id: `${src.pack}/${def.id}`,
		owners: [def.owner as OwnerKind],
		keys: [...new Set(conditionTests(node).map((t) => t.name))],
		apply(c, ctx) {
			const was = { key: c.spec.key, value: c.from };
			if (evaluateCondition(node, read(ownerReading(c.owner, ctx.cat, was)))) return;
			if (!evaluateCondition(node, read(ownerReading(c.owner, ctx.cat)))) return;
			const names = {
				name: ownerLabel(c.owner),
				character: characterOf(c.owner)?.name,
				foe: c.owner.kind === 'foe' ? c.owner.name : undefined,
			};
			return act(src, def, ownerBinding(c.owner), names, ctx);
		},
	};
}

/**
 * The rules with the enabled packs' (in pack order): the built-in rules but
 * those a pack replaces (`supersedesRules`), then each pack's change rules;
 * and the packs' roll rules. A rule another pack replaces is left out too.
 */
export function withPackRules(
	core: readonly Rule<RuleContext>[],
	sources: readonly PackRuleSource[],
): PackRules {
	const superseded = new Set(sources.flatMap((s) => s.supersedesRules ?? []));
	const change: Rule<RuleContext>[] = core.filter((r) => !superseded.has(r.id));
	const roll: RollRule[] = [];
	for (const src of sources)
		for (const def of src.rules ?? []) {
			const id = `${src.pack}/${def.id}`;
			// The build checks every `if`; one that doesn't parse never acts.
			const node = parsedCondition(def.if);
			if (superseded.has(id) || !node) continue;
			if (def.on === 'change') change.push(changeRule(src, def, node));
			else roll.push({ id, pack: src.pack, name: src.name, def, node });
		}
	return { change, roll };
}

/** The roll's own names: its outcome, a match, its kind, its move. */
function rollName(name: string, f: RollFacts): boolean | undefined {
	const strong = f.hits1 && f.hits2;
	const miss = !f.hits1 && !f.hits2;
	switch (name) {
		case 'strong':
			return strong;
		case 'weak':
			return !strong && !miss;
		case 'miss':
			return miss;
		case 'hit':
			return !miss;
		case 'match':
			return f.match;
		case 'action':
		case 'progress':
			return f.kind === name;
	}
	return name.startsWith('move/') ? f.moveId === name : undefined;
}

/** What a roll rule's `if` reads: the roll's names, then the roller's
 *  values (or `me.`); `foe.` the foe in the fight's values, then the flags
 *  its definition carries for the rule's pack (YRT's `escalates`). */
function rollReading(r: RollRule, f: RollFacts, cat: Catalogue): (t: TestNode) => Reading {
	const me = f.roller ? ownerReading(f.roller, cat) : () => NONE;
	const foe = f.foe ? ownerReading(f.foe, cat) : undefined;
	const flags = f.foeExtras?.[r.pack] as Record<string, unknown> | undefined;
	return (t) => {
		if (t.owner === 'foe') {
			if (!foe) return NONE;
			const v = foe(t.name);
			return v !== NONE ? v : { kind: 'bool', value: flags?.[t.name] ? 1 : 0 };
		}
		if (t.owner === 'me') return me(t.name);
		if (t.owner) return NONE;
		const b = rollName(t.name, f);
		return b === undefined ? me(t.name) : { kind: 'bool', value: b ? 1 : 0 };
	};
}

/** What the roll rules make of a roll: their offers, and each one's
 *  follow-ups (made through the rules by the caller). */
export function rollResults(
	rules: readonly RollRule[],
	f: RollFacts,
	ctx: RuleContext,
): { entries: RuleEntry[]; then: { rule: string; followUps: FollowUp[] }[] } {
	const entries: RuleEntry[] = [];
	const then: { rule: string; followUps: FollowUp[] }[] = [];
	const names = { character: f.roller?.name, foe: f.foe?.name };
	for (const r of rules) {
		if (!evaluateCondition(r.node, rollReading(r, f, ctx.cat))) continue;
		const done = act(r, r.def, f.bind, names, ctx);
		entries.push(...(done.entries ?? []));
		if (done.then?.length) then.push({ rule: r.id, followUps: done.then });
	}
	return { entries, then };
}
