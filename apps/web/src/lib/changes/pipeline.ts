// =============================================================================
// Iron Ledger — the change pipeline (docs/change-rules.md)
//
// One change to one value: write it, run the rules, log it, save it, share a
// party value, then the entries and further changes the rules asked for.
// A further change ("follow-up") goes through the rules too, depth first,
// so a chain follows itself; each value changes once per change a person
// makes, and a chain stops at MAX_DEPTH. A rule that waits on a person
// writes an offer, a log entry with links, which ends its branch.
//
// Pure: the stores come in through ChangeIO (commands/run.svelte.ts).
// =============================================================================

import type { CharacterOwner, Owner, OwnerKind, ValueSpec } from '#lib/commands/values.js';
import type { LinkBinding } from '#lib/commands/links.js';
import { appWritable, planSet } from '#lib/commands/change.js';
import { escHtml } from '#lib/markdown.js';

export type Value = number | string;

/** A change to make: the owner and value, what it becomes, and its log. */
export interface Planned {
	owner: Owner;
	spec: ValueSpec;
	from: Value;
	to: Value;
	/** What was asked when the range cut it (health 1 − 3 asks −2). */
	wanted?: number;
	title: string;
	line: string;
}

/** A change, written: what the rules see. */
export interface Change extends Planned {
	/** The character's fields before it (a character's change). */
	fieldsBefore?: Record<string, string>;
	/** The rule that made it (a follow-up); absent, a person did. */
	rule?: string;
}

/** A log entry a rule writes after the change's own, its links bound to it. */
export interface RuleEntry {
	title: string;
	html: string;
	bind?: LinkBinding;
}

/** A change a rule makes itself, logged as its own entry: its line as the
 *  command setting it writes it, then why. */
export interface FollowUp {
	owner: Owner;
	key: string;
	to: Value;
	/** After its line: "(max 9)", "(the fight is over)". */
	why?: string;
}

export interface RuleResult {
	/** Text for the change's own log line: "; cleared Animal (was Boar)". */
	notes?: string[];
	/** Party fields every character takes (one the change cleared). */
	party?: Record<string, string>;
	/** It changed the owner's own data too: saved when the change was the party's. */
	changedOwn?: boolean;
	/** Entries after the change's own: offers, their links to click. */
	entries?: RuleEntry[];
	/** Changes it makes itself, through the rules in turn. */
	then?: FollowUp[];
}

export interface Rule<Ctx> {
	id: string;
	/** The changes it looks at, by owner kind and value key (absent: any). */
	owners?: readonly OwnerKind[];
	keys?: readonly string[];
	/** The keys its follow-ups write, for the cycle check (ruleCycle). */
	writes?: readonly string[];
	/** What follows from one change. It may tidy the owner's own data in
	 *  place when the result belongs on the change's line (a hidden field
	 *  cleared); anything else is an entry or a follow-up. */
	apply(c: Change, ctx: Ctx): RuleResult | void;
}

/** What the pipeline needs from the stores. */
export interface ChangeIO {
	/** A follow-up's owner as the stores hold it now, and its value. */
	value(owner: Owner, key: string): { owner: Owner; spec: ValueSpec } | undefined;
	title(owner: Owner, spec: ValueSpec): string;
	log(title: string, html: string, bind?: LinkBinding): void;
	save(owner: Owner): void;
	setPartySupply(n: number): void;
	setPartyFields(values: Record<string, string>): void;
}

/** How deep a chain of follow-ups goes before it stops. */
export const MAX_DEPTH = 8;

/** The character a value belongs to, if it's a character's. */
export function characterOf(owner: Owner): CharacterOwner | undefined {
	if (owner.kind === 'character') return owner;
	if (owner.kind === 'vow' || owner.kind === 'asset') return owner.character;
	return undefined;
}

/** One value of one owner, as the once-per-change guard knows it. */
function valueId(owner: Owner, key: string): string {
	const ch = owner.kind === 'vow' || owner.kind === 'asset' ? `${owner.character.id}/` : '';
	return `${owner.kind}:${ch}${owner.id}:${key}`;
}

function matches<Ctx>(r: Rule<Ctx>, c: Change): boolean {
	return (!r.owners || r.owners.includes(c.owner.kind)) && (!r.keys || r.keys.includes(c.spec.key));
}

interface Run<Ctx> {
	rules: readonly Rule<Ctx>[];
	ctx: Ctx;
	io: ChangeIO;
	seen: Set<string>;
}

/** Make a change a person asked for, and everything that follows from it. */
export function applyChange<Ctx>(
	p: Planned,
	rules: readonly Rule<Ctx>[],
	ctx: Ctx,
	io: ChangeIO,
): void {
	const run: Run<Ctx> = { rules, ctx, io, seen: new Set([valueId(p.owner, p.spec.key)]) };
	write(p, undefined, run, 0);
}

/** Make the changes a rule asks for when no value a person changed set it
 *  off (an asset's abilities changed in its dialog): each through the
 *  rules, logged and saved, as any follow-up is. */
export function applyFollowUps<Ctx>(
	then: readonly FollowUp[],
	rule: string,
	rules: readonly Rule<Ctx>[],
	ctx: Ctx,
	io: ChangeIO,
): void {
	const run: Run<Ctx> = { rules, ctx, io, seen: new Set() };
	for (const f of then) follow(f, rule, run, 1);
}

function write<Ctx>(p: Planned, rule: string | undefined, run: Run<Ctx>, depth: number): void {
	const { io } = run;
	const fields = characterOf(p.owner)?.data.fields;
	const change: Change = { ...p, fieldsBefore: fields ? { ...fields } : undefined, rule };
	p.spec.set(p.to);
	const results = run.rules
		.filter((r) => matches(r, change))
		.map((r) => ({ id: r.id, ...(r.apply(change, run.ctx) ?? {}) }));

	const notes = results.flatMap((r) => r.notes ?? []);
	io.log(p.title, notes.length ? after(p.line, `; ${notes.join('; ')}`) : p.line);

	const party: Record<string, string> = Object.assign({}, ...results.map((r) => r.party ?? {}));
	if (p.spec.party) {
		if (p.spec.key === 'supply') io.setPartySupply(Number(p.to));
		else io.setPartyFields({ [p.spec.key]: String(p.to), ...party });
		// A party value that changed this character's own data too.
		if (results.some((r) => r.changedOwn)) io.save(p.owner);
	} else {
		io.save(p.owner);
		if (Object.keys(party).length) io.setPartyFields(party);
	}

	for (const r of results) {
		for (const e of r.entries ?? []) io.log(e.title, e.html, e.bind);
		for (const f of r.then ?? []) follow(f, r.id, run, depth + 1);
	}
}

function follow<Ctx>(f: FollowUp, rule: string, run: Run<Ctx>, depth: number): void {
	if (depth > MAX_DEPTH) {
		console.warn(`[changes] ${rule}: a chain of changes stopped at depth ${MAX_DEPTH}`);
		return;
	}
	const found = run.io.value(f.owner, f.key);
	if (!found) return;
	const id = valueId(found.owner, f.key);
	if (run.seen.has(id)) return;
	run.seen.add(id);
	// A rule may set a field commands can't (`writable: false`).
	const r = planSet(appWritable(found.spec), f.to);
	if (!r.ok) {
		console.warn(`[changes] ${rule}: ${r.message}`);
		return;
	}
	// Already so: nothing to change.
	if (r.nothing) return;
	write(
		{
			owner: found.owner,
			spec: found.spec,
			from: r.from,
			to: r.to,
			title: run.io.title(found.owner, found.spec),
			line: f.why ? after(r.line, ` ${f.why}`) : r.line,
		},
		rule,
		run,
		depth,
	);
}

/** A log line with text added at its end, inside its div if it has one. */
function after(line: string, text: string): string {
	const t = escHtml(text);
	return line.endsWith('</div>') ? `${line.slice(0, -'</div>'.length)}${t}</div>` : line + t;
}

/**
 * A cycle among rules' follow-ups, as the rule ids around it, or null. A
 * rule's follow-ups reach every rule that looks at a key it writes (one
 * that looks at any key, too). An offer isn't a follow-up: a cycle through
 * one waits on a person, so it can't spin.
 */
export function ruleCycle<Ctx>(rules: readonly Rule<Ctx>[]): string[] | null {
	const next = (r: Rule<Ctx>) =>
		rules.filter((s) => (r.writes ?? []).some((k) => !s.keys || s.keys.includes(k)));
	const state = new Map<string, 'open' | 'done'>();
	const path: string[] = [];
	const visit = (r: Rule<Ctx>): string[] | null => {
		if (state.get(r.id) === 'done') return null;
		if (state.get(r.id) === 'open') return [...path.slice(path.indexOf(r.id)), r.id];
		state.set(r.id, 'open');
		path.push(r.id);
		for (const s of next(r)) {
			const found = visit(s);
			if (found) return found;
		}
		path.pop();
		state.set(r.id, 'done');
		return null;
	};
	for (const r of rules) {
		const found = visit(r);
		if (found) return found;
	}
	return null;
}
