<script lang="ts">
	/**
	 * CharactersArea (v2 prototype) — Characters deck stage.
	 *
	 * Layout:
	 *   ┌─────────────────────────────────────────────────────┐
	 *   │ Header: "Characters"                                │
	 *   ├──────┬──────────────────────────────────────────────┤
	 *   │      │  Active card tab strip [Background|Core|Vows]│
	 *   │ Spine│  ┌────────────────────────────────────────┐  │
	 *   │ strip│  │  Active card content                   │  │
	 *   │ ───  │  │                                        │  │
	 *   │ char1│  └────────────────────────────────────────┘  │
	 *   │ char2│  Asset strip ▒▒▒ ▒▒▒ ▒▒▒                   │
	 *   └──────┴──────────────────────────────────────────────┘
	 *
	 * "Active character" is the front-of-deck. Click a spine to bring its deck
	 * to the front. Asset tabs are tucked under the bottom of the active card;
	 * clicking one opens the v1 AssetCard in a dismissible dialog.
	 */
	import { untrack } from 'svelte';
	import LoadingSpinner from '#lib/components/LoadingSpinner.svelte';
	import {
		getCharacters,
		isCharacterLoading,
		isCharacterLoaded,
		createCharacter,
		deleteCharacter,
		flushCharacterToApi,
		setPartyFields,
	} from '#lib/characterStore.svelte.js';
	import { setActiveDiceCtx } from '#lib/diceContext.svelte.js';
	import { getActiveCharacterId, setActiveCharacterId } from '#lib/activeContext.svelte.js';
	import { createDebouncedSave } from '#lib/debouncedSave.js';
	import { initialSelection, rememberSelection } from '#lib/rememberedSelection.js';
	import { tooltip } from '#lib/actions/tooltip.js';
	import { rollOracle, getOracles, findOracle } from '#lib/oracleStore.svelte.js';
	import { oracleResultLogHtml } from '#lib/oracleLog.js';
	import {
		NAME_ORACLES,
		defaultRandomizeFlags,
		rollCharacterRandomizations,
		randomizationsAsMarkdown,
		logCreateRolls,
		rollYrtTouchedFeatures,
		touchedFeaturesLogHtml,
		touchedFeaturesMd,
		type CharacterRandomizeFlags,
	} from '#lib/characterRollups.js';
	import RandomizeBlock from '#lib/components/RandomizeBlock.svelte';
	import CharacterFields from '#lib/components/CharacterFields.svelte';
	import {
		characterFieldGroups,
		clearHiddenCharacterFields,
		fieldShown,
		fieldValue,
		findCharacterField,
		rollCharacterField,
		valueLabel,
		type ResolvedField,
	} from '#lib/characterFields.svelte.js';
	import StatAllocator from '#lib/components/StatAllocator.svelte';
	import { availableStatArrays, type Stat } from '#lib/rules/statArrays.js';
	import Select from '#lib/components/Select.svelte';
	import diceD6Svg from '#icons/dice-d6-light.svg?raw';
	import {
		findAsset,
		findRaritiesForAsset,
		isAssetsLoading,
		getAssets,
	} from '#lib/assetStore.svelte.js';
	import { isSourceEnabled } from '#lib/expansionStore.svelte.js';
	import {
		hydrateCharacterInPlace,
		computeAssetXpDiff,
		abilityLogsToWrite,
		listNames,
		selectionSlots,
		STARTING_XP,
		trimSelections,
	} from '#lib/character.js';
	import hornedHelmSvg from '#icons/horned-helm.svg?raw';
	import { appIcon } from '#lib/liveryIcons.js';
	import type { AssetDefinition, CharacterData, CharacterAsset } from '#lib/types.js';
	import { escHtml } from '#lib/markdown.js';
	import { firstPreconditionFailure } from '#lib/preconditions.js';
	import AssetCard from '#lib/components/AssetCard.svelte';
	import AssetPicker from '#lib/components/AssetPicker.svelte';
	import MarkdownNotes from '#lib/components/MarkdownNotes.svelte';
	import PortraitUploader from '#lib/components/PortraitUploader.svelte';
	import { Dialog, Tabs } from 'bits-ui';
	import Combobox from '#lib/components/Combobox.svelte';
	import { pushDialog, popDialog, overlayZ, contentZ } from '#lib/dialogStack.svelte.js';
	import ConfirmDialog from '#lib/components/ConfirmDialog.svelte';
	import CharacterOptionsDialog from '#lib/components/CharacterOptionsDialog.svelte';
	import SheetCore from '#lib/components/v2/sheet/SheetCore.svelte';
	import SheetVows from '#lib/components/v2/sheet/SheetVows.svelte';
	import SheetAssets from '#lib/components/v2/sheet/SheetAssets.svelte';
	import { appendLog, bindCommandLinks } from '#lib/log.svelte.js';
	import { renderRich } from '#lib/dsl.js';
	import { commandLinkHtml, readCommandLink } from '#lib/commands/links.js';
	import {
		capAssetCounters,
		changeValue,
		runLink,
		reportCommandResult,
	} from '#lib/commands/run.svelte.js';
	import { type Vow, type VowDifficulty } from '#lib/types.js';
	import iconGearSvg from '#icons/gear-solid.svg?raw';
	import gemSvg from '#icons/gem-solid.svg?raw';
	import linkSvg from '#icons/link-solid.svg?raw';
	import { headingText } from '#lib/fontStore.svelte.js';

	let { showTitle = true }: { showTitle?: boolean } = $props();

	type CardKey = 'core' | 'details' | 'background' | 'vows' | 'assets';
	const CARD_LABELS: { key: CardKey; label: string }[] = [
		{ key: 'core', label: 'Core' },
		{ key: 'details', label: 'Details' },
		{ key: 'background', label: 'Background' },
		{ key: 'vows', label: 'Vows' },
		{ key: 'assets', label: 'Assets' },
	];

	let activeCharId = $state<string | null>(null);
	let activeCard = $state<CardKey>('core');
	let dialogOpen = $state(false);
	let dialogEl = $state<HTMLElement | null>(null);
	/** The AssetCard in the asset dialog: it focuses its Add or OK on open. */
	let assetCardRef = $state<{ focusPrimary(): void } | null>(null);
	let pickerOpen = $state(false);
	let stackDepth = $state(1);
	$effect(() => {
		if (!dialogOpen) return;
		stackDepth = pushDialog();
		return () => popDialog();
	});

	// Asset dialog (add + edit modes). Edits accumulate in a local draft so
	// Cancel/X never mutate the live character. On OK / Add the parent
	// computes the XP diff vs the snapshot, logs once, and persists.
	let dialogMode = $state<'add' | 'edit'>('edit');
	let dialogDraft = $state<CharacterAsset | null>(null);
	let dialogGlobals = $state<Record<string, string>>({});
	let dialogSnapshotAbilities = $state<boolean[]>([]);
	let dialogSnapshotRarityId = $state<string | undefined>(undefined);
	let dialogPurchaseCost = $state(0);

	// Background card edit state
	let editingBackground = $state(false);
	const characters = $derived(getCharacters());
	// Until the first load has settled (server render included), the spinner, not
	// the empty state: a slow load never flashes "no characters" first.
	const loading = $derived(!isCharacterLoaded() || isCharacterLoading() || isAssetsLoading());

	// Once data has loaded, open the character this device had open last, or
	// else the first (see rememberedSelection.ts).
	$effect(() => {
		if (!activeCharId && characters.length > 0) {
			activeCharId = initialSelection(
				'characters',
				characters.map((c) => c.id),
			);
		}
	});
	$effect(() => rememberSelection('characters', activeCharId));

	// Two-way sync with the module-level active-character id in activeContext
	// so external code (the /home command bar, deep links, …) can request a
	// character switch by id.
	//
	// The tricky bit: each half must only track ONE side. If Effect A tracked
	// both `activeCharId` and `getActiveCharacterId()`, then an external
	// setActiveCharacterId(newId) would re-fire Effect A, see activeCharId
	// (still the old local value) !== newId, and write the STALE local id back
	// — undoing the external change. `untrack` on the comparison read fixes it.
	$effect(() => {
		// Direction A: our local selection publishes out. Deps: activeCharId only.
		if (activeCharId && activeCharId !== untrack(() => getActiveCharacterId())) {
			setActiveCharacterId(activeCharId);
		}
	});
	$effect(() => {
		// Direction B: an external write pulls our local selection to match.
		// Deps: getActiveCharacterId() only (via read). `characters` is also
		// tracked so a store hydration after the external write catches up.
		const wanted = getActiveCharacterId();
		if (
			wanted &&
			wanted !== untrack(() => activeCharId) &&
			characters.some((c) => c.id === wanted)
		) {
			activeCharId = wanted;
		}
	});

	const activeChar = $derived(characters.find((c) => c.id === activeCharId));

	/** Displayable name for a spine — prefer live `data.name` (renames are
	 *  reactive) with the row's stored `name` as a fallback. */
	function charDisplayName(c: (typeof characters)[number]): string {
		const dn = (c.data as Record<string, unknown> | undefined)?.name as string | undefined;
		return (dn && dn.trim()) || c.name || 'Unnamed';
	}

	/** Popover list ordered A→Z. Sort at render-time; Command doesn't sort. */
	const sortedCharacters = $derived(
		characters.slice().sort((a, b) => charDisplayName(a).localeCompare(charDisplayName(b))),
	);

	/** Combobox open state — bound so item handlers can close the popover
	 *  before dispatching (mirror of Foes area). */
	let charPickerOpen = $state(false);
	/** Switcher combobox action row. */
	const charActions = [
		{
			label: '+ New character…',
			value: '+ New character',
			onselect: () => void addCharacter(),
			tour: 'new-char-action',
		},
	];

	// Hydrate the active character's data IN PLACE the first time it becomes
	// active — patches missing keys onto the existing $state proxy so
	// `bind:value` writes still hit the store. Replacing the data object
	// here (as the old code did) would clone away the proxy and break
	// reactivity for everything bound through it.
	let _hydratedIds = new Set<string>();
	$effect(() => {
		const ac = activeChar;
		if (!ac) return;
		if (!_hydratedIds.has(ac.id)) {
			untrack(() => {
				hydrateCharacterInPlace(ac.data as Record<string, unknown>);
				_hydratedIds.add(ac.id);
			});
		}
	});

	// Bindable view of the active character's data. Reads through the store
	// proxy so mutations from anywhere — UI binds, the change pipeline
	// (commands, log links, the sheet's controls) — all hit the single
	// source of truth.
	const activeData = $derived(activeChar?.data as CharacterData | undefined);

	// Auto-save — watch the live data deeply; debounce a 1.5 s write to the
	// API. The store is already up to date because every mutation went
	// through the proxy directly.
	const _save = createDebouncedSave();
	$effect(() => {
		const ac = activeChar;
		if (!ac) return;
		// Subscribe to deep data changes via snapshot.
		$state.snapshot(ac.data);

		// Capture the id so a char switch before the timer fires still writes
		// the character that was being edited; flush() on switch/unmount
		// commits it so edits aren't dropped.
		const charId = ac.id;
		_save.schedule(() => flushCharacterToApi(charId));
		return () => _save.flush();
	});

	// Publish the active character to the global dice context so the layout's
	// MovesDialog / DiceRollerDialog read live data from this area's selection.
	$effect(() => {
		if (activeChar && activeData) {
			setActiveDiceCtx({
				charId: activeChar.id,
				charName: activeData.name || 'Unnamed',
				data: activeData,
			});
		} else {
			setActiveDiceCtx(null);
		}
	});

	function selectChar(id: string) {
		activeCharId = id;
		activeCard = 'core';
		closeAssetDialog();
	}

	function charTitle(name: string): string {
		return `${activeData?.name || 'Unnamed'} — ${name}`;
	}

	/** Why an owned asset can't be used now (its preconditions fail, e.g. a
	 *  Touched asset on a Pure character), or null. */
	function assetBlocked(def: AssetDefinition | undefined): string | null {
		if (!def || !activeData) return null;
		return firstPreconditionFailure(def.preconditions as string | undefined, activeData, {
			self: activeData.assets.find((a) => a.assetId === def.id),
		});
	}

	/** A change to a character field on the sheet, through the change
	 *  pipeline: logged, and its rules run (a `clearWhenHidden` field the
	 *  change hides or shows is cleared, Touched to Pure clearing the Animal;
	 *  an asset's abilities are held to a field its limit follows; a party
	 *  field reaches every character). A notes field is written as it's
	 *  typed, as the background is, with no log line. */
	function setCharField(field: ResolvedField, value: string) {
		if (!activeChar || !activeData) return;
		if (field.type === 'markdown') {
			if (field.scope === 'party') setPartyFields({ [field.id]: value });
			else activeData.fields = { ...(activeData.fields ?? {}), [field.id]: value };
			return;
		}
		changeValue({ kind: 'character', id: activeChar.id }, field.id, { to: value });
	}

	/** Open the asset dialog in edit mode for an owned asset. Snapshots the
	 *  live asset's abilities/rarity and clones it into a draft; the dialog
	 *  mutates only the draft until OK is clicked. */
	function openAssetDialog(id: string, evt: MouseEvent) {
		if (!activeData) return;
		const arr = (activeData.assets ?? []) as CharacterAsset[];
		const live = arr.find((a) => a.assetId === id);
		if (!live) return;

		dialogMode = 'edit';
		dialogDraft = cloneAsset(live);
		dialogGlobals = { ...(activeData.globalValues ?? {}) };
		dialogSnapshotAbilities = [...live.abilities];
		dialogSnapshotRarityId = live.rarityId;
		dialogPurchaseCost = 0;

		showDialogFromOrigin(evt);
	}

	/** Capture the clicked element's centre so the dialog can scale-fade in
	 *  from that point (set via CSS custom properties on dialogEl). */
	function showDialogFromOrigin(evt: MouseEvent | null) {
		const tab = (evt?.currentTarget as HTMLElement | null)?.getBoundingClientRect();
		// Open bits-ui Dialog first; wait one microtask so Content mounts,
		// then stamp the scale-fade origin custom properties on it.
		dialogOpen = true;
		queueMicrotask(() => {
			if (!dialogEl || !tab) return;
			const offsetX = tab.left + tab.width / 2 - window.innerWidth / 2;
			const offsetY = tab.top + tab.height / 2 - window.innerHeight / 2;
			dialogEl.style.setProperty('--ca-origin-x', `${offsetX}px`);
			dialogEl.style.setProperty('--ca-origin-y', `${offsetY}px`);
		});
	}

	function cloneAsset(a: CharacterAsset): CharacterAsset {
		return {
			assetId: a.assetId,
			abilities: [...a.abilities],
			rarityId: a.rarityId,
			selections: a.selections ? [...a.selections] : undefined,
			customValues: a.customValues ? { ...a.customValues } : undefined,
		};
	}

	/** Cancel/X — discard the draft. Live character was never touched. */
	function closeAssetDialog() {
		dialogOpen = false;
		dialogDraft = null;
	}

	/** OK / Add — diff the draft against the snapshot, log the consolidated
	 *  XP cost (if any) and the `log` of each newly marked ability, persist
	 *  draft → live, bring a counter above its (now lower) top down to it,
	 *  then set each counter its pips changed, logged. */
	function commitAssetDialog() {
		if (!dialogDraft || !activeData || !activeChar) return;

		const def = findAsset(dialogDraft.assetId);
		const defAbilities = def?.abilities ?? [];
		const rarities = findRaritiesForAsset(dialogDraft.assetId);
		const totalCost = computeAssetXpDiff({
			snapshotAbilities: dialogSnapshotAbilities,
			draftAbilities: dialogDraft.abilities,
			snapshotRarityId: dialogSnapshotRarityId,
			draftRarityId: dialogDraft.rarityId,
			rarityXpCost: (id) => rarities.find((r) => r.id === id)?.xpCost ?? 0,
			purchaseCost: dialogPurchaseCost,
			freeAbilities: defAbilities.map((ab) => !!ab.free),
		});
		const abilityLogs = abilityLogsToWrite({
			abilities: defAbilities,
			snapshotAbilities: dialogSnapshotAbilities,
			draftAbilities: dialogDraft.abilities,
			mode: dialogMode,
		});

		// Picks past the slots left (an ability that gave Cantrip slots
		// unmarked) go, the last made first, noted in the entry below.
		const dropped = trimSelections(dialogDraft, def);
		const label = String(def?.selectableLabel ?? (def?.cantrips ? 'cantrips' : 'picks'));

		// The counters the dialog's pips set (a companion's health, Mana): each
		// goes live as it was, then is set through the change pipeline, so it's
		// logged as `/hawk.health=2` would be and its rules run.
		const arr = (activeData.assets ?? []) as CharacterAsset[];
		const live = arr.find((a) => a.assetId === dialogDraft!.assetId);
		const counters = (def?.customFields ?? [])
			.filter((f) => f.type === 'counter')
			.map((f) => {
				const global = !!f.global;
				const draft = global ? dialogGlobals : (dialogDraft!.customValues ??= {});
				const was = global ? activeData!.globalValues?.[f.id] : live?.customValues?.[f.id];
				const to = draft[f.id];
				if (was === undefined) delete draft[f.id];
				else draft[f.id] = was;
				return { id: f.id, global, was, to };
			});

		// Persist draft → live
		if (dialogMode === 'add') {
			activeData.assets = [...arr, dialogDraft];
		} else {
			activeData.assets = arr.map((a) => (a.assetId === dialogDraft!.assetId ? dialogDraft! : a));
		}
		activeData.globalValues = dialogGlobals;

		// One consolidated log entry: the XP link for the total, each newly
		// marked ability's one-time links (docs/data-schema.md → Ability log
		// links), the picks dropped. Nothing due and nothing to log: no entry.
		if (totalCost > 0 || abilityLogs.length > 0 || dropped.length > 0) {
			const action = dialogMode === 'add' ? 'added' : 'modified';
			const entryId = crypto.randomUUID();
			const xpLink =
				totalCost > 0 ? ' ' + commandLinkHtml(`−${totalCost} experience`, `/xp-=${totalCost}`) : '';
			const head = `<div>Asset ${action}: <strong>${escHtml(def?.name ?? dialogDraft.assetId)}</strong>${xpLink}</div>`;
			const logs = abilityLogs.map(
				(md) => `<div class="asset-ability-log">${renderRich(md)}</div>`,
			);
			const slots = selectionSlots(dialogDraft, def);
			const trim = dropped.length
				? `<div>Dropped ${escHtml(listNames(dropped))}: ${slots} ${escHtml(label.toLowerCase())} left.</div>`
				: '';
			appendLog(
				charTitle('Assets'),
				bindCommandLinks(head + logs.join('') + trim, entryId, { charId: activeChar.id }),
				entryId,
			);
		}

		// An ability unmarked may have lowered a counter's top: one above it
		// comes down, logged "(max 3)".
		capAssetCounters(activeChar.id);

		// Then the counters its pips changed, each logged.
		for (const c of counters) {
			if (c.to === undefined || c.to === c.was) continue;
			const ref = c.global
				? ({ kind: 'character', id: activeChar.id } as const)
				: ({ kind: 'asset', charId: activeChar.id, id: dialogDraft.assetId } as const);
			changeValue(ref, c.id, { to: Number(c.to) });
		}

		closeAssetDialog();
	}

	let characterOptionsRef = $state<{ open(): void; close(): void } | null>(null);
	async function confirmDeleteCharacter() {
		if (!activeChar) return;
		const id = activeChar.id;
		try {
			await deleteCharacter(id);
			if (activeCharId === id) activeCharId = null;
		} catch (err) {
			console.error('[v2] deleteCharacter failed', err);
		}
	}

	// ── Asset removal confirmation ──────────────────────────────────────
	// Clicking the trash icon inside the asset dialog opens a ConfirmDialog;
	// confirming removes the asset from activeData.assets, which the deep-
	// snapshot auto-save effect will then persist.
	let removeAssetDialogRef = $state<{ open(): void; close(): void } | null>(null);
	let pendingRemoveAssetId = $state<string | null>(null);
	function openRemoveAssetConfirm(id: string) {
		pendingRemoveAssetId = id;
		removeAssetDialogRef?.open();
	}
	function confirmRemoveAsset() {
		if (!activeData || !pendingRemoveAssetId) return;
		const id = pendingRemoveAssetId;
		const arr = (activeData.assets ?? []) as CharacterAsset[];
		const def = findAsset(id);
		activeData.assets = arr.filter((a) => a.assetId !== id);
		if (def) {
			appendLog(
				charTitle('Assets'),
				`<div>Asset removed: <strong>${def.name}</strong> <em>(${def.category})</em></div>`,
			);
		}
		pendingRemoveAssetId = null;
		closeAssetDialog();
	}

	// New Vow dialog — the rank is chosen at creation and is immutable afterward
	// (the card shows it as a read-only pill), so it lives in a create dialog
	// mirroring New Journey rather than an inline field.
	const VOW_DIFFICULTIES: { value: VowDifficulty; label: string }[] = [
		{ value: 'troublesome', label: 'Troublesome' },
		{ value: 'dangerous', label: 'Dangerous' },
		{ value: 'formidable', label: 'Formidable' },
		{ value: 'extreme', label: 'Extreme' },
		{ value: 'epic', label: 'Epic' },
	];
	let newVowName = $state('');
	let newVowDifficulty = $state<VowDifficulty>('formidable');
	let newVowDialogRef = $state<{ open(): void; close(): void } | null>(null);

	function addVow() {
		if (!activeData) return;
		newVowName = '';
		newVowDifficulty = 'formidable';
		newVowDialogRef?.open();
	}
	function confirmAddVow() {
		if (!activeData) return;
		// Switch the card's tab strip to Vows so the new card renders.
		activeCard = 'vows';
		const label = VOW_DIFFICULTIES.find((d) => d.value === newVowDifficulty)?.label ?? '';
		const newVow: Vow = {
			id: crypto.randomUUID(),
			name: newVowName.trim(),
			difficulty: newVowDifficulty,
			ticks: 0,
			threat: '',
			menace: 0,
			notes: '',
			status: 'active',
		};
		activeData.vows = [...(activeData.vows ?? []), newVow];
		appendLog(charTitle('Vow'), `<div>Swore a new iron vow — <strong>${label}</strong></div>`);
	}
	function removeVow(id: string) {
		if (!activeData) return;
		activeData.vows = (activeData.vows ?? []).filter((v) => v.id !== id);
	}
	/** Forsaking a vow, through the change pipeline: logged as
	 *  `/vow.status=forsaken` would be, then its rule's entry with a link to
	 *  Endure Stress at the vow's rank. */
	function forsakeVow(vow: Vow) {
		if (!activeChar) return;
		changeValue({ kind: 'vow', charId: activeChar.id, id: vow.id }, 'status', { to: 'forsaken' });
	}

	// ── New-character dialog ──────────────────────────────────────────────
	// + Character (empty state) and "+ New character…" (combobox) both go
	// through the same one-field dialog so users name the character up
	// front instead of having to open the gear afterwards.
	let creatingChar = $state(false);
	let newCharDialogRef = $state<{ open(): void; close(): void } | null>(null);
	let newCharName = $state('');
	// Character-name randomizer: pick any Name-category oracle and roll it into
	// the field. NAME_ORACLES + rollByNameOracleKey mirror the New NPC dialog,
	// living in `characterRollups` so both dialogs stay in lock-step.
	let newCharNameOracle = $state('namesIronlander');
	// Also-randomize checklist + YRT region-of-origin — same shared UI + roll
	// pipeline as the New NPC dialog. Character has no dedicated slots for any
	// of these, so the results are folded into `background` as a markdown block.
	let newCharFlags = $state<CharacterRandomizeFlags>(defaultRandomizeFlags());
	/** New Character's draft of the extension fields (CharacterFields): only
	 *  what's been rolled or picked; Create rolls the rest. */
	let newCharFields = $state<Record<string, string>>({});
	// Stat allocator — the dialog opens with all-zero stats so Create is gated
	// until the user either rolls a starting array (Lodestar offers three) or
	// hand-types values. Values live in a plain object bound through
	// <StatAllocator>; on commit they ride along as `initialData` to
	// createCharacter, overriding DEFAULT_CHARACTER's 1/1/1/1/1.
	const zeroStats = (): Record<Stat, number> => ({
		edge: 0,
		heart: 0,
		iron: 0,
		shadow: 0,
		wits: 0,
	});
	let newCharStats = $state<Record<Stat, number>>(zeroStats());
	const statArrays = $derived(availableStatArrays(isSourceEnabled('lodestar')));
	// Create needs a name AND at least one non-zero stat — a blank stat row
	// would leave the caller with an under-hydrated character. Rolling any of
	// the three Lodestar arrays (or the base) satisfies this on its own.
	const canCreateChar = $derived(
		newCharName.trim().length > 0 &&
			(newCharStats.edge > 0 ||
				newCharStats.heart > 0 ||
				newCharStats.iron > 0 ||
				newCharStats.shadow > 0 ||
				newCharStats.wits > 0),
	);

	function rollNewCharName() {
		const key = newCharNameOracle;
		const usc = key.indexOf('_');
		const oracleKey = usc >= 0 ? key.slice(0, usc) : key;
		const col = usc >= 0 ? key.slice(usc + 1) : undefined;
		const r = rollOracle(oracleKey, getOracles(), col ? { stat: col } : undefined);
		newCharName = r.value ?? '';
		if (r.value) {
			const entryId = crypto.randomUUID();
			appendLog(r.title, oracleResultLogHtml(r, entryId), entryId);
		}
	}

	/** Reset every draft field to its fresh-open state — called by
	 *  `addCharacter` on open and by the dialog's cancel/dismiss handlers so
	 *  a partially-filled dialog never survives across opens. Stats reset to
	 *  all zeros; Create is gated on ≥1 non-zero stat, so this is exactly
	 *  the "user must act before committing" gate the spec calls for. */
	function resetNewCharDraft() {
		newCharName = '';
		newCharFlags = defaultRandomizeFlags();
		newCharFields = {};
		newCharStats = zeroStats();
	}

	function addCharacter() {
		resetNewCharDraft();
		newCharDialogRef?.open();
	}

	async function _commitNewCharacter() {
		if (creatingChar) return;
		const nameToUse = newCharName.trim() || 'New Character';
		creatingChar = true;
		try {
			// Roll every flagged field now (concept-gated, YRT-gated), so the
			// resulting character opens with a filled-in background and a
			// composite log entry sits alongside the individual concept rolls.
			// The region of origin, religion and touched level are character
			// fields here (CharacterFields), not part of this roll: its Touched
			// box only rolls the features, below.
			const r = rollCharacterRandomizations(
				{ ...newCharFlags, touched: false, religion: false },
				{ yrtEnabled: isSourceEnabled('yrt') },
			);
			// Fields left empty are rolled now, in order, so the origin is set
			// before religion rolls on its country and the level before the
			// animal's `if` is checked.
			const fields: Record<string, string> = {};
			for (const [k, v] of Object.entries(newCharFields)) if (v.trim()) fields[k] = v.trim();
			for (const g of characterFieldGroups())
				for (const f of g.fields) {
					if (fields[f.id] || !fieldShown(f, fields, findCharacterField)) continue;
					const rolled = rollCharacterField(f, fields);
					if (rolled) fields[f.id] = rolled.value;
				}
			for (const g of characterFieldGroups())
				for (const f of g.fields)
					if (fields[f.id] && f.type !== 'markdown' && fieldShown(f, fields, findCharacterField))
						r.rolled.push([f.label, valueLabel(f, fields[f.id]!)]);
			logCreateRolls(`New Character — ${nameToUse}`, r.rolled);
			let md = randomizationsAsMarkdown(r, nameToUse);
			// YRT's features: how many depends on the touched level just set.
			const touched = findCharacterField('touched');
			if (isSourceEnabled('yrt') && newCharFlags.touched && touched) {
				const feats = rollYrtTouchedFeatures(valueLabel(touched, fieldValue(touched, fields)));
				if (feats) {
					appendLog(
						findOracle('touchedFeatures')?.title ?? 'Touched Features',
						touchedFeaturesLogHtml(feats),
					);
					const fmd = touchedFeaturesMd(feats);
					if (fmd) md = md ? `${md}\n\n${fmd}` : fmd;
				}
			}
			// Ride the just-rolled/edited stats along with the background prose
			// as `initialData` — createCharacter merges these into a fresh
			// character before the API create call, so DEFAULT_CHARACTER's 1s
			// never override what the user chose.
			// Also stash the typed name in `data.name`: charDisplayName() prefers
			// data.name over the row's stored `name`, so without this the dialog
			// name shows up as "New Character" (DEFAULT_CHARACTER's fallback) in
			// the spine until the user renames via the gear dialog.
			const initial: Record<string, unknown> = {
				name: nameToUse,
				edge: newCharStats.edge,
				heart: newCharStats.heart,
				iron: newCharStats.iron,
				shadow: newCharStats.shadow,
				wits: newCharStats.wits,
				// Enough to buy the three starting assets (Advance: 3 each).
				xp: STARTING_XP,
				fields,
			};
			if (md) initial.background = md;
			const newChar = await createCharacter(nameToUse, initial);
			activeCharId = newChar.id;
			activeCard = md ? 'background' : 'core';
		} catch (err) {
			console.error('[v2] createCharacter failed', err);
		} finally {
			creatingChar = false;
			resetNewCharDraft();
		}
	}

	/** Picker → parent flow. Instead of immediately appending the asset, set
	 *  up a draft and open the asset dialog in 'add' mode so the user can
	 *  pre-configure abilities/rarity/counters before committing. The 3-XP
	 *  asset-purchase cost rides along in dialogPurchaseCost. */
	function handleAddAsset(assetId: string) {
		if (!activeData || !activeChar) return;
		const def = findAsset(assetId);
		if (!def) return;
		const arr = (activeData.assets ?? []) as CharacterAsset[];
		if (arr.some((a) => a.assetId === assetId)) return;

		// Exclusive group enforcement (mirrors v1 AssetsSection.addAsset):
		// defence-in-depth for any non-picker entry path. The picker already
		// disables conflicting tiles up front, so reaching this branch from
		// the UI shouldn't happen — silent refusal is fine.
		if (def.exclusiveGroup) {
			const allDefs = getAssets();
			const conflict = arr.find((owned) => {
				const ownedDef = allDefs.find((a) => a.id === owned.assetId);
				return ownedDef?.exclusiveGroup === def.exclusiveGroup;
			});
			if (conflict) {
				pickerOpen = false;
				return;
			}
		}

		// Construct a draft from definition defaults. The dialog's snapshot is
		// also the defaults — so newly-flipped-on abilities count as 2 XP each
		// against the 3-XP asset purchase budget.
		const defaultAbilities = def.abilities.map((a) => a.enabled);
		dialogMode = 'add';
		dialogDraft = {
			assetId,
			abilities: [...defaultAbilities],
		};
		dialogGlobals = { ...(activeData.globalValues ?? {}) };
		dialogSnapshotAbilities = defaultAbilities;
		dialogSnapshotRarityId = undefined;
		dialogPurchaseCost = 3;
		pickerOpen = false;
		showDialogFromOrigin(null);
	}
</script>

<div class="ca-area" data-char-count={characters.length}>
	<!-- Header -->
	<header class="ca-header">
		{#if showTitle}
			<span class="ca-title-icon" aria-hidden="true">{@html appIcon('characters')}</span>
			<span class="ca-title">{headingText('Characters')}</span>
		{/if}

		<!-- Toolbar actions. Empty state falls back to a plain "+ Character"
		     button; once there is at least one character the combobox becomes
		     the switcher (with "+ New character" inside), and the trash + per-
		     character add-buttons live on the right. -->
		<div class="ca-header-actions" data-char-count={characters.length}>
			<!-- Always show the switcher — even when the list is empty. Trigger
			     reads the active name; when empty a muted placeholder reads
			     "— No characters yet —", and the popover surfaces
			     "+ New character…" as the only action. -->
			<!-- Character switcher (Popover + Command). Trigger reads live
					 data.name (reactive) so renames in the stage below propagate
					 here without extra plumbing. -->
			<Combobox
				bind:open={charPickerOpen}
				items={sortedCharacters}
				getKey={(ch) => ch.id}
				getLabel={charDisplayName}
				activeKey={activeCharId}
				onselect={(ch) => selectChar(ch.id)}
				triggerValue={activeChar ? charDisplayName(activeChar) : ''}
				placeholder="— No characters yet —"
				searchPlaceholder="Search characters…"
				emptyText="No matching characters."
				ariaLabel="Switch or add character"
				class="ca-hdr-combobox"
				actions={charActions}
				tour="char-switcher"
			/>

			{#if activeChar && activeData}
				<!-- Per-character add buttons — icon-only to save header width.
					 Link = vow; gem = asset. Vow first (left) because it's the
					 more common per-character action. Same glyphs used inline
					 in the panel below. -->
				<button
					class="btn btn-icon icon-btn ca-hdr-icon-btn"
					onclick={addVow}
					use:tooltip={'Add Vow'}
					aria-label="Add Vow"
					data-tour="char-add-vow"
					><span class="ca-hdr-icon-plus" aria-hidden="true">+</span>{@html linkSvg}</button
				>
				<button
					class="btn btn-icon icon-btn ca-hdr-icon-btn"
					onclick={() => {
						activeCard = 'assets';
						pickerOpen = true;
					}}
					use:tooltip={'Add Asset'}
					aria-label="Add Asset"
					data-tour="char-add-asset"
					><span class="ca-hdr-icon-plus" aria-hidden="true">+</span>{@html gemSvg}</button
				>

				<!-- Character options (gear) — opens CharacterOptionsDialog,
					 which hosts rename + delete. Matches the map's gear pattern
					 so low-frequency actions don't crowd the header row. -->
				<button
					class="btn btn-icon icon-btn ca-hdr-settings-btn"
					onclick={() => characterOptionsRef?.open()}
					use:tooltip={'Character options'}
					aria-label="Character options">{@html iconGearSvg}</button
				>
			{/if}
		</div>
	</header>

	{#if loading}
		<div class="ca-loading"><LoadingSpinner label="Loading…" /></div>
	{:else if characters.length === 0}
		<div class="ca-empty">
			<span class="ca-empty-icon" aria-hidden="true">{@html appIcon('characters')}</span>
			<p class="ca-empty-text">
				Your saga begins not with a battle, but with a button. Pick
				<strong>+ New character…</strong> from the switcher above to start.
			</p>
		</div>
	{:else}
		<div class="ca-body">
			<div class="deck-stage ca-stage">
				{#if activeChar && activeData}
					{@const d = activeData}
					<!-- Card tab strip -->
					<Tabs.Root
						value={activeCard}
						onValueChange={(v) => (activeCard = v as CardKey)}
						class="ca-tabs-root"
					>
						<Tabs.List class="ca-tabs">
							{#each CARD_LABELS as tab (tab.key)}
								<Tabs.Trigger value={tab.key} class="ca-tab" data-tour={`char-tab-${tab.key}`}
									>{tab.label}</Tabs.Trigger
								>
							{/each}
						</Tabs.List>
					</Tabs.Root>
					<!-- Active card content -->
					<div class="deck-card ca-card" role="tabpanel">
						{#if activeCard === 'background'}
							<div
								class="ca-card-section ca-bg-section"
								class:ca-bg-section--editing={editingBackground}
							>
								<!-- Portrait floats right and the prose wraps around it; it's
								     hidden while editing so the textarea fills the whole panel. -->
								{#if !editingBackground}
									<PortraitUploader
										endpoint={`/api/characters/${activeChar.id}/portrait`}
										etag={(d.portraitEtag as string) ?? ''}
										oninput={(etag) => {
											const data = activeChar.data as Record<string, unknown>;
											data.portraitEtag = etag;
											delete data.portrait; // drop any legacy inline portrait
										}}
										placeholderSvg={hornedHelmSvg}
										alt={`Portrait of ${d.name || activeChar.name}`}
										tour="char-portrait"
									/>
								{/if}

								<MarkdownNotes
									bind:value={d.background}
									bind:editing={editingBackground}
									placeholder="Origin, upbringing, major traits…"
									rows={6}
									tour="char-bio"
								/>
							</div>
						{:else if activeCard === 'core'}
							<div class="ca-card-section">
								<SheetCore charId={activeChar.id} data={d} />
							</div>
						{:else if activeCard === 'details'}
							<!-- Fields the core rules and extensions add to the character
							     (Region of origin; with YRT, Religion, Touched and Animal),
							     under each extension's heading. -->
							<div class="ca-card-section">
								<CharacterFields mode="sheet" values={d.fields} onset={setCharField} />
							</div>
						{:else if activeCard === 'vows'}
							<div class="ca-card-section">
								<SheetVows
									charId={activeChar.id}
									data={d}
									onremove={removeVow}
									onforsake={forsakeVow}
								/>
							</div>
						{:else if activeCard === 'assets'}
							<div class="ca-card-section">
								<SheetAssets charId={activeChar.id} data={d} onopen={openAssetDialog} />
							</div>
						{/if}
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>

<!-- Asset card dialog — hosts AssetCard in either 'add' or 'edit' mode.
     dialogDraft is a clone of the live asset (edit) or a defaults-seeded
     stub (add); edits accumulate locally and only persist on OK / Add. -->
{#if activeChar && activeData && dialogDraft}
	{@const def = findAsset(dialogDraft.assetId)}
	{#if def}
		<!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
		<Dialog.Root
			bind:open={dialogOpen}
			onOpenChange={(next) => {
				if (!next) {
					dialogDraft = null;
				}
			}}
		>
			<Dialog.Portal>
				<Dialog.Overlay
					class="dialog-overlay ca-asset-overlay"
					style="z-index: {overlayZ(stackDepth)}"
					onclick={closeAssetDialog}
				/>
				<Dialog.Content
					bind:ref={dialogEl}
					class="ca-asset-dialog"
					data-tour="asset-card"
					style="z-index: {contentZ(stackDepth)}"
					onOpenAutoFocus={(e) => {
						// Add (add mode) or OK (edit mode), not the header ✕ that
						// bits-ui would pick as the first tabbable. setTimeout(0) so
						// bits-ui finishes its own focus routine first.
						e.preventDefault();
						setTimeout(() => assetCardRef?.focusPrimary(), 0);
					}}
					onkeydown={(e) => {
						// Enter = OK/Add (the primary action). Skip when the user is
						// typing into a textarea (markdown notes), in which case
						// Enter should insert a newline. Buttons handle their own
						// Enter via the default activation behaviour.
						if (e.key !== 'Enter') return;
						const t = e.target as HTMLElement | null;
						if (t?.tagName === 'TEXTAREA') return;
						if (t?.tagName === 'BUTTON') return;
						e.preventDefault();
						commitAssetDialog();
					}}
					onclick={(e) => {
						// A move or an oracle link in an asset's text opens it, through
						// the layout-level dialogs (#lib/commands/links.ts). Value
						// links in an asset's text are for the log, not here.
						const link = (e.target as HTMLElement).closest(
							'a.cmd-link[data-verb]',
						) as HTMLElement | null;
						if (!link) return;
						e.preventDefault();
						reportCommandResult(runLink(readCommandLink(link).cmd, { charId: activeChar?.id }));
					}}
				>
					<AssetCard
						bind:this={assetCardRef}
						bind:asset={dialogDraft}
						definition={def}
						characterXp={activeData.xp ?? 0}
						bind:globalValues={dialogGlobals}
						mode={dialogMode}
						snapshotAbilities={dialogSnapshotAbilities}
						snapshotRarityId={dialogSnapshotRarityId}
						purchaseCost={dialogPurchaseCost}
						onRemove={() => dialogDraft && openRemoveAssetConfirm(dialogDraft.assetId)}
						onCommit={commitAssetDialog}
						onClose={closeAssetDialog}
						characterFields={activeData.fields}
						blockedReason={dialogMode === 'edit' ? assetBlocked(def) : null}
					/>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	{/if}
{/if}

<!-- Asset picker — opens when the trailing "+" asset tab is clicked.
     onAdd appends a new asset entry to the active character (in-memory). -->
{#if pickerOpen && activeChar && activeData}
	<AssetPicker
		ownedIds={((activeData.assets ?? []) as CharacterAsset[]).map((a) => a.assetId)}
		characterData={activeData}
		onAdd={handleAddAsset}
		onClose={() => (pickerOpen = false)}
	/>
{/if}

<!-- New Character dialog — opens from the empty-state "+ Character"
     button and the combobox "+ New character…" action. Users name the
     character up front so the header combobox trigger reads sensibly
     right after creation. Empty name falls back to "New Character". -->
<ConfirmDialog
	bind:this={newCharDialogRef}
	title="New Character"
	draggable
	maxHeight="80dvh"
	confirmLabel="Create"
	confirmClass="btn-primary"
	confirmDisabled={!canCreateChar}
	accentColor="var(--text-accent)"
	onconfirm={_commitNewCharacter}
	oncancel={resetNewCharDraft}
	ondismiss={resetNewCharDraft}
	tour="new-char-dialog"
>
	<!-- The name field and its oracle roller, grouped so the Create-a-
	     character tutorial (#lib/tutorials) can highlight them together. -->
	<div class="nc-name" data-tour="new-char-name">
		<label class="co-field">
			<span class="co-field-label">Character name</span>
			<!-- svelte-ignore a11y_autofocus -->
			<input
				class="co-input"
				type="text"
				bind:value={newCharName}
				placeholder="New Character"
				autofocus
				onkeydown={(e) => {
					// Enter commits only when the Create button would be enabled —
					// same gate as the button (name + ≥1 non-zero stat) so a hasty
					// Enter with unrolled stats doesn't leak an under-hydrated
					// character through.
					if (e.key === 'Enter' && canCreateChar) {
						e.preventDefault();
						newCharDialogRef?.close();
						void _commitNewCharacter();
					}
				}}
			/>
		</label>
		<div class="co-field">
			<span class="co-field-label">Use a name oracle to roll a random name</span>
			<div class="co-name-row">
				<Select bind:value={newCharNameOracle} options={NAME_ORACLES} />
				<button
					class="dice-btn"
					type="button"
					onclick={rollNewCharName}
					use:tooltip={'Roll a name'}
					aria-label="Random name"
					data-tour="roll-name">{@html diceD6Svg}</button
				>
			</div>
		</div>
	</div>

	<div data-tour="new-char-stats">
		<StatAllocator bind:stats={newCharStats} arrays={statArrays} />
	</div>

	<CharacterFields
		mode="create"
		values={newCharFields}
		onset={(f, v) =>
			(newCharFields = clearHiddenCharacterFields(newCharFields, {
				...newCharFields,
				[f.id]: v,
			}).values)}
	/>

	<RandomizeBlock bind:flags={newCharFlags} characterFields />
</ConfirmDialog>

<!-- Character options — gear icon in the header opens this. Rename +
     delete both live behind it, matching MapOptionsDialog's pattern. -->
{#if activeChar && activeData}
	{@const d = activeData}
	<CharacterOptionsDialog
		bind:this={characterOptionsRef}
		name={d.name || activeChar.name || ''}
		oncommit={(next) => {
			if (activeData) activeData.name = next;
		}}
		ondelete={confirmDeleteCharacter}
	/>
{/if}

<!-- Remove-asset confirmation — opens from the asset dialog's trash icon,
     then on confirm filters the asset out of activeData.assets. -->
{#if activeChar && activeData}
	{@const assetDef = pendingRemoveAssetId ? findAsset(pendingRemoveAssetId) : undefined}
	<ConfirmDialog
		bind:this={removeAssetDialogRef}
		title="Delete Asset"
		confirmLabel="DELETE"
		onconfirm={confirmRemoveAsset}
		oncancel={() => (pendingRemoveAssetId = null)}
		ondismiss={() => (pendingRemoveAssetId = null)}
	>
		<p>
			Delete <strong>{assetDef?.name ?? 'this asset'}</strong> from
			<strong>{activeChar.name || 'this character'}</strong>?
		</p>
	</ConfirmDialog>
{/if}

<!-- New Vow dialog — name + rank (rank is fixed at creation, shown read-only
     on the card afterward). Mirrors New Journey. -->
<ConfirmDialog
	bind:this={newVowDialogRef}
	title="New Vow"
	draggable
	tour="new-vow-dialog"
	confirmLabel="Swear Vow"
	confirmClass="btn-primary"
	cancelLabel="Cancel"
	accentColor="var(--text-accent)"
	onconfirm={confirmAddVow}
>
	<label class="co-field" style="margin-bottom: 10px;">
		<span class="co-field-label">Vow name</span>
		<input class="co-input" type="text" bind:value={newVowName} placeholder="New Vow" />
	</label>
	<label class="co-field">
		<span class="co-field-label">Rank</span>
		<Select bind:value={newVowDifficulty} options={VOW_DIFFICULTIES} ariaLabel="Vow rank" />
	</label>
</ConfirmDialog>

<style>
	.ca-area {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}

	/* New Character dialog: the name field + its oracle roller as one block
	   (a tutorial target), spaced like the dialog body's other rows. */
	.nc-name {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	/* ── Header ───────────────────────────────────────── */
	.ca-header {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--area-header-height);
		padding: 6px 12px;
		border-bottom: 1px solid var(--border);
		background: var(--bg-control);
		flex-shrink: 0;
		/* Named container so the title label can hide when the panel
		   narrows enough that its combobox + toggles + gear crowd out. */
		container-type: inline-size;
		container-name: area-header;
	}
	@container area-header (max-width: 420px) {
		.ca-title {
			display: none;
		}
	}
	.ca-title-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		flex-shrink: 0;
		color: var(--text-accent);
	}
	.ca-title-icon :global(svg) {
		width: 100%;
		height: 100%;
		fill: currentColor;
	}
	.ca-title-icon :global(svg) :global(path) {
		fill: currentColor;
	}
	.ca-title {
		font-family: var(--font-display);
		font-size: calc(0.82rem * var(--font-display-scale));
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: var(--font-display-transform);
		color: var(--text-accent);
	}
	/* Toolbar — + Character / + Asset / + Vow / Delete. Delete pinned right. */
	.ca-header-actions {
		display: flex;
		align-items: center;
		gap: 6px;
		flex: 1;
		justify-content: flex-end;
	}
	.ca-loading,
	/* Empty states — the deck's (no characters) and the Vows and Assets tabs'
	   (sheet/), so global under .ca-area: an icon and a witty prompt, mirroring
	   FoesArea/CommunitiesArea. */
	.ca-area :global(.ca-empty) {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-height: 180px;
		font-family: var(--font-ui);
		font-size: 0.8rem;
		color: var(--text-muted);
		padding: 20px;
		gap: 12px;
		text-align: center;
	}
	.ca-area :global(.ca-empty-icon) {
		display: flex;
		width: 48px;
		height: 48px;
		opacity: 0.25;
	}
	.ca-area :global(.ca-empty-icon svg) {
		width: 100%;
		height: 100%;
		fill: currentColor;
	}
	.ca-area :global(.ca-empty-text) {
		margin: 0;
		line-height: 1.5;
		max-width: 30ch;
	}
	/* The header's add button, drawn into the empty state's text ("Click + ⛓
	   to swear on iron"): it has no label, so the text shows what to look for. */
	.ca-area :global(.ca-empty-key) {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 2px 5px;
		margin: 0 1px;
		border: 1px solid var(--border-mid);
		border-radius: 3px;
		background: var(--bg-control);
		color: var(--text-muted);
		line-height: 1;
		vertical-align: middle;
	}
	.ca-area :global(.ca-empty-key-plus) {
		font-weight: 700;
		font-size: 0.85rem;
	}
	.ca-area :global(.ca-empty-key svg),
	.ca-area :global(.ca-empty-key svg path) {
		width: 11px;
		height: 11px;
		fill: currentColor;
	}

	/* ── Body: name header + stage (spine strip retired). ─────────── */
	.ca-body {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
	}

	/* Stage — flex / padding / scroll live on the shared `.deck-stage`
	   in app.css so all four decks stay in sync. Chars has no LHS band
	   (unlike Foes / Exp / Connections). */
	.ca-stage {
		margin: 0;
	}

	/* Header combobox trigger — takes flex slack so long character names
	   truncate before pushing the trash + Asset/Vow buttons off-screen. */
	:global(.ca-hdr-combobox) {
		flex: 1 1 auto;
		min-width: 0;
	}

	/* Icon-only header buttons — the plus glyph sits inline with the
	   category glyph (gem / link / gear) to fit them into ~28px each.
	   Raw ?raw SVGs have no intrinsic width, so nail one down here or
	   they collapse to zero inside the flex row. */
	:global(.ca-hdr-icon-btn) {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 4px 6px;
		flex-shrink: 0;
	}
	:global(.ca-hdr-icon-btn svg) {
		width: 12px;
		height: 12px;
		fill: currentColor;
		flex-shrink: 0;
	}
	:global(.ca-hdr-icon-btn svg path) {
		fill: currentColor;
	}
	:global(.ca-hdr-icon-plus) {
		font-family: var(--font-ui);
		font-size: 0.85rem;
		font-weight: 700;
		line-height: 1;
		color: currentColor;
	}
	:global(.ca-hdr-settings-btn) {
		flex-shrink: 0;
	}
	:global(.ca-hdr-settings-btn svg) {
		width: 13px;
		height: 13px;
		fill: currentColor;
	}
	:global(.ca-hdr-settings-btn svg path) {
		fill: currentColor;
	}

	/* Card tabs (Background / Core / Vows) — V1 tab-btn style: flat,
	   underlined, transparent background. */
	:global(.ca-tabs) {
		display: flex;
		align-items: stretch;
		gap: 0;
		margin-bottom: 8px;
		border-bottom: 1px solid var(--border);
	}
	:global(.ca-tab) {
		all: unset;
		cursor: pointer;
		font-family: var(--font-ui);
		font-size: 0.72rem;
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-dimmer);
		background: transparent;
		border: none;
		border-bottom: 2px solid transparent;
		padding: 7px 8px 6px; /* half of v1's 13/16/11 */
		white-space: nowrap;
		flex-shrink: 0;
		margin-bottom: -1px;
		transition:
			color 0.12s,
			border-color 0.12s;
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	:global(.ca-tab:hover) {
		color: var(--text-muted);
	}
	:global(.ca-tab[data-state='active']) {
		color: var(--text-accent);
		border-bottom-color: var(--text-accent);
	}

	/* Card layout — flex column, padding, background, min-height, gap
	   all live on the shared `.deck-card` in app.css so all four home
	   decks stay in sync. This class carries no unique overrides today;
	   kept as an anchor for any chars-only tweaks in future. */
	.ca-card-section {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	/* Background section — portrait floats right; prose wraps around it.
	   flow-root contains the float; MarkdownNotes is forced to block flow so
	   the text wraps (it's normally a flex column = its own BFC, which would
	   sit beside the float instead). */
	.ca-bg-section {
		display: flow-root;
		position: relative;
	}
	.ca-bg-section :global(.md-notes) {
		display: block;
	}
	/* While editing, the portrait is hidden — let the textarea fill the whole
	   panel (full width and height of the containing card). */
	.ca-bg-section--editing {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}
	.ca-bg-section--editing :global(.md-notes) {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
	}
	.ca-bg-section--editing :global(.md-notes-input) {
		flex: 1;
		min-height: 0;
	}

	/* ── Asset detail dialog ── transparent shell; the AssetCard inside owns
	   all visual structure (header, abilities, custom fields) so the popup
	   matches v1's expanded asset look exactly. The dialog itself uses no
	   flex container — content sizes it naturally — and overflow scrolling
	   is delegated to the .asset-body with a viewport-relative max-height.
	   This avoids a flex chain (`display: flex` + `min-height: 0` children)
	   that collapsed the dialog to a thin line on iOS Safari. */
	/* bits-ui portals Content + Overlay to <body>; scope everything
	   globally. z-index is set inline via dialogStack — see <script>. */
	/* The backdrop is the shared .dialog-overlay (app.css), fading in. */
	:global(.ca-asset-overlay) {
		animation: ca-asset-backdrop-in 0.5s ease-out;
	}
	:global(.ca-asset-dialog) {
		background: transparent;
		color: var(--text);
		width: min(640px, calc(100vw - 1rem));
		max-height: 80vh;
		overflow: hidden;
		outline: none;
		position: fixed;
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
		/* Scale-fade in from the clicked asset tab's centre. Origin CSS
		   custom properties are stamped inline by showDialogFromOrigin(). */
		animation: ca-asset-open 0.5s cubic-bezier(0.16, 1, 0.3, 1);
	}
	@keyframes ca-asset-open {
		from {
			opacity: 0;
			transform: translate(
					calc(-50% + var(--ca-origin-x, 0px)),
					calc(-50% + var(--ca-origin-y, 0px))
				)
				scale(0.05);
		}
		to {
			opacity: 1;
			transform: translate(-50%, -50%) scale(1);
		}
	}
	@keyframes ca-asset-backdrop-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}
	/* AssetCard sizes itself to its content; no flex-fill needed. The body
	   carries the scroll constraint directly. */
	:global(.ca-asset-dialog .asset-card) {
		width: 100%;
	}
	:global(.ca-asset-dialog .asset-header) {
		position: sticky;
		top: 0;
		z-index: 1;
	}
	:global(.ca-asset-dialog .asset-body) {
		/* Cap the body's height so it scrolls internally when an asset is
		   tall (e.g. Difficulty Factors expanded). Leaves ~3rem each for the
		   sticky header and the Cancel/Delete footer — the dialog's own
		   80vh cap contains everything. `overscroll-behavior: contain` stops
		   touch-drag at the body's scroll boundary from bleeding through to
		   the page on iOS Safari. */
		max-height: calc(80vh - 6rem);
		overflow-y: auto;
		overscroll-behavior: contain;
	}
	/* asset-body is itself a flex column. Without flex-shrink: 0 on its
	   children, sections with overflow: hidden (e.g. .factors-section) get
	   squashed by the flex algorithm to fit the available space. */
	:global(.ca-asset-dialog .asset-body > *) {
		flex-shrink: 0;
	}
</style>
