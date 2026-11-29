// =============================================================================
// Iron Ledger — a change made on screen (docs/change-rules.md → Changes made
// on screen)
//
// A control's change (a ±, the sheet's, the Foes area's, an expedition's,
// the Moves dialog's, a burn's momentum reset) worked out as the command
// would: its owner found by id among the stores', its value by key, then the
// command's operators, so it's held to the same range and logged with the
// same line. Pure: commands/run.svelte.ts hands it the stores and makes the
// change it plans.
// =============================================================================

import type {
	Catalogue,
	CharacterOwner,
	ExpeditionOwner,
	FoeOwner,
	Owner,
	ValueSpec,
} from '#lib/commands/values.js';
import { findValue } from '#lib/commands/values.js';
import { appWritable, planChange, planSet } from '#lib/commands/change.js';
import { assetOwners, logTitle, ownerLabel, vowOwners } from '#lib/commands/resolve.js';
import type { Planned, Value } from './pipeline.js';

/** Whose value a control on screen changes. */
export type OwnerRef =
	| { kind: 'character'; id: string }
	| { kind: 'foe'; id: string }
	/** A journey, site or scene. */
	| { kind: 'expedition'; id: string }
	| { kind: 'vow'; charId: string; id: string }
	/** An asset of a character's, by its id (`companion/hawk`). */
	| { kind: 'asset'; charId: string; id: string };

/** A control's change: to a value, or by an amount (a track's in ticks). */
export type ScreenChange = { to: Value } | { by: number };

/** What a change on screen is looked up in. */
export interface Stores {
	characters: CharacterOwner[];
	foes: FoeOwner[];
	expeditions: ExpeditionOwner[];
	cat: Catalogue;
}

/** The owner a control names, as the stores hold it. */
export function findOwner(ref: OwnerRef, s: Stores): Owner | undefined {
	switch (ref.kind) {
		case 'character':
			return s.characters.find((c) => c.id === ref.id);
		case 'foe':
			return s.foes.find((f) => f.id === ref.id);
		case 'expedition':
			return s.expeditions.find((e) => e.id === ref.id);
		case 'vow': {
			const ch = s.characters.find((c) => c.id === ref.charId);
			return ch && vowOwners(ch).find((v) => v.id === ref.id);
		}
		case 'asset': {
			const ch = s.characters.find((c) => c.id === ref.charId);
			return ch && assetOwners(ch, s.cat).find((a) => a.id === ref.id);
		}
	}
}

/** An amount as the command writes it: a track's ticks as marks when they
 *  make whole marks, else boxes, else ticks ("+1 mark", "+1 box", "+3
 *  ticks"); a number as it is. */
export function amountText(spec: ValueSpec, n: number): string {
	if (spec.kind !== 'track') return String(n);
	const per = spec.ticksPerMark;
	if (per && n % per === 0) return String(n / per);
	if (n % 4 === 0) return `${n / 4}b`;
	return `${n}t`;
}

/**
 * The change a control asks for, planned for the change pipeline. A field
 * commands can't change (`writable: false`) a control can. Null when there's
 * nothing to change: no such owner or value, a change by 0, a value already
 * so, or one the value can't take (warned: a control asked for what its
 * value can't hold, a count say). `quiet`: its own line isn't logged (a
 * choice a control shows itself, a foe's Status).
 */
export function planScreenChange(
	ref: OwnerRef,
	key: string,
	change: ScreenChange,
	{ quiet = false }: { quiet?: boolean },
	s: Stores,
): Planned | null {
	const owner = findOwner(ref, s);
	const spec = owner && findValue(owner, key, s.cat);
	if (!owner || !spec) return null;
	if ('by' in change && change.by === 0) return null;
	// The sheet edits a field commands can't (`writable: false`, Touched).
	const as = appWritable(spec);
	const r =
		'to' in change
			? planSet(as, change.to)
			: planChange(as, change.by < 0 ? '-=' : '+=', amountText(spec, Math.abs(change.by)));
	if (!r.ok) {
		console.warn(`[changes] ${ownerLabel(owner)}: ${r.message}`);
		return null;
	}
	if (r.nothing) return null;
	return {
		owner,
		spec,
		from: r.from,
		to: r.to,
		wanted: r.wanted,
		title: logTitle(owner, spec),
		line: r.line,
		quiet,
	};
}
