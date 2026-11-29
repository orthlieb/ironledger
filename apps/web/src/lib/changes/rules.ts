// =============================================================================
// Iron Ledger — the built-in rules (docs/change-rules.md)
//
// What follows from a change, in the order they run: a hidden field
// cleared, a debility lowering momentum's top, a resource's floor, the end
// of a fight, a forsaken vow's Endure Stress, a companion's leftover harm.
// Pure: what a rule reads of the stores comes in through RuleContext.
// =============================================================================

import type { AssetOwner, Catalogue, CharacterOwner, VowOwner } from '#lib/commands/values.js';
import { DEBILITIES } from '#lib/commands/values.js';
import { ownerLabel } from '#lib/commands/resolve.js';
import {
	clearedFieldNotes,
	clearHiddenFields,
	type ResolvedField,
} from '#lib/characterFieldsCore.js';
import { capAbilitiesForField, maxMomentum } from '#lib/character.js';
import {
	COMPANION_HEALTH_OVERFLOW,
	FLOOR_OVERFLOW_RULES,
	FLOOR_RULES,
	OVERFLOW_RULES,
} from '#lib/cascadeRules.js';
import { forsakeVowHtml } from '#lib/vows.js';
import type { FollowUp, Rule, RuleEntry, Value } from './pipeline.js';

/** What the rules read of the stores. */
export interface RuleContext {
	cat: Catalogue;
	/** A declared field by id, its pack on or not. */
	findField(id: string): ResolvedField | undefined;
	characters(): CharacterOwner[];
	foes(): readonly { vanquished: boolean }[];
}

type CoreRule = Rule<RuleContext>;

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------

/** A field change: the `clearWhenHidden` fields it hides or shows are
 *  cleared (chains too), and assets' abilities held to the new value. On
 *  the change's own line: "Touched: Prime → Pure; cleared Animal (was Lynx)". */
const hiddenFields: CoreRule = {
	id: 'hidden-fields',
	owners: ['character'],
	apply(c, ctx) {
		const field = ctx.cat.fields.find((f) => f.id === c.spec.key);
		if (!field) return;
		const ch = c.owner as CharacterOwner;
		const { values, cleared } = clearHiddenFields(
			ctx.cat.fields,
			c.fieldsBefore,
			ch.data.fields ?? {},
			ctx.findField,
		);
		ch.data.fields = values;
		const find = ctx.cat.findAsset;
		return {
			notes: [
				...clearedFieldNotes(cleared),
				...capAbilitiesForField(ch.data, field.id, String(c.to), find),
				...cleared.flatMap((x) => capAbilitiesForField(ch.data, x.field.id, x.field.default, find)),
			],
			party: Object.fromEntries(
				cleared.filter((x) => x.field.scope === 'party').map((x) => [x.field.id, x.field.default]),
			),
			changedOwn: cleared.some((x) => x.field.scope !== 'party'),
		};
	},
};

// ---------------------------------------------------------------------------
// Momentum, health, spirit, supply
// ---------------------------------------------------------------------------

/** Marking a debility lowers momentum's top: momentum above it comes down. */
const debilityCapsMomentum: CoreRule = {
	id: 'debility-caps-momentum',
	owners: ['character'],
	keys: DEBILITIES,
	writes: ['momentum'],
	apply(c) {
		if (typeof c.to !== 'number' || !(c.to > 0) || Number(c.from) !== 0) return;
		const ch = c.owner as CharacterOwner;
		const top = maxMomentum(ch.data);
		if (ch.data.momentum <= top) return;
		return {
			then: [
				{
					owner: ch,
					key: 'momentum',
					to: top,
					line: (from) => `<div>Momentum: ${from} → <strong>${top}</strong> (max ${top})</div>`,
				},
			],
		};
	},
};

const RESOURCES = [
	...new Set([...OVERFLOW_RULES, ...FLOOR_OVERFLOW_RULES, ...FLOOR_RULES].map((r) => r.resource)),
];

/** A resource taken past 0, or further at its floor, or reaching it: what
 *  happens next, as an offer (momentum to lose, Face Death, Resupply). */
const resourceFloors: CoreRule = {
	id: 'resource-floors',
	owners: ['character'],
	keys: RESOURCES,
	apply(c) {
		const { from, to } = c;
		if (typeof to !== 'number' || typeof from !== 'number') return;
		const key = c.spec.key;
		const charId = c.owner.id;
		const entries: RuleEntry[] = [];
		const asked = c.wanted ?? to;
		if (asked < from) {
			// Taken past 0: the rest comes off momentum (health, spirit).
			const over = OVERFLOW_RULES.find((r) => r.resource === key);
			if (over && asked < 0)
				entries.push({ title: over.logTitle, html: over.logHtml({ overflow: -asked, charId }) });
			// Already at the floor and taken further: Face Death, Face a Setback, …
			const past = FLOOR_OVERFLOW_RULES.find((r) => r.resource === key && from <= r.floor);
			if (past)
				entries.push({
					title: past.logTitle,
					html: past.logHtml({ overflow: from - asked, charId }),
				});
		}
		// Reaching the floor this change: what happens next.
		if (to < from) {
			const rule = FLOOR_RULES.find((r) => r.resource === key && to === r.floor);
			if (rule) entries.push({ title: rule.logTitle, html: rule.logHtml({ charId }) });
		}
		return { entries };
	},
};

// ---------------------------------------------------------------------------
// Fights
// ---------------------------------------------------------------------------

/** Initiative as a command names it, by its stored number (0, 1, 2). */
const INITIATIVE_IDS = ['none', 'me', 'foe'];
/** The sheet's words for it. */
const INITIATIVE_LABELS = ['None', 'Character', 'Foe'];

/** The log line for a character's initiative ending with the fight. */
export function initiativeEndedHtml(from: Value): string {
	const label = INITIATIVE_LABELS[INITIATIVE_IDS.indexOf(String(from))] ?? String(from);
	return `<div>Initiative: ${label} → <strong>None</strong> (the fight is over)</div>`;
}

/** The fight is over when every foe in it is vanquished: every character's
 *  initiative ends with it. Nothing while a foe is still in it. */
export function fightEndFollowUps(ctx: RuleContext): FollowUp[] {
	if (ctx.foes().some((f) => !f.vanquished)) return [];
	return ctx
		.characters()
		.filter((ch) => (Number(ch.data.initiative) || 0) !== 0)
		.map((ch) => ({ owner: ch, key: 'initiative', to: 'none', line: initiativeEndedHtml }));
}

/** The last foe in the fight vanquished: initiative ends with the fight.
 *  (Deleting a foe doesn't: one can be swapped for another mid-fight.) */
const fightEnds: CoreRule = {
	id: 'fight-ends',
	owners: ['foe'],
	keys: ['vanquished'],
	writes: ['initiative'],
	apply(c, ctx) {
		if (!(Number(c.to) > 0) || Number(c.from)) return;
		return { then: fightEndFollowUps(ctx) };
	},
};

// ---------------------------------------------------------------------------
// Vows and companions
// ---------------------------------------------------------------------------

/** A vow forsaken: Endure Stress at its rank, as the card's Forsake logs. */
const forsakenVow: CoreRule = {
	id: 'forsaken-vow',
	owners: ['vow'],
	keys: ['status'],
	apply(c) {
		if (c.to !== 'forsaken') return;
		const o = c.owner as VowOwner;
		return {
			entries: [
				{
					title: `${o.character.name} — Vow`,
					html: forsakeVowHtml(o.vow),
					bind: { charId: o.character.id, vowId: o.vow.id },
				},
			],
		};
	},
};

/** A companion's health taken past 0: the rest comes off momentum. */
const companionHealthOverflow: CoreRule = {
	id: 'companion-health-overflow',
	owners: ['asset'],
	keys: ['health'],
	apply(c) {
		const o = c.owner as AssetOwner;
		const asked = c.wanted ?? Number(c.to);
		if (o.def?.category !== 'Companion' || typeof c.from !== 'number') return;
		if (!(asked < 0 && asked < c.from)) return;
		const html = COMPANION_HEALTH_OVERFLOW.logHtml({
			overflow: -asked,
			charId: o.character.id,
			name: ownerLabel(o),
		});
		return { entries: [{ title: COMPANION_HEALTH_OVERFLOW.logTitle, html }] };
	},
};

/** The built-in rules, in the order they run. */
export const CORE_RULES: readonly CoreRule[] = [
	hiddenFields,
	debilityCapsMomentum,
	resourceFloors,
	fightEnds,
	forsakenVow,
	companionHealthOverflow,
];
