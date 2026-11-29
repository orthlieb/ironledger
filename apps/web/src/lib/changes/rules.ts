// =============================================================================
// Iron Ledger — the built-in rules (docs/change-rules.md)
//
// What follows from a change, in the order they run: a hidden field
// cleared (and an asset counter above its fallen top brought down), a
// debility lowering momentum's top, a resource's floor, the end of a fight,
// a site's Feature and Danger cleared with its theme or domain, a forsaken
// vow's Endure Stress, a companion's leftover harm.
// Pure: what a rule reads of the stores comes in through RuleContext.
// =============================================================================

import type {
	AssetOwner,
	Catalogue,
	CharacterOwner,
	ExpeditionOwner,
	VowOwner,
} from '#lib/commands/values.js';
import type { Site } from '#lib/types.js';
import { DEBILITIES, valuesOf } from '#lib/commands/values.js';
import { assetOwners, ownerLabel } from '#lib/commands/resolve.js';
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
import type { FollowUp, Rule, RuleEntry } from './pipeline.js';
import type { LinkBinding } from '#lib/commands/links.js';

/** What the rules read of the stores. */
export interface RuleContext {
	cat: Catalogue;
	/** A declared field by id, its pack on or not. */
	findField(id: string): ResolvedField | undefined;
	characters(): CharacterOwner[];
	foes(): readonly { vanquished: boolean }[];
	/** A pack rule's `do` command (`/foe.harm++`) as the changes it makes,
	 *  against what it's bound to; nothing if it changes nothing or can't
	 *  run (warned). */
	followUps(cmd: string, bind: LinkBinding): FollowUp[];
}

type CoreRule = Rule<RuleContext>;

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------

/** A field change: the `clearWhenHidden` fields it hides or shows are
 *  cleared (chains too), and assets' abilities held to the new value. On
 *  the change's own line: "Touched: Prime → Pure; cleared Animal (was Lynx)".
 *  An ability unmarked may lower a counter's top: a counter above it comes
 *  down (follow-ups, counterCapFollowUps). */
const hiddenFields: CoreRule = {
	id: 'hidden-fields',
	owners: ['character'],
	apply(c, ctx) {
		const field = ctx.cat.fields.find((f) => f.id === c.spec.key);
		if (!field) return;
		const ch = c.owner as CharacterOwner;
		// The field's value was just written, so the character has fields.
		const { values, cleared } = clearHiddenFields(
			ctx.cat.fields,
			c.fieldsBefore,
			{ ...ch.data.fields },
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
			then: counterCapFollowUps(ch, ctx.cat),
		};
	},
};

/**
 * Each of a character's asset counters above its top, brought down to it:
 * an ability that raised the top (`counterMax`, Awakening's "6 health") was
 * unmarked. Logged "Health: 6 → 3 (max 3)". The asset dialog makes them
 * when its abilities change (applyFollowUps), and `hidden-fields` when it
 * unmarks abilities.
 */
export function counterCapFollowUps(ch: CharacterOwner, cat: Catalogue): FollowUp[] {
	return assetOwners(ch, cat).flatMap((a) =>
		valuesOf(a, cat)
			.filter((v) => v.kind === 'number' && Number(v.get()) > Number(v.max))
			.map((v) => ({ owner: a, key: v.key, to: Number(v.max), why: `(max ${v.max})` })),
	);
}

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
		return { then: [{ owner: ch, key: 'momentum', to: top, why: `(max ${top})` }] };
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

/** The fight is over when no foe is left in it (every one vanquished or
 *  deleted): every character's initiative ends with it. Nothing while a foe
 *  is still in it. Deleting a foe makes these too (endFightIfOver). */
export function fightEndFollowUps(ctx: RuleContext): FollowUp[] {
	if (ctx.foes().some((f) => !f.vanquished)) return [];
	return ctx
		.characters()
		.filter((ch) => (Number(ch.data.initiative) || 0) !== 0)
		.map((ch) => ({ owner: ch, key: 'initiative', to: 'none', why: '(the fight is over)' }));
}

/** The last foe in the fight vanquished: initiative ends with the fight.
 *  (Deleting the last one ends it too: commands/run.svelte.ts's
 *  endFightIfOver, as a foe deleted isn't a change to a value.) */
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
// Sites
// ---------------------------------------------------------------------------

/** A site's theme or domain changed: its Feature and Danger were rolled on
 *  the old theme and domain's tables, so they're cleared, noted on the
 *  change's line: "Theme: Ancient → Haunted; cleared Feature (was A
 *  forgotten shrine)". */
const siteNature: CoreRule = {
	id: 'site-nature',
	owners: ['site'],
	keys: ['theme', 'domain'],
	apply(c) {
		const site = (c.owner as ExpeditionOwner).exp as Site;
		const notes: string[] = [];
		if (site.currentFeature) notes.push(`cleared Feature (was ${site.currentFeature})`);
		if (site.currentDanger) notes.push(`cleared Danger (was ${site.currentDanger})`);
		delete site.currentFeature;
		delete site.currentDanger;
		return { notes };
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
	siteNature,
	forsakenVow,
	companionHealthOverflow,
];
