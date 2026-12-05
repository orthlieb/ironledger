<script lang="ts">
	/**
	 * MovesDialog — browse, filter, and roll Ironsworn moves.
	 *
	 * Two internal views:
	 *   picker — searchable, filterable tile grid of all moves
	 *   detail — trigger text, stat selection, adds, Roll button
	 *
	 * Usage:
	 *   <MovesDialog bind:this={ref} ctx={diceCtx} pctx={preconditionCtx} />
	 *   ref.open()          // opens picker
	 *   ref.open('move/id') // opens detail for a specific move
	 */

	import type { MoveDefinition } from '@ironledger/shared';
	import type { DiceCtx } from '#lib/diceContext.svelte.js';
	import type { PreconditionContext } from '#lib/preconditions.js';
	import { moveCategoryIcon } from '#lib/iconRegistry.js';
	import { moveCategoryMeta } from '#lib/extensionCategories.svelte.js';
	import { matchNoteHtml } from '#lib/rollMatch.js';
	import { actionScore } from '#lib/rules/actionScore.js';
	import {
		actionRollHtml,
		askOracleHtml,
		burnMomentumHtml,
		burnMomentumOffer,
		d100Faces,
		hauntLinks,
		moveLogTitle,
		moveMd,
		moveOutcomeBlock,
		outcomeHeaderHtml,
		progressRollHtml,
		resolveHarmLinks,
		spellRollHtml,
		stripHtml,
		tableRollHtml,
		takeAHiatusHtml,
	} from '#lib/moveRoll.js';
	import {
		loadMoves,
		getVisibleMoves,
		getVisibleMoveCategories,
		findMove,
		isProgressMove,
		isSpellRollMove,
		isTableRollMove,
		hasRollableStats,
	} from '#lib/moveStore.svelte.js';
	import { firstPreconditionFailure, movePreconditionFailure } from '#lib/preconditions.js';
	import { applyInitiativeDowngrade } from '#lib/initiativeDowngrade.js';
	import { appendLog, bindCommandLinks } from '#lib/log.svelte.js';
	import {
		commandLinkHtml,
		linkVerb,
		readCommandLink,
		type LinkBinding,
	} from '#lib/commands/links.js';
	import {
		changeValue,
		companionHealth,
		runLink,
		runRollRules,
		takeCharacterNextRoll,
		reportCommandResult,
	} from '#lib/commands/run.svelte.js';
	import { markUnmetConditions, renderRich } from '#lib/dsl.js';
	import { getActiveFoeId, getActiveExpeditionId } from '#lib/activeContext.svelte.js';
	import { untrack } from 'svelte';
	import { momentumReset } from '#lib/character.js';
	import { BURN_MOMENTUM_TITLE } from '#lib/cascadeRules.js';
	import { rollDie, animateDice, DIE_BLACK, DIE_WHITE } from '#lib/dice.js';
	import { playMissScream, preloadMissScream } from '#lib/diceSound.js';

	import { Dialog } from 'bits-ui';
	import { pushDialog, popDialog, overlayZ, contentZ } from '#lib/dialogStack.svelte.js';
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import { tooltip } from '#lib/actions/tooltip.js';
	import { loadAssets, findAsset } from '#lib/assetStore.svelte.js';
	import Select from '#lib/components/Select.svelte';
	import { vowStatus } from '#lib/commands/values.js';
	import { VOW_FORSAKE_STRESS, type Vow } from '#lib/types.js';
	import { forsakeVowHtml } from '#lib/vows.js';
	import { flushCharacterToApi } from '#lib/characterStore.svelte.js';
	import { getRelevantAbilities } from '#lib/assetMatcherStore.svelte.js';
	import { getActiveDebilityWarnings } from '#lib/debilityWarnings.js';
	import { isSourceEnabled } from '#lib/expansionStore.svelte.js';
	import MovePicker from './moves/MovePicker.svelte';
	import ActionRoll from './moves/ActionRoll.svelte';
	import SpellRoll from './moves/SpellRoll.svelte';
	import ProgressRoll from './moves/ProgressRoll.svelte';
	import OracleRoll from './moves/OracleRoll.svelte';
	import TableRoll from './moves/TableRoll.svelte';
	import NoRollMove from './moves/NoRollMove.svelte';

	// ---------------------------------------------------------------------------
	// Props
	// ---------------------------------------------------------------------------
	let {
		ctx = null,
		pctx = {},
		progressContext = {},
	}: {
		ctx: DiceCtx | null;
		pctx: PreconditionContext;
		progressContext?: Record<string, number>;
	} = $props();

	// ---------------------------------------------------------------------------
	// Internal state
	// ---------------------------------------------------------------------------
	// bits-ui Dialog open flag — the primitive owns everything else
	// (portal, overlay, Escape, focus trap). The `open()` / `close()`
	// public methods just flip this.
	let dialogOpen = $state(false);
	let stackDepth = $state(1);
	$effect(() => {
		if (!dialogOpen) return;
		stackDepth = pushDialog();
		return () => popDialog();
	});
	// Ref to the picker view's search input so `onOpenAutoFocus` can
	// land the caret there when the dialog opens in picker mode. The
	// default focus-trap otherwise lands on the DialogHeader's ✕
	// button — the first tabbable descendant.
	let searchInputEl = $state<HTMLInputElement | null>(null);
	let view = $state<'picker' | 'detail'>('picker');
	let selectedId = $state<string | null>(null);
	// The list view's search and filters: here, so they outlast a visit to a
	// move and back (MovePicker binds them).
	let search = $state('');
	let activeCategories = $state(new Set<string>());
	let rolling = $state(false);
	let hideDisabled = $state(false);
	let filtersOpen = $state(false);

	// Detail view state. Each kind of roll keeps its own inputs (the stat,
	// adds, mana, odds; moves/*.svelte); `detailKey` remounts it, so they
	// start afresh, whenever a move is opened.
	let detailKey = $state(0);
	// Endure Harm/Stress: the amount of harm/stress suffered. Defaults to the
	// active foe's rank when a move is opened, but is editable so the player can
	// set it "as appropriate to the situation" (a fall, a trap, no foe at all).
	let harmValue = $state(1);
	/** No-roll moves with a Use Move whose entry the app writes (a move with a
	 *  `logBody` has one too): Take a Hiatus from the character as it stands,
	 *  Forsake Your Vow by forsaking the chosen vow. */
	const USE_MOVES = new Set(['move/take-a-hiatus', 'move/forsake-your-vow']);
	/** The moves that take an amount of harm or stress, with − + and Apply. */
	const ENDURE_MOVES = new Set([
		'move/endure-harm',
		'move/endure-stress',
		'move/companion-endure-harm',
	]);
	// Whether the Apply button has already committed this harm to the character
	// (locks the amount and the button to prevent a double-apply). Reset when the
	// move is (re)opened.
	let harmApplied = $state(false);
	// Declared here (before progressValue, isOracleRollMove, oracleTable)
	// so all derived values that reference it are in TDZ-safe order.
	const selectedMove = $derived(selectedId ? (findMove(selectedId) ?? null) : null);
	const isEndureMove = $derived(!!selectedMove && ENDURE_MOVES.has(selectedMove.id));
	/** Companion Endure Harm: the harm comes off the companion chosen. */
	const isCompanionHarm = $derived(selectedMove?.id === 'move/companion-endure-harm');
	// The harm value that drives the harm-links: the editable input for Endure
	// Harm/Stress, otherwise the active foe's rank.
	const effectiveHarm = $derived(isEndureMove ? harmValue : pctx.foeHarm);
	// ── The vow or companion a move acts on (docs/command-language.md → Moves
	// that act on a vow or a companion). A move with `choose` asks for one
	// here; the choice binds `vow` or `companion` in the entry's links, and
	// Fulfill Your Vow rolls against that vow's progress.
	const chooseKind = $derived(
		selectedMove?.choose === 'vow' || selectedMove?.choose === 'companion'
			? (selectedMove.choose as 'vow' | 'companion')
			: null,
	);
	const vowOptions = $derived(
		((ctx?.data?.vows ?? []) as Vow[])
			.filter((v) => vowStatus(v) === 'active')
			.map((v) => ({
				value: v.id,
				label: `${v.name?.trim() || 'Unnamed vow'} (${v.difficulty.charAt(0).toUpperCase()}${v.difficulty.slice(1)})`,
			})),
	);
	const companionOptions = $derived(
		(ctx?.data?.assets ?? [])
			.filter((a) => findAsset(a.assetId)?.category === 'Companion')
			.map((a) => ({
				value: a.assetId,
				label:
					a.customValues?.['companion-name']?.trim() ||
					a.customValues?.['name']?.trim() ||
					findAsset(a.assetId)?.name ||
					a.assetId,
			})),
	);
	const chooseOptions = $derived(
		chooseKind === 'vow' ? vowOptions : chooseKind === 'companion' ? companionOptions : [],
	);
	/** What the picker shows; the first option until one is picked. */
	let picked = $state('');
	const chosenId = $derived(
		chooseOptions.some((o) => o.value === picked) ? picked : (chooseOptions[0]?.value ?? ''),
	);
	const chosenVow = $derived(
		chooseKind === 'vow'
			? ((ctx?.data?.vows ?? []) as Vow[]).find((v) => v.id === chosenId)
			: undefined,
	);
	const chosenVowId = $derived(chooseKind === 'vow' ? chosenId : '');
	const chosenCompanionId = $derived(chooseKind === 'companion' ? chosenId : '');
	/** What an entry's command links act on: the character, foe and
	 *  expedition it's made for, the vow or companion chosen, and Endure
	 *  Harm/Stress's amount (#lib/commands/links.ts). */
	function entryBinding(): LinkBinding {
		return {
			charId: ctx?.charId,
			foeId: getActiveFoeId() || undefined,
			expId: getActiveExpeditionId() || undefined,
			vowId: chosenVowId || undefined,
			companionId: chosenCompanionId || undefined,
			harm: isEndureMove ? harmValue : undefined,
		};
	}
	/** A log entry's HTML, its links bound to the entry: against a foe that
	 *  haunts (YRT), its Endure Harm links read Endure Stress (hauntLinks). */
	function bindEntry(html: string, entryId: string): string {
		return bindCommandLinks(pctx.foeHaunts ? hauntLinks(html) : html, entryId, entryBinding());
	}
	// Label + resource for the harm stepper (harm→health, stress→spirit).
	const harmWord = $derived(selectedMove?.id === 'move/endure-stress' ? 'Stress' : 'Harm');
	const progressValue = $derived.by(() => {
		// A move that asks for a vow rolls against its progress.
		if (chooseKind === 'vow') return Math.floor((chosenVow?.ticks ?? 0) / 4);
		const src = selectedMove?.progressSource ?? 'combat';
		const ticks = progressContext[src] ?? 0;
		return Math.floor(ticks / 4);
	});

	// Oracle roll move detection
	type OracleOddsEntry = { topRange: number; value: { odds: string; threshold: number } };
	const isOracleRollMove = $derived(
		!!(selectedMove && (selectedMove as Record<string, unknown>)['tableType'] === 'askOracle'),
	);
	const oracleTable = $derived(
		isOracleRollMove
			? (((selectedMove as Record<string, unknown>)['table'] as OracleOddsEntry[]) ?? [])
			: ([] as OracleOddsEntry[]),
	);

	// ---------------------------------------------------------------------------
	// Derived
	// ---------------------------------------------------------------------------
	const moves = $derived(getVisibleMoves());
	const categories = $derived(getVisibleMoveCategories());

	const relevantAbilities = $derived.by(() => {
		if (!selectedMove || !ctx) return [];
		return getRelevantAbilities(
			selectedMove.id,
			(ctx.data.assets as import('#lib/types.js').CharacterAsset[]) ?? [],
			findAsset,
		);
	});

	const debilityWarnings = $derived.by(() => {
		if (!selectedMove || !ctx) return [];
		return getActiveDebilityWarnings(selectedMove.id, ctx.data);
	});

	// ---------------------------------------------------------------------------
	// Category colour — from the extension manifest (each extension declares
	// its own tint on its moveCategories entry). Falls back to --text-accent
	// for unknown categories so nothing renders black.
	// ---------------------------------------------------------------------------
	function catColor(cat: string): string {
		return moveCategoryMeta(cat)?.color ?? 'var(--text-accent)';
	}

	/** Current numeric value of a character resource, or undefined if no ctx. */
	function resourceValue(key: string): number | undefined {
		if (!ctx) return undefined;
		return ((ctx.data as unknown as Record<string, unknown>)[key] as number) ?? 0;
	}

	// ---------------------------------------------------------------------------
	// Precondition check
	// ---------------------------------------------------------------------------
	function moveFailReason(m: MoveDefinition): string | null {
		return movePreconditionFailure(m.preconditions as string | undefined, ctx?.data, pctx);
	}

	/** Why a condition span's condition fails for the character, or null: an
	 *  option that doesn't apply now is dimmed, in the preview and the log. */
	function unmetFor(condition: string): string | null {
		return ctx ? firstPreconditionFailure(condition, ctx.data, pctx) : null;
	}

	// ---------------------------------------------------------------------------
	// Log text — the pure builders live in lib/moveRoll.ts
	// ---------------------------------------------------------------------------
	/** A roll's log title for this character, expedition and foe. */
	function resolveTitle(move: MoveDefinition, stat?: string): string {
		return moveLogTitle(
			move,
			{ character: ctx?.charName ?? '', expedition: pctx.expeditionName, foe: pctx.foeName },
			stat,
		);
	}

	// Resolve harm links for display in the dialog outcome preview.
	function displayHtml(html: string | undefined): string {
		if (!html) return '';
		return markUnmetConditions(
			resolveHarmLinks(moveMd(selectedMove, html), {
				moveId: selectedMove?.id,
				foeHarm: effectiveHarm,
				curHealth: resourceValue('health'),
				curSpirit: resourceValue('spirit'),
			}),
			unmetFor,
		);
	}

	// Trigger text, with Endure Harm/Stress harm-links resolved to the harm value
	// (plus the momentum-overflow split). Clicking a resolved link in the trigger
	// applies the harm (see handleDetailClick). Recomputes when the move or the
	// harm input changes, but reads health/spirit via untrack so applying the harm
	// doesn't re-split the still-visible trigger and wipe the struck-through marks.
	const resolvedTriggerHtml = $derived.by(() => {
		const m = selectedMove;
		if (!m) return '';
		let raw = moveMd(m, ((m as Record<string, unknown>).triggerPreamble as string) ?? m.trigger);
		// Forsaking a vow: Endure Stress at the chosen vow's rank.
		if (m.id === 'move/forsake-your-vow' && chosenVow)
			raw = raw.replace(
				'data-cmd="/move endure-stress"',
				`data-cmd="/move endure-stress ${VOW_FORSAKE_STRESS[chosenVow.difficulty]}"`,
			);
		if (!ENDURE_MOVES.has(m.id)) return raw;
		const harm = effectiveHarm; // tracked — recompute when the player edits the amount
		const companionId = chosenCompanionId; // tracked — and when another companion is picked
		return untrack(() =>
			resolveHarmLinks(raw, {
				moveId: m.id,
				foeHarm: harm,
				curHealth: resourceValue('health'),
				curSpirit: resourceValue('spirit'),
				curCompanionHealth: ctx
					? companionHealth(ctx.charId).find((c) => c.id === companionId)?.health
					: undefined,
			}),
		);
	});

	/**
	 * Apply the Endure Harm/Stress amount to the character: reduce health (harm)
	 * or spirit (stress) down to 0, overflowing the remainder to momentum — per
	 * the move's trigger. Locks afterwards to prevent a double-apply.
	 */
	function applyHarm() {
		if (!ctx || harmApplied || !isEndureMove) return;
		// The companion's: through the runner, which logs it and offers any
		// leftover as −momentum (cascadeRules → COMPANION_HEALTH_OVERFLOW).
		if (isCompanionHarm) {
			const r = runLink(`/companion.health-=${harmValue}`, entryBinding());
			reportCommandResult(r);
			if (r.ok) harmApplied = true;
			return;
		}
		// The character's: down to 0, and the rest off momentum, as the move
		// says. Two changes, each logged and through the rules (a typed
		// `/health-=harm` offers the rest as a link instead).
		const resource = selectedMove?.id === 'move/endure-stress' ? 'spirit' : 'health';
		const curVal = resourceValue(resource) ?? 0;
		const resourceLoss = Math.min(harmValue, curVal);
		const overflow = Math.max(0, harmValue - curVal);
		const who = { kind: 'character', id: ctx.charId } as const;
		if (resourceLoss > 0) changeValue(who, resource, { by: -resourceLoss });
		if (overflow > 0) changeValue(who, 'momentum', { by: -overflow });
		harmApplied = true;
	}

	// ---------------------------------------------------------------------------
	// Public API
	// ---------------------------------------------------------------------------
	export function open(moveId?: string, harm?: number) {
		// Pre-warm the Wilhelm scream buffer so a miss outcome doesn't
		// have to wait on the fetch (idempotent — cached after first call).
		preloadMissScream();
		picked = '';
		if (moveId) {
			selectedId = moveId;
			view = 'detail';
			if (ENDURE_MOVES.has(moveId)) {
				// A link that carries an explicit amount (e.g. forsaking a vow →
				// Endure Stress at the vow's rank) overrides the active-foe default.
				harmValue = harm ?? pctx.foeHarm ?? 1;
				harmApplied = false;
			}
		} else {
			view = 'picker';
			selectedId = null;
		}
		search = '';
		activeCategories = new Set();
		detailKey++;
		loadMoves();
		loadAssets();
		dialogOpen = true;
	}

	export function close() {
		dialogOpen = false;
	}

	// ---------------------------------------------------------------------------
	// Navigation
	// ---------------------------------------------------------------------------
	function selectMove(m: MoveDefinition, harm?: number) {
		selectedId = m.id;
		picked = '';
		view = 'detail';
		detailKey++;
		if (ENDURE_MOVES.has(m.id)) {
			harmValue = harm ?? pctx.foeHarm ?? 1;
			harmApplied = false;
		}
	}

	function backToPicker() {
		view = 'picker';
	}

	/** Click delegation inside the detail view: trigger harm links + move-link nav. */
	function handleDetailClick(e: MouseEvent) {
		const target = e.target as HTMLElement;
		const link = target.closest('a.cmd-link') as HTMLElement | null;
		if (!link || link.closest('s')) return;
		e.preventDefault();
		const { cmd } = readCommandLink(link);
		const verb = linkVerb(cmd);
		// A move's link opens that move here.
		if (verb?.verb === 'move') {
			const m = verb.arg.match(/^(.*?)(?:\s+(\d+))?$/);
			const id = `move/${(m?.[1] ?? '').trim().toLowerCase().replace(/\s+/g, '-')}`;
			const targetMove = findMove(id);
			if (targetMove) selectMove(targetMove, m?.[2] ? Number(m[2]) : undefined);
			return;
		}
		if (verb?.verb === 'oracle') {
			reportCommandResult(runLink(cmd, {}));
			return;
		}
		// A value link in the trigger (Endure Harm's, say) applies to the
		// character on a click, and is struck so it can't be applied twice (the
		// trigger HTML is snapshotted, so this survives — see
		// resolvedTriggerHtml). Outcome previews stay read-only: those are
		// committed by rolling, then clicked in the log.
		if (!link.closest('.md-trigger') || !ctx) return;
		const r = runLink(cmd, entryBinding());
		if (r.spend) {
			const struck = document.createElement('s');
			struck.className = 'resource-spent';
			struck.textContent = link.textContent;
			link.replaceWith(struck);
		}
		reportCommandResult(r);
	}

	// ---------------------------------------------------------------------------
	// Action Roll (1d6 + stat + adds vs 2d10)
	// ---------------------------------------------------------------------------
	async function doActionRoll(stat: string, adds: number) {
		if (rolling || !ctx || !selectedMove) return;
		rolling = true;

		// Number(): imported data is untrusted, and both values go into log HTML.
		const sVal = Number((ctx.data as unknown as Record<string, unknown>)[stat]) || 0;
		const aDie = rollDie(6);
		const c1 = rollDie(10);
		const c2 = rollDie(10);
		const mom = Number(ctx.data.momentum) || 0;

		// Momentum cancellation
		const cancelled = mom < 0 && Math.abs(mom) === aDie;
		const effective = cancelled ? 0 : aDie;
		// A modifier waiting for this roll (YRT's Confusion): taken once.
		const nextRoll = takeCharacterNextRoll(ctx.charId);
		const action = actionScore(effective, sVal, adds + nextRoll);
		const total = action.score;

		const hits1 = total > c1;
		const hits2 = total > c2;
		const isMatch = c1 === c2;

		// Pre-generate entry id for link enrichment
		const entryId = crypto.randomUUID();

		// Build log HTML
		const statLabel = stat.charAt(0).toUpperCase() + stat.slice(1);
		const parts: string[] = [
			actionRollHtml({
				actionDie: aDie,
				cancelled,
				momentum: mom,
				stat,
				statValue: sVal,
				adds,
				nextRoll,
				action,
				c1,
				c2,
			}),
			outcomeHeaderHtml(hits1, hits2, isMatch),
			matchNoteHtml(hits1, hits2, isMatch),
		];

		// The stat goes with it so Delve the Depths' weak-hit oracle opens on
		// the stat's column; it's saved with the roll for a burn to do the same.
		parts.push(
			moveOutcomeBlock(selectedMove, hits1, hits2, {
				foeHarm: effectiveHarm,
				curHealth: resourceValue('health'),
				curSpirit: resourceValue('spirit'),
				stat,
				unmet: unmetFor,
			}),
		);

		// On a miss for a character move, offer +1 failure (Delve-only mechanic)
		if (!hits1 && !hits2 && isSourceEnabled('delve')) {
			parts.push(
				`<div class="move-failure-row">` +
					commandLinkHtml('+1 failure', '/failures++', { charId: ctx.charId }) +
					`</div>`,
			);
		}

		// Bound in one piece, so each link's place in the entry is its own.
		const html = bindEntry(parts.join(''), entryId);

		close();
		await animateDice([
			{ sides: 6, value: aDie },
			{ sides: 10, value: c1 },
			{ sides: 10, value: c2 },
		]);
		if (!hits1 && !hits2) void playMissScream();
		// Tag the active foe/expedition id when this move's title references it, so
		// the story preface scan can match those entities exactly (not just by name).
		const titleTpl = selectedMove.logTitle ?? '';
		const foeId = titleTpl.includes('{foe}') ? getActiveFoeId() : '';
		const expeditionId = titleTpl.includes('{expedition}') ? getActiveExpeditionId() : '';
		appendLog(resolveTitle(selectedMove, statLabel), html, entryId, undefined, {
			moveId: selectedMove.id,
			actionScore: total,
			c1,
			c2,
			charId: ctx.charId,
			stat,
			...(foeId ? { foeId } : {}),
			...(expeditionId ? { expeditionId } : {}),
			bind: entryBinding(),
		});

		// Burn momentum suggestion: auto-append a clickable log entry when burn would improve outcome.
		// Consistent with overflow/floor/debility cascade pattern — player decides whether to click.
		const burn = burnMomentumOffer({ momentum: mom, cancelled, c1, c2, hits1, hits2 });
		if (burn) {
			const burnEntryId = crypto.randomUUID();
			const burnHtml = burnMomentumHtml({
				rollEntryId: entryId,
				charId: ctx.charId,
				momentum: mom,
				reset: momentumReset(ctx.data),
				...burn,
			});
			appendLog(BURN_MOMENTUM_TITLE, bindCommandLinks(burnHtml, burnEntryId), burnEntryId);
		}

		// The content packs' roll rules (YRT's escalating foes on a miss).
		runRollRules({
			moveId: selectedMove.id,
			kind: 'action',
			hits1,
			hits2,
			match: isMatch,
			charId: ctx.charId,
			bind: entryBinding(),
		});

		rolling = false;
	}

	// ---------------------------------------------------------------------------
	// Progress Roll (progress score vs 2d10)
	// ---------------------------------------------------------------------------
	async function doProgressRoll(adds: number) {
		if (rolling || !selectedMove) return;
		rolling = true;

		const total = progressValue + adds;
		const c1 = rollDie(10);
		const c2 = rollDie(10);
		const hits1 = total > c1;
		const hits2 = total > c2;
		const isMatch = c1 === c2;

		// Initiative downgrade (Lodestar flexible End the Fight): if the move opts
		// in and the character does NOT have initiative, count a strong hit as a
		// weak hit and a weak hit as a miss. eh1/eh2 are the effective (possibly
		// downgraded) hits that drive the logged outcome; the raw dice are still
		// shown in the roll line.
		const {
			hits1: eh1,
			hits2: eh2,
			downgraded,
		} = applyInitiativeDowngrade(hits1, hits2, {
			enabled: !!selectedMove.initiativeDowngrade,
			initiative: pctx.initiative ?? 0,
		});

		// Pre-generate entry id for link enrichment
		const entryId = crypto.randomUUID();

		const parts: string[] = [
			progressRollHtml(progressValue, adds, c1, c2),
			outcomeHeaderHtml(eh1, eh2, isMatch),
		];
		if (downgraded) {
			parts.push(
				'<div class="roll-match-note">Downgraded — you did not have initiative (strong hit counts as weak, weak hit as miss).</div>',
			);
		}
		parts.push(matchNoteHtml(eh1, eh2, isMatch));

		parts.push(
			moveOutcomeBlock(selectedMove, eh1, eh2, {
				foeHarm: effectiveHarm,
				curHealth: resourceValue('health'),
				curSpirit: resourceValue('spirit'),
				unmet: unmetFor,
			}),
		);

		const html = bindEntry(parts.join(''), entryId);

		close();
		await animateDice([
			{ sides: 10, value: c1 },
			{ sides: 10, value: c2 },
		]);
		if (!eh1 && !eh2) void playMissScream();
		appendLog(resolveTitle(selectedMove), html, entryId);
		runRollRules({
			moveId: selectedMove.id,
			kind: 'progress',
			hits1: eh1,
			hits2: eh2,
			match: isMatch,
			charId: ctx?.charId,
			bind: entryBinding(),
		});

		rolling = false;
	}

	// ---------------------------------------------------------------------------
	// Spell Roll (1d6 + adds vs difficulty + 1d10) — Cast Conclave Ritual
	// ---------------------------------------------------------------------------
	async function doSpellRoll({
		adds,
		mana,
		difficulty: diff,
	}: {
		adds: number;
		mana: number;
		difficulty: number;
	}) {
		if (rolling || !ctx || !selectedMove) return;
		rolling = true;

		const aDie = rollDie(6);
		const c1 = rollDie(10);
		const total = aDie + adds + mana;

		const hitsDiff = total > diff;
		const hitsC1 = total > c1;

		const entryId = crypto.randomUUID();
		const parts: string[] = [];

		parts.push(
			spellRollHtml({ actionDie: aDie, adds, mana, difficulty: diff, c1 }),
			outcomeHeaderHtml(hitsDiff, hitsC1),
		);

		// Build body: outcome text + mandatory mana cost (always spent)
		let bodyHtml = moveOutcomeBlock(selectedMove, hitsDiff, hitsC1, {
			foeHarm: effectiveHarm,
			curHealth: resourceValue('health'),
			curSpirit: resourceValue('spirit'),
			unmet: unmetFor,
		});
		if (mana > 0) {
			bodyHtml += `<div class="move-outcome">${commandLinkHtml(`-${mana} mana`, `/mana-=${mana}`)} committed.</div>`;
		}
		if (bodyHtml) {
			bodyHtml = bindEntry(bodyHtml, entryId);
			parts.push(bodyHtml);
		}

		const html = parts.join('');

		close();
		await animateDice([
			{ sides: 6, value: aDie },
			{ sides: 10, value: c1 },
		]);
		if (!hitsDiff && !hitsC1) void playMissScream();
		appendLog(resolveTitle(selectedMove), html, entryId);
		rolling = false;
	}

	async function doAskOracle(entry: OracleOddsEntry) {
		if (rolling || !oracleTable.length) return;
		rolling = true;
		const { odds, threshold } = entry.value;
		const roll = rollDie(100);
		const html = askOracleHtml(roll, odds, threshold);
		const [tensV, onesV] = d100Faces(roll);
		close();
		await animateDice([
			{ sides: 10, value: tensV, color: DIE_BLACK },
			{ sides: 10, value: onesV, color: DIE_WHITE },
		]);
		appendLog(
			selectedMove
				? resolveTitle(selectedMove)
				: ctx
					? `${ctx.charName} \u2014 Ask the Oracle`
					: 'Ask the Oracle',
			html,
			crypto.randomUUID(),
		);
		rolling = false;
	}

	async function doTableRoll() {
		if (rolling || !selectedMove) return;
		rolling = true;
		type TableEntry = { topRange: number; value: string };
		const raw = (selectedMove as Record<string, unknown>)['table'] as TableEntry[] | undefined;
		if (!raw?.length) {
			rolling = false;
			return;
		}
		const entryId = crypto.randomUUID();
		const roll = rollDie(100);
		const found = raw.find((e) => roll <= e.topRange) ?? raw[raw.length - 1];
		const rendered = moveMd(selectedMove, found.value);
		const enriched = bindEntry(rendered, entryId);
		// A d100 table roll is an oracle-style roll — match the oracle log format
		// (`Roll: d100 → N`) rather than the action-die bracket format.
		const html = tableRollHtml(roll, enriched);
		const [tensV, onesV] = d100Faces(roll);
		close();
		await animateDice([
			{ sides: 10, value: tensV, color: DIE_BLACK },
			{ sides: 10, value: onesV, color: DIE_WHITE },
		]);
		appendLog(resolveTitle(selectedMove), html, entryId);
		rolling = false;
	}

	async function doApplyNoRollMove() {
		if (!ctx || !selectedMove) return;

		// Forsake Your Vow: the chosen vow is forsaken, and the entry carries
		// Endure Stress at its rank, as the vow card's Forsake writes.
		if (selectedMove.id === 'move/forsake-your-vow') {
			const vow = chosenVow;
			if (!vow) return;
			vow.status = 'forsaken';
			flushCharacterToApi(ctx.charId);
			const entryId = crypto.randomUUID();
			const enriched = bindEntry(forsakeVowHtml(vow), entryId);
			close();
			appendLog(resolveTitle(selectedMove), enriched, entryId);
			return;
		}

		// Take a Hiatus: the log body comes from the character as it stands.
		if (selectedMove.id === 'move/take-a-hiatus') {
			const entryId = crypto.randomUUID();
			const body = takeAHiatusHtml(
				ctx.data as unknown as Record<string, unknown>,
				momentumReset(ctx.data),
				companionHealth(ctx.charId),
			);
			const enriched = bindEntry(body, entryId);
			close();
			appendLog(resolveTitle(selectedMove), enriched, entryId);
			return;
		}

		const logBody = selectedMove['logBody'] as string | undefined;
		if (!logBody) return;

		const entryId = crypto.randomUUID();
		// logBody is authored in the same markdown + `[label](scheme:args)` DSL as
		// the outcome text, so render it to HTML before enriching its links.
		const enriched = bindEntry(renderRich(logBody), entryId);
		close();
		appendLog(resolveTitle(selectedMove), enriched, entryId);
	}
</script>

<!-- What every kind of move shows, handed to its roll component
     (moves/*.svelte): above its inputs, the trigger, the vow or companion
     chooser and Endure Harm's amount; below them, the notes; and in the
     footer, the relevant assets and debilities. -->
{#snippet detailLead()}
	{#if selectedMove}
		<!-- Trigger text -->
		<div class="md-trigger" class:applied={isEndureMove && harmApplied}>
			{@html resolvedTriggerHtml}
		</div>

		<!-- A move that acts on a vow or a companion asks which. -->
		{#if chooseKind && ctx}
			<div class="md-choose-row" data-tour="move-choose">
				<span class="md-harm-label">{chooseKind === 'vow' ? 'Vow' : 'Companion'}</span>
				{#if chooseOptions.length}
					<Select
						value={chosenId}
						options={chooseOptions}
						ariaLabel={chooseKind === 'vow' ? 'Vow' : 'Companion'}
						class="md-choose-select"
						onchange={(v) => (picked = String(v))}
					/>
				{:else}
					<span class="md-harm-hint"
						>{chooseKind === 'vow' ? 'No active vow.' : 'No companion.'}</span
					>
				{/if}
			</div>
		{/if}

		<!-- Endure Harm/Stress: how much harm/stress this blow deals. Defaults to
     the foe's harm (its rank's, or an escalating foe's as it stands);
     editable for "as appropriate to the situation". The
     Apply button commits it to the character; then roll. -->
		{#if isEndureMove}
			<div class="md-harm-row" data-tour="move-harm">
				<span class="md-harm-label">{harmWord}</span>
				<button
					class="md-adj"
					onclick={() => (harmValue = Math.max(1, harmValue - 1))}
					disabled={harmValue <= 1 || harmApplied}
					aria-label="Decrease {harmWord.toLowerCase()}">−</button
				>
				<span class="md-harm-val">{harmValue}</span>
				<button
					class="md-adj"
					onclick={() => (harmValue = Math.min(10, harmValue + 1))}
					disabled={harmValue >= 10 || harmApplied}
					aria-label="Increase {harmWord.toLowerCase()}">+</button
				>
				<button
					class="md-harm-apply"
					class:applied={harmApplied}
					onclick={applyHarm}
					disabled={harmApplied || !ctx}
					use:tooltip={harmApplied
						? 'Harm applied'
						: `Apply ${harmValue} ${harmWord.toLowerCase()} to ${isCompanionHarm ? (companionOptions.find((o) => o.value === chosenCompanionId)?.label ?? 'the companion') : 'the character'}`}
				>
					{harmApplied ? 'Applied ✓' : 'Apply'}
				</button>
				<span class="md-harm-hint">foe's harm, or as appropriate</span>
			</div>
		{/if}
	{/if}
{/snippet}

{#snippet detailNotes()}
	<!-- Notes -->
	{#if selectedMove?.notes}
		<div class="md-notes">
			<div class="md-notes-text">{@html moveMd(selectedMove, selectedMove.notes)}</div>
		</div>
	{/if}
{/snippet}

{#snippet detailAside()}
	<!-- Relevant Assets -->
	{#if ctx && relevantAbilities.length > 0}
		<div class="md-relevant-assets">
			<span class="md-relevant-label">Relevant Assets</span>
			<div class="md-relevant-tags">
				{#each relevantAbilities as ra (`${ra.assetId}-${ra.abilityIndex}`)}
					<div
						class="md-relevant-tag"
						use:tooltip={{ text: stripHtml(ra.abilityText), placement: 'above' }}
					>
						<span class="md-relevant-check">✓</span>
						{ra.assetName} #{ra.abilityIndex + 1}
					</div>
				{/each}
			</div>
		</div>
	{/if}

	<!-- Debility Warnings -->
	{#if ctx && debilityWarnings.length > 0}
		<div class="md-debility-bar">
			<span class="md-debility-label">Debilities</span>
			<div class="md-debility-tags">
				{#each debilityWarnings as w (w.key)}
					<div class="md-debility-tag" use:tooltip={{ text: w.penalty, placement: 'above' }}>
						{w.label}
					</div>
				{/each}
			</div>
		</div>
	{/if}
{/snippet}

<!-- =========================================================================
     Dialog — bits-ui Dialog primitive. Portals into `document.body`,
     manages Escape / focus trap / body scroll lock automatically.
     ========================================================================= -->
<Dialog.Root bind:open={dialogOpen}>
	<Dialog.Portal>
		<Dialog.Overlay class="dialog-overlay md-overlay" style="z-index: {overlayZ(stackDepth)}" />
		<Dialog.Content
			class="moves-dialog"
			style="z-index: {contentZ(stackDepth)}"
			onOpenAutoFocus={(e) => {
				// bits-ui's default focus-trap lands on the first tabbable
				// descendant — the DialogHeader's ✕ button. In picker view
				// jump straight to the search input so the user can start
				// typing immediately. Detail view keeps default behavior
				// (focus lands on the Back button, which is fine there).
				if (view === 'picker') {
					e.preventDefault();
					searchInputEl?.focus();
				}
			}}
		>
			{#if view === 'picker'}
				<MovePicker
					{moves}
					{categories}
					bind:search
					bind:active={activeCategories}
					bind:filtersOpen
					bind:hideDisabled
					bind:inputEl={searchInputEl}
					failReason={moveFailReason}
					{catColor}
					onselect={selectMove}
					onclose={close}
				/>
			{:else if view === 'detail' && selectedMove}
				<DialogHeader title={selectedMove.name} detail>
					{#snippet leading()}
						<span
							class="md-header-icon"
							aria-hidden="true"
							style:--ccolor={catColor(selectedMove.category)}
						>
							{@html moveCategoryIcon(selectedMove.category)}
						</span>
					{/snippet}
					{#snippet trailing()}
						<span class="md-category-badge" style:--ccolor={catColor(selectedMove.category)}>
							{selectedMove.category}
						</span>
					{/snippet}
				</DialogHeader>

				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
				<div class="md-body md-body--detail" role="region" onclick={handleDetailClick}>
					{#key detailKey}
						{#if hasRollableStats(selectedMove)}
							<ActionRoll
								move={selectedMove}
								{ctx}
								{rolling}
								fail={moveFailReason(selectedMove)}
								display={displayHtml}
								lead={detailLead}
								notes={detailNotes}
								aside={detailAside}
								onroll={doActionRoll}
								onback={backToPicker}
								onclose={close}
							/>
						{:else if isSpellRollMove(selectedMove)}
							<SpellRoll
								move={selectedMove}
								{ctx}
								{rolling}
								ritualAssets={pctx.ritualAssets ?? []}
								display={displayHtml}
								lead={detailLead}
								notes={detailNotes}
								aside={detailAside}
								onroll={doSpellRoll}
								onback={backToPicker}
								onclose={close}
							/>
						{:else if isProgressMove(selectedMove)}
							<ProgressRoll
								move={selectedMove}
								progress={progressValue}
								{rolling}
								display={displayHtml}
								lead={detailLead}
								notes={detailNotes}
								aside={detailAside}
								onroll={doProgressRoll}
								onback={backToPicker}
								onclose={close}
							/>
						{:else if isOracleRollMove}
							<OracleRoll
								table={oracleTable}
								{rolling}
								lead={detailLead}
								notes={detailNotes}
								aside={detailAside}
								onroll={doAskOracle}
								onback={backToPicker}
								onclose={close}
							/>
						{:else if isTableRollMove(selectedMove)}
							<TableRoll
								move={selectedMove}
								{ctx}
								{rolling}
								display={displayHtml}
								lead={detailLead}
								notes={detailNotes}
								aside={detailAside}
								onroll={doTableRoll}
								onback={backToPicker}
								onclose={close}
							/>
						{:else}
							<!-- What's left takes no roll (isNoRollMove). -->
							<NoRollMove
								move={selectedMove}
								usable={!!selectedMove['logBody'] || USE_MOVES.has(selectedMove.id)}
								useDisabled={selectedMove.id === 'move/forsake-your-vow' && !chosenVow}
								display={displayHtml}
								lead={detailLead}
								notes={detailNotes}
								aside={detailAside}
								onuse={doApplyNoRollMove}
								onback={backToPicker}
								onclose={close}
							/>
						{/if}
					{/key}
				</div>
			{/if}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>

<style>
	/* ── Dialog shell — bits-ui Dialog.Content ────────────────────────────
	   Portalled to <body>, so the class passes through the component
	   boundary and has to be scoped globally. The shell is a plain
	   position:fixed div (not top-layer), which unblocks a few things
	   the old native <dialog> couldn't do — `dvh` is fine here, and
	   inner popovers no longer need `portalTo={dialogEl}` since
	   there's no top-layer to escape from. */
	:global(.moves-dialog) {
		display: flex;
		flex-direction: column;
		position: fixed;
		top: 8vh;
		left: 50%;
		transform: translateX(-50%);
		width: min(640px, calc(100vw - 1rem));
		/* Definite height — fit-content + max-height collapses the flex:1 body
		   to near-zero on mobile (dialog only shows header + search bar). */
		height: min(84vh, 720px);
		background: var(--bg-card);
		color: var(--text);
		border-radius: 10px;
		box-shadow:
			0 16px 48px #00000070,
			0 0 0 1px var(--border-mid);
		outline: none;
		overflow: hidden;
	}
	/* z-index is set inline via dialogStack — see <script>. */

	/* ── Header ─────────────────────────────────────────────────────────── */
	.md-category-badge {
		font-family: var(--font-ui);
		font-size: 0.6rem;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--ccolor, var(--text-dimmer));
		border: 1px solid color-mix(in srgb, var(--ccolor, var(--border)) 40%, transparent);
		border-radius: 10px;
		padding: 2px 7px;
		flex-shrink: 0;
		white-space: nowrap;
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	/* Detail-header leading glyph — the category icon next to the move name,
	   tinted with the category colour (matches the asset card's name icon). */
	.md-header-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 16px;
		height: 16px;
		flex-shrink: 0;
		color: var(--ccolor, var(--text-accent));
	}
	.md-header-icon :global(svg) {
		width: 16px;
		height: 16px;
		fill: currentColor;
	}

	/* ── Scrollable body ─────────────────────────────────────────────────── */
	:global(.moves-dialog .md-body) {
		flex: 1;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 10px 14px;
		min-height: 0;
	}
	.md-body--detail {
		display: flex;
		flex-direction: column;
		gap: 0;
		overflow: hidden;
		padding: 0;
	}

	:global(.moves-dialog .md-detail-scroll) {
		flex: 1;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 10px 14px;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	:global(.moves-dialog .md-detail-footer) {
		flex-shrink: 0;
		border-top: 1px solid var(--border);
		padding: 10px 14px;
		display: flex;
		flex-direction: column;
		gap: 8px;
		background: var(--bg-card);
	}

	:global(.moves-dialog .md-footer-top) {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
	}

	:global(.moves-dialog .md-footer-btns) {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 8px;
	}

	/* ── Detail view ─────────────────────────────────────────────────────── */
	.md-trigger {
		font-family: var(--font-ui);
		font-size: 0.78rem;
		color: var(--text-muted);
		line-height: 1.5;
	}
	.md-trigger :global(strong) {
		color: var(--text);
		font-weight: 600;
	}
	.md-trigger :global(a) {
		cursor: pointer;
		color: var(--text-accent);
	}
	.md-trigger :global(ul),
	.md-trigger :global(ol) {
		margin: 4px 0;
		padding-left: 1.5em;
	}
	.md-trigger :global(li) {
		margin-bottom: 3px;
	}

	/* ── Stat picker ─────────────────────────────────────────────────────── */
	:global(.moves-dialog .md-stat-list) {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	:global(.moves-dialog .md-stat-row-btn) {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 5px 8px;
		background: var(--bg-control);
		border: 1px solid var(--border);
		border-radius: 5px;
		cursor: pointer;
		color: var(--text-muted);
		font-family: var(--font-ui);
		transition:
			background 0.12s,
			border-color 0.12s;
		text-align: left;
	}
	:global(.moves-dialog .md-stat-row-btn:hover:not(:disabled):not(.selected)) {
		background: var(--bg-hover);
		border-color: var(--border-mid);
	}
	:global(.moves-dialog .md-stat-row-btn.selected) {
		background: color-mix(in srgb, var(--scolor) 10%, var(--bg-control));
		border-color: var(--scolor);
	}
	:global(.moves-dialog .md-stat-row-btn:disabled) {
		opacity: 0.4;
		cursor: not-allowed;
	}

	:global(.moves-dialog .md-stat-check) {
		width: 16px;
		flex-shrink: 0;
		font-size: 0.7rem;
		color: var(--scolor);
		text-align: center;
	}

	:global(.moves-dialog .md-sdesc) {
		flex: 1;
		font-family: var(--font-ui);
		font-size: 0.78rem;
		color: var(--text-muted);
		line-height: 1.3;
	}

	/* ── Action row (adds + roll button) ─────────────────────────────────── */
	:global(.moves-dialog .md-adds-row) {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	:global(.moves-dialog .md-adds-label) {
		font-family: var(--font-ui);
		font-size: 0.75rem;
		color: var(--text-muted);
		min-width: 28px;
	}
	:global(.moves-dialog .md-adj) {
		width: 22px;
		height: 22px;
		padding: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: 3px;
		cursor: pointer;
		font-size: 0.9rem;
		font-family: var(--font-ui);
		color: var(--text);
		line-height: 1;
	}
	:global(.moves-dialog .md-adj:disabled) {
		opacity: 0.35;
		cursor: not-allowed;
	}
	:global(.moves-dialog .md-adj:not(:disabled):hover) {
		background: var(--bg-hover);
		border-color: var(--border-mid);
	}

	:global(.moves-dialog .md-adds-val) {
		min-width: 28px;
		text-align: center;
		font-family: var(--font-ui);
		font-size: 0.9rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		color: var(--text);
	}
	:global(.moves-dialog .md-adds-val.positive) {
		color: var(--color-success);
	}
	:global(.moves-dialog .md-adds-val.negative) {
		color: var(--color-danger);
	}

	/* ── Endure Harm/Stress amount stepper ───────────────────────────────── */
	.md-harm-row {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 8px 0 2px;
	}
	.md-harm-label {
		font-family: var(--font-ui);
		font-size: 0.72rem;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.md-harm-val {
		min-width: 22px;
		text-align: center;
		font-family: var(--font-ui);
		font-size: 0.95rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		color: var(--color-danger);
	}
	.md-harm-hint {
		font-family: var(--font-ui);
		font-size: 0.66rem;
		font-style: italic;
		color: var(--text-dimmer);
		margin-left: 2px;
	}
	.md-harm-apply {
		padding: 3px 10px;
		border: 1px solid var(--color-danger);
		border-radius: 3px;
		background: var(--bg-control);
		color: var(--color-danger);
		font-family: var(--font-ui);
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		cursor: pointer;
		white-space: nowrap;
	}
	.md-harm-apply:not(:disabled):hover {
		background: var(--bg-hover);
	}
	.md-harm-apply.applied {
		border-color: var(--border);
		color: var(--color-success);
	}
	.md-harm-apply:disabled {
		cursor: default;
		opacity: 0.85;
	}

	/* Endure Harm/Stress damage amounts in the trigger — descriptive (the Apply
	   button commits them), struck once applied. */
	.md-trigger :global(.harm-amount) {
		color: var(--color-danger);
		font-weight: 600;
	}
	.md-trigger.applied :global(.harm-amount) {
		color: var(--text-dimmer);
		font-weight: 400;
		text-decoration: line-through;
	}

	/* ── Progress row ────────────────────────────────────────────────────── */

	/* ── Roll button ─────────────────────────────────────────────────────── */
	:global(.moves-dialog .md-roll-btn) {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 5px 16px;
	}
	/* Roll status — left side of footer-btns row, expands to fill space */
	:global(.moves-dialog .md-roll-status) {
		flex: 1;
		min-width: 0;
		text-align: left;
		font-family: var(--font-ui, monospace);
		font-size: 0.864rem;
		color: var(--text-muted);
		font-style: italic;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		padding: 0 6px;
	}
	/* Inline die icons inside roll status formula (injected via @html) */
	:global(.rs-die) {
		width: 1em;
		height: 1em;
		display: inline;
		vertical-align: -0.15em;
	}

	/* The vow or companion a move acts on. */
	.md-choose-row {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 8px 0 4px;
	}
	.md-choose-row :global(.md-choose-select) {
		flex: 1;
		min-width: 0;
	}

	/* ── Notes ────────────────────────────────────────────────────────────── */
	.md-notes {
		border-top: 1px solid var(--border);
		padding-top: 8px;
	}
	.md-notes-text {
		font-family: var(--font-ui);
		font-size: 0.72rem;
		color: var(--text-dimmer);
		line-height: 1.5;
		/* Plain by default — emphasis comes from markdown (`*italic*` → <em>), not
		   a blanket font-style on the whole note. */
	}
	.md-notes-text :global(p) {
		margin: 0 0 4px;
	}
	.md-notes-text :global(p:last-child) {
		margin-bottom: 0;
	}

	:global(.moves-dialog .md-adds-label--gap) {
		margin-left: 0.65rem;
	}

	:global(.moves-dialog .md-roll-btn--spell) {
		flex: 0 0 auto;
		margin-left: auto;
	}

	/* ── Relevant Assets — tag row ───────────────────────────────────────── */
	.md-relevant-assets {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
	}

	.md-relevant-label {
		font-family: var(--font-ui);
		font-size: 0.62rem;
		font-weight: 600;
		letter-spacing: 0.07em;
		text-transform: uppercase;
		color: var(--text-dimmer);
		white-space: nowrap;
		flex-shrink: 0;
	}

	.md-relevant-tags {
		display: flex;
		flex-wrap: wrap;
		gap: 5px;
	}

	.md-relevant-tag {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 3px 9px 3px 7px;
		border-radius: 10px;
		border: 1px solid var(--border-mid);
		background: var(--bg-inset);
		font-family: var(--font-ui);
		font-size: 0.72rem;
		font-weight: 500;
		color: var(--text-muted);
		cursor: default;
		transition:
			border-color 0.12s,
			color 0.12s,
			background 0.12s;
	}
	.md-relevant-tag:hover {
		border-color: var(--text-accent);
		color: var(--text);
		background: color-mix(in srgb, var(--text-accent) 8%, var(--bg-inset));
	}

	.md-relevant-check {
		font-size: 0.65rem;
		color: var(--color-success, #34d399);
		flex-shrink: 0;
	}

	/* ── Debility warning bar ──────────────────────────────────────────── */
	.md-debility-bar {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
	}

	.md-debility-label {
		font-family: var(--font-ui);
		font-size: 0.62rem;
		font-weight: 600;
		letter-spacing: 0.07em;
		text-transform: uppercase;
		color: var(--color-danger);
		white-space: nowrap;
		flex-shrink: 0;
	}

	.md-debility-tags {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}

	.md-debility-tag {
		display: inline-flex;
		align-items: center;
		padding: 2px 6px;
		border-radius: 4px;
		border: 1px solid var(--color-danger);
		background: color-mix(in srgb, var(--color-danger) 12%, transparent);
		font-family: var(--font-ui);
		font-size: 0.6rem;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--color-danger);
		cursor: default;
	}
</style>
