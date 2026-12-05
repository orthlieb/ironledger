// =============================================================================
// Iron Ledger — running commands against the live stores
//
// buildWorld() gathers what a command resolves against from the stores (the
// characters, foes and expeditions, what's active, the content packs' fields
// and the catalogue); runPlan() carries out a Plan from resolve.ts, and
// changeValue() a control's change on screen. A change goes through the
// change pipeline (#lib/changes/): it writes the value through the
// registry, logs the command's line, saves, and runs the rules (the party's
// supply reaching every character, a debility lowering momentum's top, a
// resource reaching its floor, the end of a fight).
// =============================================================================

import type { Plan, World, MoveRef, OracleRef } from './resolve.js';
import { companionOwners, logTitle, ownerLabel, plan as planCommand } from './resolve.js';
import { takeNextRoll, type CompanionHealth } from '#lib/moveRoll.js';
import { bindCommandLinks, type LinkBinding } from './links.js';
import type {
	Catalogue,
	CharacterOwner,
	ExpeditionOwner,
	FoeOwner,
	NpcOwner,
	Owner,
} from './values.js';
import { findValue } from './values.js';
import type { CharacterFull } from '#lib/api.js';
import {
	getCharacters,
	flushCharacterToApi,
	setPartyFields,
	setPartySupply,
} from '#lib/characterStore.svelte.js';
import { getEncounters, flushEncountersToApi } from '#lib/encounterStore.svelte.js';
import {
	applyChange,
	applyFollowUps,
	characterOf,
	type ChangeIO,
	type FollowUp,
} from '#lib/changes/pipeline.js';
import { planScreenChange, type OwnerRef, type ScreenChange } from '#lib/changes/screen.js';
import {
	CORE_RULES,
	counterCapFollowUps,
	fightEndFollowUps,
	type RuleContext,
} from '#lib/changes/rules.js';
import {
	rollResults,
	withPackRules,
	type PackRules,
	type PackRuleSource,
} from '#lib/changes/packRules.js';
import { getExpeditions, persistExpeditionsNow } from '#lib/expeditionStore.svelte.js';
import { getNpcs, persistNpcsNow } from '#lib/npcStore.svelte.js';
import {
	getActiveCharacterId,
	getActiveExpeditionId,
	getActiveFoeId,
	setActiveCharacterId,
	setActiveExpeditionId,
	setActiveFoeId,
} from '#lib/activeContext.svelte.js';
import { getActiveDiceCtx } from '#lib/diceContext.svelte.js';
import { findAsset, getAssets } from '#lib/assetStore.svelte.js';
import { characterFieldGroups, findCharacterField } from '#lib/characterFields.svelte.js';
import { isSourceEnabled, getExtensions } from '#lib/expansionStore.svelte.js';
import {
	FOE_RANKS,
	encounterFoe,
	encounterHarm,
	findFoe,
	resolveFoeName,
} from '#lib/foeStore.svelte.js';
import { foeExtraFlag } from '#lib/foeExtras.js';
import { getMoves, getVisibleMoves } from '#lib/moveStore.svelte.js';
import { getOracles, getVisibleOracles } from '#lib/oracleStore.svelte.js';
import { movePreconditionFailure, type PreconditionContext } from '#lib/preconditions.js';
import { appendLog, sessionLog } from '#lib/log.svelte.js';
import { renderNote, escHtml } from '#lib/markdown.js';
import { rollDie, animateDice, type DiceSpec } from '#lib/dice.js';
import { getEndId, getStartId, hasSection, setEnd, setStart } from '#lib/sectionStore.svelte.js';
import type { CharacterData, Expedition, FoeEncounter, Npc } from '#lib/types.js';

// ---------------------------------------------------------------------------
// The world, from the stores
// ---------------------------------------------------------------------------

/** A foe encounter's name: the one given it, else its catalogue name (an
 *  enabled pack may rename it, as YRT does the Giant), else its id. */
export function encounterName(enc: { foeId: string; customName?: string }): string {
	if (enc.customName?.trim()) return enc.customName.trim();
	const def = findFoe(enc.foeId);
	return def ? resolveFoeName(def) : enc.foeId || 'Foe';
}

/** Ticks per progress mark on a foe: its rank's, less a YRT foe's
 *  escalating defense (at least 1). */
export function foeTicksPerMark(enc: FoeEncounter): number {
	const per = FOE_RANKS[enc.effectiveRank]?.progressPerHit ?? 0;
	return foeExtraFlag(encounterFoe(enc), 'yrt', 'escalatesDefense')
		? Math.max(1, (per || 1) - (enc.currentDefense ?? 0))
		: per;
}

/** A YRT foe's escalating harm at its highest: its rank's, plus one, to 5. */
export function escalatingHarmMax(enc: FoeEncounter): number {
	return Math.min(enc.effectiveRank + 1, 5);
}

/** A YRT foe's escalating defense at its highest: a mark of progress less
 *  one, so a hit still marks a tick. */
export function escalatingDefenseMax(enc: FoeEncounter): number {
	return (FOE_RANKS[enc.effectiveRank]?.progressPerHit ?? 8) - 1;
}

/** A character's next-roll modifier, taken by the action roll being made
 *  (moveRoll.ts's takeNextRoll): returned, cleared and saved. The roll's
 *  line shows it ("+ next roll[−1]"), so taking it logs nothing more. */
export function takeCharacterNextRoll(charId: string): number {
	const c = getCharacters().find((x) => x.id === charId);
	const data = c?.data as { nextRoll?: unknown } | undefined;
	if (!data || !('nextRoll' in data)) return 0;
	const n = takeNextRoll(data);
	flushCharacterToApi(charId);
	return n;
}

/** The catalogue a command reads: the enabled packs' fields and the assets. */
export function liveCatalogue(): Catalogue {
	return {
		fields: characterFieldGroups().flatMap((g) => g.fields),
		globals: getExtensions()
			.filter((e) => isSourceEnabled(e.id))
			.flatMap((e) => (e.fields ?? []).filter((f) => f.scope === 'global')),
		findAsset,
		assets: getAssets(),
		foe: (enc) => {
			const r = FOE_RANKS[enc.effectiveRank];
			const def = encounterFoe(enc);
			const harm = foeExtraFlag(def, 'yrt', 'escalates');
			const defense = foeExtraFlag(def, 'yrt', 'escalatesDefense');
			return {
				name: encounterName(enc),
				rank: r?.label ?? 'Unranked',
				ticksPerMark: foeTicksPerMark(enc),
				harm: encounterHarm(enc),
				...(harm || defense
					? {
							escalates: {
								...(harm ? { harm: escalatingHarmMax(enc) } : {}),
								...(defense ? { defense: escalatingDefenseMax(enc) } : {}),
							},
						}
					: {}),
			};
		},
	};
}

/** The same precondition context /home gives the Moves dialog, so a move the
 *  dialog greys is refused here too. */
function preconditionContext(): PreconditionContext {
	const dice = getActiveDiceCtx();
	const foeId = getActiveFoeId();
	const expId = getActiveExpeditionId();
	const enc = foeId ? getEncounters().find((e) => e.id === foeId && !e.vanquished) : undefined;
	const exp = expId ? getExpeditions().find((e) => e.id === expId) : undefined;
	return {
		hasCharacter: !!dice,
		hasFoe: !!enc,
		hasJourney: exp?.type === 'journey',
		hasSite: exp?.type === 'site',
		hasScene: exp?.type === 'scene',
		expeditionName: exp?.name,
		foeName: enc ? encounterName(enc) : undefined,
		initiative: dice?.data?.initiative,
		foeHarm: enc ? encounterHarm(enc) : undefined,
		foeHaunts: enc ? foeExtraFlag(encounterFoe(enc), 'yrt', 'haunts') : undefined,
	};
}

/** A stored character as a command's owner: its sheet name, else its
 *  record's. */
function characterOwner(c: CharacterFull): CharacterOwner {
	const data = c.data as unknown as CharacterData;
	return { kind: 'character', id: c.id, name: data.name?.trim() || c.name || 'Unnamed', data };
}

/** A stored foe encounter as a command's owner. */
function foeOwner(enc: FoeEncounter): FoeOwner {
	return { kind: 'foe', id: enc.id, name: encounterName(enc), enc };
}

/** A stored journey, site or scene as a command's owner. */
function expeditionOwner(exp: Expedition): ExpeditionOwner {
	return { kind: exp.type, id: exp.id, name: exp.name?.trim() || `New ${exp.type}`, exp };
}

/** A stored NPC as an owner (a change on screen; commands don't name NPCs). */
function npcOwner(npc: Npc): NpcOwner {
	return { kind: 'npc', id: npc.id, name: npc.name?.trim() || 'Unnamed NPC', npc };
}

/** Everything a command resolves against, read from the stores. Call it in
 *  a reactive context to follow them. A link's binding stands in for what's
 *  active: the entry's character, foe and expedition, the vow or companion
 *  its move chose, the harm it was made with. A link opens a move whatever
 *  its condition (the dialog says why it can't be made). */
export function buildWorld(bind?: LinkBinding): World {
	const characters = getCharacters().map(characterOwner);
	const foes = getEncounters().map(foeOwner);
	const expeditions = getExpeditions().map(expeditionOwner);
	const ctx = preconditionContext();
	const data = getActiveDiceCtx()?.data;
	// A link reaches a move or an oracle whatever packs are on (a saved log
	// can name one from a pack turned off since); typed, only the visible ones.
	const moves: MoveRef[] = (bind ? getMoves() : getVisibleMoves()).map((m) => ({
		id: m.id,
		name: m.name,
		category: m.category,
		blocked: bind
			? null
			: movePreconditionFailure(m.preconditions as string | undefined, data, ctx),
	}));
	const oracles: OracleRef[] = (bind ? getOracles() : getVisibleOracles()).map((o) => ({
		key: o.key,
		title: o.title,
		source: o.source,
	}));
	return {
		characters,
		foes,
		expeditions,
		activeCharacterId: bind?.charId || getActiveCharacterId() || null,
		activeFoeId: bind?.foeId || getActiveFoeId() || null,
		activeExpeditionId: bind?.expId || getActiveExpeditionId() || null,
		cat: liveCatalogue(),
		moves,
		oracles,
		bound: bind
			? {
					vowId: bind.vowId,
					companionId: bind.companionId,
					selfAssetId: bind.selfId,
					harm: bind.harm,
				}
			: undefined,
	};
}

/** A character's companions with their health and its maximum (which their
 *  abilities may raise): what Take a Hiatus restores. */
export function companionHealth(charId: string): CompanionHealth[] {
	const c = getCharacters().find((x) => x.id === charId);
	if (!c) return [];
	const data = c.data as unknown as CharacterData;
	const ch: CharacterOwner = { kind: 'character', id: c.id, name: data.name || c.name, data };
	const cat = liveCatalogue();
	return companionOwners(ch, cat).flatMap((o) => {
		const spec = findValue(o, 'health', cat);
		if (!spec || spec.max === undefined) return [];
		return [{ id: o.id, name: ownerLabel(o), health: Number(spec.get()) || 0, max: spec.max }];
	});
}

// ---------------------------------------------------------------------------
// Running a plan
// ---------------------------------------------------------------------------

export interface RunResult {
	ok: boolean;
	message: string;
}

/** What the runner needs from the page: the help dialog. */
export interface RunUi {
	openHelp(topic: string): void;
}

/** Save the owner a change was made to. */
function save(owner: Owner): void {
	const ch = characterOf(owner);
	if (ch) flushCharacterToApi(ch.id);
	else if (owner.kind === 'foe') void flushEncountersToApi();
	else if (owner.kind === 'npc')
		persistNpcsNow().catch((err) => console.error('[commands] NPC save failed', err));
	else
		persistExpeditionsNow().catch((err) => console.error('[commands] expedition save failed', err));
}

/** A character or foe as the stores hold it now (a party value shared
 *  since a rule named it gives every character a new object). */
function storedOwner(kind: 'character' | 'foe', id: string): Owner | undefined {
	if (kind === 'character') {
		const c = getCharacters().find((x) => x.id === id);
		return c ? characterOwner(c) : undefined;
	}
	const enc = getEncounters().find((e) => e.id === id);
	return enc ? foeOwner(enc) : undefined;
}

/** An owner as the stores hold it now: a character or foe afresh, another
 *  as it was. */
function freshOwner(o: Owner): Owner | undefined {
	return o.kind === 'character' || o.kind === 'foe' ? storedOwner(o.kind, o.id) : o;
}

/** What the rules read of the stores. */
function ruleContext(): RuleContext {
	return {
		cat: liveCatalogue(),
		findField: findCharacterField,
		characters: () => getCharacters().map(characterOwner),
		foes: getEncounters,
		followUps: commandFollowUps,
	};
}

/** A pack rule's `do` command as the changes it makes, planned against the
 *  stores as it's bound (`/foe.harm++` on the rule's foe). A value already
 *  so is no change; a command that can't run is warned and makes none. */
function commandFollowUps(cmd: string, bind: LinkBinding): FollowUp[] {
	const p = planCommand(cmd, buildWorld(bind));
	const one = (c: Extract<Plan, { kind: 'change' }>): FollowUp[] =>
		c.nothing ? [] : [{ owner: c.owner, key: c.spec.key, to: c.to }];
	if (p.kind === 'change') return one(p);
	if (p.kind === 'changes') return p.changes.flatMap(one);
	console.warn(`[rules] "${cmd}": ${'message' in p ? p.message : `a ${p.kind}, not a change`}`);
	return [];
}

/** The enabled packs that add or replace rules, in pack order. */
function packRuleSources(): PackRuleSource[] {
	return getExtensions()
		.filter((e) => isSourceEnabled(e.id) && (e.rules?.length || e.supersedesRules?.length))
		.sort((a, b) => a.order - b.order)
		.map((e) => ({
			pack: e.id,
			name: e.name,
			rules: e.rules,
			supersedesRules: e.supersedesRules,
		}));
}

/** The rules running now: the built-in ones (but those a pack replaces),
 *  then the enabled packs' (#lib/changes/packRules.ts). */
function activeRules(): PackRules {
	return withPackRules(CORE_RULES, packRuleSources());
}

/** The change pipeline's way into the stores. */
const changeIO: ChangeIO = {
	value(owner, key) {
		const fresh = freshOwner(owner);
		const spec = fresh && findValue(fresh, key, liveCatalogue());
		return fresh && spec ? { owner: fresh, spec } : undefined;
	},
	title: logTitle,
	log(title, html, bind) {
		const entryId = crypto.randomUUID();
		appendLog(title, bindCommandLinks(html, entryId, bind), entryId);
	},
	save,
	setPartySupply,
	setPartyFields,
};

/** Make one change. Already so, nothing changes; typed, the log says so
 *  (every command has output), but a link (`quiet`) is only struck through.
 *  Otherwise the change pipeline writes, logs and saves it, and runs what
 *  follows (#lib/changes/rules.ts). */
function runChange(p: Extract<Plan, { kind: 'change' }>, quiet = false): RunResult {
	if (p.nothing) {
		if (!quiet) appendLog(p.title, p.line);
		return { ok: true, message: p.summary };
	}
	// The plan was made against the stores a moment ago; take the live value
	// again in case something moved since.
	const spec = findValue(p.owner, p.spec.key, liveCatalogue()) ?? p.spec;
	applyChange({ ...p, spec }, activeRules().change, ruleContext(), changeIO);
	return { ok: true, message: p.summary };
}

// ---------------------------------------------------------------------------
// Changes made on screen
// ---------------------------------------------------------------------------

export type { OwnerRef, ScreenChange } from '#lib/changes/screen.js';

/**
 * Change one value from a control on screen (a ±, a status, the sheet, the
 * Foes area, an expedition, an NPC, the Moves dialog, a burn's momentum
 * reset), as the command would: held to its range, logged as the command
 * logs it, and through the change pipeline, rules and all
 * (#lib/changes/screen.ts, docs/change-rules.md). False when nothing
 * changed.
 */
export function changeValue(ref: OwnerRef, key: string, change: ScreenChange): boolean {
	const p = planScreenChange(ref, key, change, {
		characters: getCharacters().map(characterOwner),
		foes: getEncounters().map(foeOwner),
		expeditions: getExpeditions().map(expeditionOwner),
		npcs: getNpcs().map(npcOwner),
		cat: liveCatalogue(),
	});
	if (!p) return false;
	applyChange(p, activeRules().change, ruleContext(), changeIO);
	return true;
}

/**
 * A character's asset counters held to their tops, after its abilities
 * changed (the asset dialog's OK): a counter above its top (an ability that
 * raised it unmarked) comes down, logged "Health: 6 → 3 (max 3)", through
 * the change pipeline.
 */
export function capAssetCounters(charId: string): void {
	const c = getCharacters().find((x) => x.id === charId);
	if (!c) return;
	const cat = liveCatalogue();
	applyFollowUps(
		counterCapFollowUps(characterOwner(c), cat),
		'asset-counter-caps',
		activeRules().change,
		ruleContext(),
		changeIO,
	);
}

/**
 * After a foe in the fight is deleted: if none is left in it, the fight is
 * over, as when the last is vanquished: every character's initiative back
 * to None, logged "Initiative: Me → None (the fight is over)", through the
 * change pipeline (rule `fight-ends`).
 */
export function endFightIfOver(): void {
	const ctx = ruleContext();
	applyFollowUps(fightEndFollowUps(ctx), 'fight-ends', activeRules().change, ctx, changeIO);
}

/**
 * After a roll is logged (an action or progress roll, a burn's new
 * outcome): the enabled packs' roll rules whose `if` holds offer their
 * entries, bound as the roll's links are, and make their `do` changes,
 * through the rules (docs/extensions.md → Rules). The foe is the one the
 * roll was made against, or the active one, while it's in the fight.
 */
export function runRollRules(roll: {
	moveId: string;
	kind: 'action' | 'progress';
	hits1: boolean;
	hits2: boolean;
	match: boolean;
	charId?: string;
	bind: LinkBinding;
}): void {
	const rules = activeRules();
	if (!rules.roll.length) return;
	const c = roll.charId ? getCharacters().find((x) => x.id === roll.charId) : undefined;
	const foeId = roll.bind.foeId ?? getActiveFoeId();
	const enc = foeId ? getEncounters().find((e) => e.id === foeId && !e.vanquished) : undefined;
	const ctx = ruleContext();
	const done = rollResults(
		rules.roll,
		{
			...roll,
			roller: c && characterOwner(c),
			foe: enc && foeOwner(enc),
			foeExtras: enc && encounterFoe(enc)?.extras,
			bind: {
				...roll.bind,
				...(roll.charId ? { charId: roll.charId } : {}),
				...(enc ? { foeId: enc.id } : {}),
			},
		},
		ctx,
	);
	for (const e of done.entries) changeIO.log(e.title, e.html, e.bind);
	for (const t of done.then) applyFollowUps(t.followUps, t.rule, rules.change, ctx, changeIO);
}

/** Roll dice and log them, each group with its dice and sum. */
function runRoll(p: Extract<Plan, { kind: 'roll' }>): RunResult {
	const rolled = p.groups.map((g) => {
		const values: number[] = [];
		for (let i = 0; i < g.n; i++) values.push(rollDie(g.sides));
		return { g, values, sum: values.reduce((a, b) => a + b, 0) + g.modifier };
	});
	const dice: DiceSpec[] = rolled.flatMap(({ g, values }) =>
		values.map((v) => ({ sides: g.sides, value: v })),
	);
	void animateDice(dice);
	const rows = rolled
		.map(({ g, values, sum }) => {
			const mod =
				g.modifier === 0 ? '' : g.modifier > 0 ? ` +${g.modifier}` : ` −${Math.abs(g.modifier)}`;
			const shown = values.map((v) => `[${v}]`).join(' ');
			return `<div class="roll-line">${g.raw}: ${shown}${mod} = <strong>${sum}</strong></div>`;
		})
		.join('');
	const total = rolled.reduce((a, r) => a + r.sum, 0);
	const totalRow =
		rolled.length > 1 ? `<div class="roll-line"><strong>Total:</strong> ${total}</div>` : '';
	const label = p.groups.map((g) => g.raw).join(' ');
	appendLog(`Roll — ${label}`, rows + totalRow);
	return {
		ok: true,
		message:
			rolled.length === 1
				? `Rolled ${label} → ${rolled[0]!.sum}.`
				: `Rolled ${label} → total ${total}.`,
	};
}

function runStory(action: 'start' | 'end' | 'write'): RunResult {
	const top = sessionLog.entries[0];
	if (action === 'start') {
		if (!top) return { ok: false, message: 'No log entries yet: nothing to mark.' };
		setStart(top.id);
		return {
			ok: true,
			message: `▲ Start marked on "${top.title}". The section grows until /story end.`,
		};
	}
	if (action === 'end') {
		if (!hasSection()) return { ok: false, message: 'Mark a start first: /story start' };
		if (!top) return { ok: false, message: 'No log entries yet: nothing to mark.' };
		if (top.id === getStartId())
			return { ok: false, message: 'The end would be the start: nothing between them.' };
		setEnd(top.id);
		return { ok: true, message: `▼ End marked on "${top.title}". /story write opens Generate.` };
	}
	if (!hasSection()) return { ok: false, message: 'No section marked: /story start first.' };
	document.dispatchEvent(new CustomEvent('ironledger:story-generate'));
	return {
		ok: true,
		message:
			getEndId() === null
				? 'Generating from the open section (▲ to now).'
				: 'Generating from the marked section (▲ to ▼).',
	};
}

/** Burn momentum: the log panel holds the roll, so it's asked to — the
 *  newest action roll, or (a burn link) the roll the link was offered on. */
function runBurn(rollId?: string): RunResult {
	let result: RunResult = {
		ok: false,
		message: 'The log isn’t open: nothing to burn momentum on.',
	};
	document.dispatchEvent(
		new CustomEvent('ironledger:burn', {
			detail: { rollId, reply: (message: string, ok: boolean) => (result = { ok, message }) },
		}),
	);
	return result;
}

/** Open a move: Ask the Oracle is the oracle dialog. */
function openMove(id: string, harm?: number): void {
	if (id === 'move/ask-the-oracle')
		document.dispatchEvent(new CustomEvent('ironledger:open-oracle', { detail: { key: '' } }));
	else document.dispatchEvent(new CustomEvent('ironledger:open-move', { detail: { id, harm } }));
}

/** Carry out a plan: a typed command's, or (`link`) a link's change. Every
 *  typed command that runs has output in the log, a read as much as a
 *  change; a mistake only says so in the status line. */
export function runPlan(p: Plan, ui: RunUi, { link = false }: { link?: boolean } = {}): RunResult {
	switch (p.kind) {
		case 'empty':
			return { ok: true, message: '' };
		case 'note':
			appendLog('Note', renderNote(p.text), undefined, p.text);
			return { ok: true, message: 'Noted.' };
		case 'error':
		case 'incomplete':
			return { ok: false, message: p.message };
		case 'show':
			for (const e of p.log ?? []) appendLog(e.title, e.html);
			if (p.picker)
				document.dispatchEvent(new CustomEvent('ironledger:site-picker', { detail: p.picker }));
			return { ok: true, message: p.text };
		case 'change':
			return runChange(p, link);
		case 'changes':
			// Each companion's change is its own entry, as if typed by name.
			for (const c of p.changes) runChange(c, link);
			return { ok: true, message: p.summary };
		case 'select': {
			const o = p.owner;
			if (o.kind === 'character') setActiveCharacterId(o.id);
			else if (o.kind === 'foe') setActiveFoeId(o.id);
			else setActiveExpeditionId(o.id);
			appendLog(o.name, `<div>Now the active ${escHtml(o.kind)}.</div>`);
			return { ok: true, message: `${p.summary}.` };
		}
		case 'move':
			openMove(p.move.id, p.amount);
			return { ok: true, message: `Opened ${p.move.name}.` };
		case 'oracle':
			document.dispatchEvent(
				new CustomEvent('ironledger:open-oracle', { detail: { key: p.oracle.key } }),
			);
			return { ok: true, message: `Opened ${p.oracle.title}.` };
		case 'roll':
			return runRoll(p);
		case 'burn':
			return runBurn();
		case 'story':
			return runStory(p.action);
		case 'help':
			ui.openHelp(p.topic);
			return { ok: true, message: '' };
	}
}

// ---------------------------------------------------------------------------
// Running a link
// ---------------------------------------------------------------------------

export interface LinkResult extends RunResult {
	/** It ran (a value it sets already so counts): strike the link through. */
	spend: boolean;
}

/**
 * Run a link's command against its binding (docs/command-language.md →
 * Clicking them). A link changes a value, burns momentum, opens a move or an
 * oracle, or opens a site's picker; anything else a command can do (make
 * something active, write a note, mark a story section, help) is the
 * command bar's. A link that can't run says why and stays unspent (a burn
 * that would no longer improve its roll is spent by LogPanel, see burnRoll).
 */
export function runLink(cmd: string, bind: LinkBinding = {}): LinkResult {
	const w = buildWorld(bind);
	const fail = (message: string): LinkResult => ({ ok: false, message, spend: false });
	if (bind.charId && !w.characters.some((c) => c.id === bind.charId))
		return fail('The character this entry was for is gone.');
	const p = planCommand(cmd, w);
	if (p.kind === 'error' || p.kind === 'incomplete') {
		if (bind.foeId && !w.foes.some((f) => f.id === bind.foeId) && /^No active foe/.test(p.message))
			return fail('The foe this entry was made against is gone.');
		if (
			bind.expId &&
			!w.expeditions.some((e) => e.id === bind.expId) &&
			/^No active (journey|site|scene)/.test(p.message)
		)
			return fail('The expedition this entry was made for is gone.');
		return fail(p.message);
	}
	switch (p.kind) {
		case 'change':
		case 'changes': {
			// Spent even when it was already so (You retain initiative when you
			// have it): what it asks for holds, so it isn't there to click again.
			const r = runPlan(p, { openHelp: () => {} }, { link: true });
			return { ...r, spend: r.ok };
		}
		case 'burn': {
			const r = runBurn(bind.rollId);
			return { ...r, spend: r.ok };
		}
		case 'move':
			openMove(p.move.id, p.amount ?? (bind.harm !== undefined ? bind.harm : undefined));
			return { ok: true, message: '', spend: false };
		case 'oracle':
			document.dispatchEvent(
				new CustomEvent('ironledger:open-oracle', {
					detail: { key: p.oracle.key, stat: bind.stat },
				}),
			);
			return { ok: true, message: '', spend: false };
		case 'show':
			// Opening the picker changes nothing (it can be cancelled), so the
			// link stays live, as a move's or an oracle's does.
			if (p.picker) {
				document.dispatchEvent(new CustomEvent('ironledger:site-picker', { detail: p.picker }));
				return { ok: true, message: '', spend: false };
			}
			return fail('A link changes a value or opens a move or an oracle; this one only names one.');
		default:
			return fail('A link can’t do that: it’s for the command bar.');
	}
}

/** Say a command's result in the command bar's status line (a link's,
 *  clicked in the log or a dialog). */
export function reportCommandResult(r: RunResult): void {
	if (!r.message) return;
	document.dispatchEvent(new CustomEvent('ironledger:command-status', { detail: r }));
}
