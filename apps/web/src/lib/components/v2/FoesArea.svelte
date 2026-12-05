<script lang="ts">
	/**
	 * FoesArea (v2 prototype) — Foes deck stage.
	 *
	 * Mirrors CharactersArea: vertical spine tabs on the LEFT (one per foe),
	 * a stage on the right with a name+delete header and two card tabs
	 * — Description / Core. Description: portrait floated right with the
	 * foe's prose + features/drives/tactics wrapping around it. Core:
	 * pills (nature/rank/quantity/harm/progress), escalating spinners,
	 * progress track, and the vanquish toggle. No inner collapsible — the
	 * card scrolls if content overflows.
	 *
	 * All edits persist via the existing encounterStore.
	 */
	import {
		getEncounters,
		isEncounterLoading,
		isEncounterLoaded,
		flushEncountersToApi,
		removeEncounter,
		addEncounter,
	} from '#lib/encounterStore.svelte.js';
	import LoadingSpinner from '#lib/components/LoadingSpinner.svelte';
	import { setActiveFoeId } from '#lib/activeContext.svelte.js';
	import {
		changeValue,
		endFightIfOver,
		escalatingDefenseMax,
		escalatingHarmMax,
	} from '#lib/commands/run.svelte.js';
	import { createDebouncedSave } from '#lib/debouncedSave.js';
	import { initialSelection, rememberSelection } from '#lib/rememberedSelection.js';
	import { tooltip } from '#lib/actions/tooltip.js';
	import { rankBadgeStyle } from '#lib/badgeStyles.js';
	import {
		findFoe,
		FOE_RANKS,
		FOE_NATURE_COLORS,
		resolveFoeDescription,
		resolveFoeName,
		resolveFoeScale,
	} from '#lib/foeStore.svelte.js';
	import { quantityOption } from '#lib/foeScale.js';
	import { foeGallery } from '#lib/foePortrait.js';
	import FoeImageCarousel from '#lib/components/FoeImageCarousel.svelte';
	import {
		ESCALATION_RULES,
		encounterFoeDef,
		foeExtraFlag,
		foeVariant,
		harmLabel,
		harmRule,
		progressRule,
	} from '#lib/foeExtras.js';
	import EnsnareMark from '#lib/components/EnsnareMark.svelte';
	import HauntMark from '#lib/components/HauntMark.svelte';
	import DefenseMark from '#lib/components/DefenseMark.svelte';
	import ConfuseMark from '#lib/components/ConfuseMark.svelte';
	import RegenerateMark from '#lib/components/RegenerateMark.svelte';
	import { foeIcon } from '#lib/iconRegistry.js';
	import type { FoeEncounter, FoeDef, FoeQuantity } from '#lib/types.js';

	import ProgressTrackPanel from '#lib/components/ProgressTrackPanel.svelte';
	import FoePickerDialog from '#lib/components/FoePickerDialog.svelte';
	import FoeOptionsDialog from '#lib/components/FoeOptionsDialog.svelte';
	import Lightbox from '#lib/components/Lightbox.svelte';
	import iconGearSvg from '#icons/gear-solid.svg?raw';
	import swordSvg from '#icons/sword-solid.svg?raw';
	import skullSvg from '#icons/skull-crossbones-solid.svg?raw';
	import SegmentedRadio from '#lib/components/SegmentedRadio.svelte';
	import { Tabs } from 'bits-ui';
	import Combobox from '#lib/components/Combobox.svelte';
	import { appIcon } from '#lib/liveryIcons.js';
	import { headingText } from '#lib/fontStore.svelte.js';

	let { showTitle = true }: { showTitle?: boolean } = $props();

	type FoeTab = 'description' | 'core';
	const TAB_LABELS: { key: FoeTab; label: string }[] = [
		{ key: 'core', label: 'Core' },
		{ key: 'description', label: 'Description' },
	];

	let activeFoeId = $state<string | null>(null);
	let activeTab = $state<FoeTab>('core');
	let foePickerRef = $state<{ open(): Promise<void>; close(): void } | null>(null);
	let foeOptionsRef = $state<{ open(): void; close(): void } | null>(null);
	let imgVisible = $state(true);
	let lightboxOpen = $state(false);
	let lightboxStart = $state(0);
	// Combobox open state — bits-ui Popover binds it so we can close the
	// popover imperatively from an item's onSelect handler (both a foe
	// switch and the "+ New foe…" action need to close it before doing
	// their work).
	let foePickerOpen = $state(false);

	const encounters = $derived(getEncounters());
	// The spinner until the first load has settled, not the empty state.
	const loading = $derived(!isEncounterLoaded() || isEncounterLoading());

	// Switcher combobox helpers — per-item label / nature glyph / nature colour.
	function foeItemLabel(enc: (typeof encounters)[number]): string {
		const def = findFoe(enc.foeId);
		return enc.customName?.trim() || (def ? resolveFoeName(def) : null) || enc.foeId;
	}
	function foeItemColor(enc: (typeof encounters)[number]): string {
		const def = findFoe(enc.foeId);
		return def ? (FOE_NATURE_COLORS[def.nature] ?? '#7A9AB8') : '#7A9AB8';
	}
	const foeActions = [
		{
			label: '+ New foe…',
			value: '+ New foe',
			onselect: () => void foePickerRef?.open(),
			tour: 'new-foe-action',
		},
	];

	// Open the foe this device had open last, or else the first.
	$effect(() => {
		if (!activeFoeId && encounters.length > 0) {
			activeFoeId = initialSelection(
				'foes',
				encounters.map((e) => e.id),
			);
		}
	});
	$effect(() => rememberSelection('foes', activeFoeId));

	const activeEnc = $derived(encounters.find((e) => e.id === activeFoeId));
	// The foe as this encounter fights: its variant's mechanics laid over the
	// foe's (the Tainted's predominant taint).
	const activeDef = $derived<FoeDef | undefined>(
		activeEnc ? encounterFoeDef(findFoe(activeEnc.foeId), activeEnc) : undefined,
	);
	const activeVariant = $derived(activeEnc ? foeVariant(activeDef, activeEnc.variant) : undefined);

	// Publish the active foe id so MovesDialog / log / preconditions can see it.
	$effect(() => {
		setActiveFoeId(activeFoeId ?? '');
	});

	export function selectFoe(id: string) {
		activeFoeId = id;
		activeTab = 'core';
		imgVisible = true;
	}

	async function handleFoeSelected(
		foeDef: FoeDef,
		quantity: FoeQuantity,
		effectiveRank: number,
		variant?: string,
	) {
		const enc: FoeEncounter = {
			id: crypto.randomUUID(),
			foeId: foeDef.id,
			quantity,
			effectiveRank: effectiveRank as 1 | 2 | 3 | 4 | 5,
			ticks: 0,
			notes: '',
			customName: '',
			vanquished: false,
			...(variant ? { variant } : {}),
		};
		await addEncounter(enc);
		activeFoeId = enc.id;
		activeTab = 'core';
	}

	// Patch fields onto the active encounter proxy directly. The store's
	// _encounters array identity is preserved; the per-encounter object is
	// the proxy from getEncounters() — assigning fields here writes through
	// the proxy so anything binding to it stays in sync, and the deep-snapshot
	// effect below schedules the debounced API flush.
	function update(patch: Partial<FoeEncounter>) {
		if (!activeEnc) return;
		Object.assign(activeEnc, patch);
	}

	// Debounced flush — watch the active encounter's snapshot; on any
	// change, schedule a single API write 1.5 s later. flush() on
	// switch / unmount commits pending edits so nothing is dropped.
	const _save = createDebouncedSave();
	$effect(() => {
		if (!activeEnc) return;
		$state.snapshot(activeEnc);
		_save.schedule(() => void flushEncountersToApi());
		return () => _save.flush();
	});

	/** The Status: through the change pipeline, logged as
	 *  `/foe.vanquished++` would be ("Vanquished: Yes"), so vanquishing the
	 *  last foe in the fight ends it, and initiative with it (the
	 *  `fight-ends` rule). */
	function setVanquished(vanquished: boolean) {
		if (!activeEnc) return;
		changeValue({ kind: 'foe', id: activeEnc.id }, 'vanquished', { to: vanquished ? 1 : 0 });
	}

	/** Delete the foe. The last one still in the fight ends it, as
	 *  vanquishing it would: initiative back to None, logged. One already
	 *  vanquished had left the fight: nothing more. */
	async function confirmDeleteFoe() {
		if (!activeEnc) return;
		const id = activeEnc.id;
		const inFight = !activeEnc.vanquished;
		await removeEncounter(id);
		if (activeFoeId === id) activeFoeId = null;
		if (inFight) endFightIfOver();
	}

	// ── Derived combat values (mirror FoeCard) ────────────────────────────
	const displayName = $derived(
		activeEnc?.customName?.trim() ||
			(activeDef ? resolveFoeName(activeDef) : null) ||
			activeEnc?.foeId ||
			'',
	);
	const rankInfo = $derived(activeEnc ? FOE_RANKS[activeEnc.effectiveRank] : undefined);
	const qtyDef = $derived(
		activeEnc ? quantityOption(resolveFoeScale(activeDef), activeEnc.quantity) : undefined,
	);
	const natureColor = $derived(
		activeDef ? (FOE_NATURE_COLORS[activeDef.nature] ?? '#7A9AB8') : '#7A9AB8',
	);
	const resolvedDesc = $derived(activeDef ? resolveFoeDescription(activeDef) : '');
	const hasDescription = $derived(
		!!resolvedDesc ||
			(activeDef?.features?.length ?? 0) > 0 ||
			(activeDef?.drives?.length ?? 0) > 0 ||
			(activeDef?.tactics?.length ?? 0) > 0,
	);

	// Escalating harm (YRT extension)
	const currentHarm = $derived(activeEnc?.currentHarm ?? 1);
	const harmCap = $derived(activeEnc ? escalatingHarmMax(activeEnc) : 1);

	// Escalating defense (YRT extension)
	const defenseCap = $derived(activeEnc ? escalatingDefenseMax(activeEnc) : 0);
	const currentDefense = $derived(activeEnc?.currentDefense ?? 0);
	const progressTickVal = $derived(
		foeExtraFlag(activeDef, 'yrt', 'escalatesDefense')
			? (rankInfo?.progressPerHit ?? 1) - currentDefense
			: (rankInfo?.progressPerHit ?? 0),
	);

	/** A ± on the foe's progress (in ticks), harm or defense: through the
	 *  change pipeline, logged as the command's ("Progress: 1 box → 2 boxes
	 *  (+1 mark)"). */
	function step(key: 'progress' | 'harm' | 'defense', by: number) {
		if (!activeEnc) return;
		changeValue({ kind: 'foe', id: activeEnc.id }, key, { by });
	}

	// Progress track
	function handleTrackChange(old: number, next: number) {
		step('progress', next - old);
	}
</script>

<div class="fa-area" data-foe-count={encounters.length}>
	<header class="fa-header">
		{#if showTitle}
			<span class="fa-title-icon" aria-hidden="true">{@html appIcon('foes')}</span>
			<span class="fa-title">{headingText('Foes')}</span>
		{/if}
		<div class="fa-header-actions">
			<!-- Always show the switcher — even when the list is empty. Trigger
			     reads the active foe's name; when empty a muted placeholder
			     reads "— No foes yet —", and the popover surfaces
			     "+ New foe…" as the only action. -->
			<!-- Foe switcher (Popover + Command). Same class prefix as
					 MapDialog's map switcher so the two comboboxes look
					 identical (see docs/ui-components.md). -->
			<Combobox
				bind:open={foePickerOpen}
				items={encounters}
				getKey={(enc) => enc.id}
				getLabel={foeItemLabel}
				getIcon={(enc) => foeIcon(findFoe(enc.foeId))}
				getColor={foeItemColor}
				activeKey={activeFoeId}
				onselect={(enc) => selectFoe(enc.id)}
				triggerValue={activeEnc ? displayName : ''}
				triggerIcon={activeEnc ? foeIcon(activeDef) : undefined}
				triggerColor={activeEnc ? foeItemColor(activeEnc) : undefined}
				placeholder="— No foes yet —"
				searchPlaceholder="Search foes…"
				emptyText="No matching foes."
				ariaLabel="Switch or add foe"
				class="fa-hdr-combobox"
				actions={foeActions}
				tour="foe-switcher"
			/>

			{#if activeEnc}
				<button
					class="btn btn-icon icon-btn fa-hdr-settings-btn"
					onclick={() => foeOptionsRef?.open()}
					use:tooltip={'Foe options'}
					aria-label="Foe options">{@html iconGearSvg}</button
				>
			{/if}
		</div>
	</header>

	{#if loading}
		<div class="fa-loading"><LoadingSpinner label="Loading…" /></div>
	{:else if encounters.length === 0}
		<div class="fa-empty">
			<span class="fa-empty-icon" aria-hidden="true">{@html appIcon('foes')}</span>
			<p class="fa-empty-text">
				Nothing currently wants you dead. Disappointing. Pick
				<strong>+ New foe…</strong> from the switcher above to dance with fate.
			</p>
		</div>
	{:else}
		<div class="fa-body">
			{#if activeEnc}
				<div
					class="deck-stage fa-stage"
					class:fa-stage--vanquished={activeEnc.vanquished}
					style="--fa-nature: {natureColor}"
				>
					<Tabs.Root
						value={activeTab}
						onValueChange={(v) => (activeTab = v as FoeTab)}
						class="fa-tabs-root"
					>
						<Tabs.List class="fa-tabs">
							{#each TAB_LABELS as tab (tab.key)}
								<Tabs.Trigger value={tab.key} class="fa-tab" data-tour={`foe-tab-${tab.key}`}
									>{tab.label}</Tabs.Trigger
								>
							{/each}
						</Tabs.List>
					</Tabs.Root>

					<div class="deck-card fa-card" role="tabpanel">
						{#if activeTab === 'description'}
							{#if activeDef}
								<div class="fa-desc-section">
									{#if imgVisible}
										<FoeImageCarousel
											name={activeDef.name}
											images={activeDef.images}
											alt={resolveFoeName(activeDef)}
											class="fa-portrait"
											arrows={false}
											onopen={(i) => {
												lightboxStart = i;
												lightboxOpen = true;
											}}
											onerror={() => (imgVisible = false)}
										/>
									{/if}
									{#if hasDescription}
										{#if resolvedDesc}
											<p class="fa-desc">{resolvedDesc}</p>
										{/if}
										{#if activeDef.features.length > 0}
											<div class="fa-section">
												<span class="fa-section-label">Features</span>
												<ul class="fa-list">
													{#each activeDef.features as feat}<li>{feat}</li>{/each}
												</ul>
											</div>
										{/if}
										{#if activeDef.drives.length > 0}
											<div class="fa-section">
												<span class="fa-section-label">Drives</span>
												<ul class="fa-list">
													{#each activeDef.drives as drv}<li>{drv}</li>{/each}
												</ul>
											</div>
										{/if}
										{#if activeDef.tactics.length > 0}
											<div class="fa-section">
												<span class="fa-section-label">Tactics</span>
												<ul class="fa-list">
													{#each activeDef.tactics as t}<li>{t}</li>{/each}
												</ul>
											</div>
										{/if}
									{:else}
										<p class="fa-empty-mini">No description available.</p>
									{/if}
								</div>
							{:else}
								<p class="fa-empty-mini">
									Catalogue entry “{activeEnc.foeId}” isn’t available (extension disabled?).
								</p>
							{/if}
						{:else if activeTab === 'core'}
							{#if activeDef && rankInfo}
								<!-- Pills row -->
								<div class="fa-pills-row" data-tour="foe-pills">
									<span class="fa-badge" style="background: {natureColor}22; color: {natureColor}"
										>{activeDef.nature}</span
									>
									<span
										class="fa-badge fa-badge--rank"
										style={rankBadgeStyle(activeEnc.effectiveRank)}
										use:tooltip={activeEnc.quantity !== 'solo'
											? `Base rank ${activeDef.rank} + ${qtyDef?.rankAdj ?? 0} for ${qtyDef?.label ?? activeEnc.quantity}`
											: ''}>{rankInfo.label}</span
									>
									{#if activeEnc.quantity !== 'solo'}
										<span class="fa-badge fa-badge--qty">{qtyDef?.label ?? activeEnc.quantity}</span
										>
									{/if}
									{#if activeVariant}
										<span
											class="fa-badge fa-badge--qty"
											data-variant={activeVariant.id}
											use:tooltip={activeDef.variants?.heading ?? ''}>{activeVariant.label}</span
										>
									{/if}
									{#if foeExtraFlag(activeDef, 'yrt', 'escalates')}
										<span
											class="fa-badge fa-badge--harm fa-badge--escalating"
											data-escalation="harm"
											use:tooltip={harmRule(activeDef)}
											>{harmLabel(activeDef)}: {currentHarm} ↑<EnsnareMark
												def={activeDef}
											/><HauntMark def={activeDef} /><ConfuseMark def={activeDef} /></span
										>
									{:else if foeExtraFlag(activeDef, 'yrt', 'ensnares')}
										<span
											class="fa-badge fa-badge--harm fa-badge--ensnaring"
											data-ensnaring="true"
											use:tooltip={harmRule(activeDef)}
											>{harmLabel(activeDef)}: {rankInfo.harm}<EnsnareMark
												def={activeDef}
											/><HauntMark def={activeDef} /><ConfuseMark def={activeDef} /></span
										>
									{:else if foeExtraFlag(activeDef, 'yrt', 'haunts')}
										<span
											class="fa-badge fa-badge--harm"
											data-haunting="true"
											use:tooltip={harmRule(activeDef)}
											>Stress: {rankInfo.harm}<HauntMark def={activeDef} /><ConfuseMark
												def={activeDef}
											/></span
										>
									{:else}
										<span class="fa-badge fa-badge--harm" use:tooltip={harmRule(activeDef)}
											>Harm: {rankInfo.harm}<ConfuseMark def={activeDef} /></span
										>
									{/if}
									{#if foeExtraFlag(activeDef, 'yrt', 'escalatesDefense') && currentDefense > 0}
										<span
											class="fa-badge fa-badge--progress fa-badge--defense-progress"
											use:tooltip={progressRule(activeDef)}
											>Progress: {progressTickVal} ↓<DefenseMark def={activeDef} /><RegenerateMark
												def={activeDef}
											/></span
										>
									{:else}
										<span class="fa-badge fa-badge--progress" use:tooltip={progressRule(activeDef)}
											>Progress: {rankInfo.progressPerHit}<DefenseMark
												def={activeDef}
											/><RegenerateMark def={activeDef} /></span
										>
									{/if}
								</div>

								<!-- Status toggle — Active / Vanquished. -->
								<div class="fa-status-section" data-tour="foe-status">
									<span class="fa-status-label">Status</span>
									<SegmentedRadio
										ariaLabel="Foe status"
										labels="always"
										value={activeEnc.vanquished ? 'vanquished' : 'active'}
										onchange={(v) => setVanquished(v === 'vanquished')}
										options={[
											{
												value: 'active',
												icon: swordSvg,
												text: 'Active',
												label: 'Mark active',
												tone: 'go',
											},
											{
												value: 'vanquished',
												icon: skullSvg,
												text: 'Vanquished',
												label: 'Mark vanquished',
												tone: 'stop',
											},
										]}
									/>
								</div>

								<!-- Progress track -->
								<div class="fa-section" data-tour="foe-progress">
									<ProgressTrackPanel
										label="Progress track"
										value={activeEnc.ticks}
										color={natureColor}
										step={progressTickVal}
										showStep
										onchange={handleTrackChange}
									/>
								</div>

								<!-- Escalating harm -->
								{#if foeExtraFlag(activeDef, 'yrt', 'escalates')}
									<div class="fa-escalate-row">
										<span class="fa-escalate-label" use:tooltip={harmRule(activeDef)}
											>Escalating Harm</span
										>
										<div class="fa-escalate-ctrl">
											<button
												class="fa-adj-btn"
												onclick={() => step('harm', -1)}
												disabled={currentHarm <= 1}
												aria-label="Decrease harm">−</button
											>
											<span class="fa-harm-val" class:fa-harm-high={currentHarm >= harmCap}
												>{currentHarm}</span
											>
											<button
												class="fa-adj-btn"
												onclick={() => step('harm', 1)}
												disabled={currentHarm >= harmCap}
												aria-label="Increase harm">+</button
											>
											<span class="fa-harm-cap">/ {harmCap}</span>
										</div>
										<span class="fa-escalate-hint">Rises by itself on every miss.</span>
									</div>
								{/if}

								<!-- Escalating defense -->
								{#if foeExtraFlag(activeDef, 'yrt', 'escalatesDefense')}
									<div class="fa-escalate-row">
										<span class="fa-escalate-label" use:tooltip={ESCALATION_RULES.defense}
											>Escalating Defense</span
										>
										<div class="fa-escalate-ctrl">
											<button
												class="fa-adj-btn"
												onclick={() => step('defense', -1)}
												disabled={currentDefense <= 0}
												aria-label="Decrease defense">−</button
											>
											<span class="fa-harm-val">{currentDefense}</span>
											<button
												class="fa-adj-btn"
												onclick={() => step('defense', 1)}
												disabled={currentDefense >= defenseCap}
												aria-label="Increase defense">+</button
											>
											<span class="fa-harm-cap">/ {defenseCap}</span>
										</div>
										<span class="fa-escalate-hint">Rises by itself on every miss.</span>
									</div>
								{/if}
							{:else}
								<p class="fa-empty-mini">
									Catalogue entry “{activeEnc.foeId}” isn’t available — combat controls disabled.
								</p>
							{/if}
						{/if}
					</div>
				</div>
			{/if}
		</div>
	{/if}
</div>

{#if lightboxOpen && activeDef}
	<Lightbox
		images={foeGallery(activeDef.name, activeDef.images, activeDef.captions)}
		start={lightboxStart}
		alt={resolveFoeName(activeDef)}
		onclose={() => (lightboxOpen = false)}
	/>
{/if}

<FoePickerDialog bind:this={foePickerRef} onSelect={handleFoeSelected} />

{#if activeEnc}
	<FoeOptionsDialog
		bind:this={foeOptionsRef}
		name={activeEnc.customName ?? ''}
		defName={activeDef?.name ?? ''}
		oncommit={(next) => update({ customName: next })}
		ondelete={confirmDeleteFoe}
	/>
{/if}

<style>
	.fa-area {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}

	/* Header */
	.fa-header {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--area-header-height);
		padding: 6px 12px;
		border-bottom: 1px solid var(--border);
		background: var(--bg-control);
		flex-shrink: 0;
		/* Named container so the title label hides when the panel narrows. */
		container-type: inline-size;
		container-name: area-header;
	}
	@container area-header (max-width: 420px) {
		.fa-title {
			display: none;
		}
	}
	.fa-title-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		flex-shrink: 0;
		color: var(--text-accent);
	}
	.fa-title-icon :global(svg) {
		width: 100%;
		height: 100%;
		fill: currentColor;
	}
	.fa-title-icon :global(svg) :global(path) {
		fill: currentColor;
	}
	.fa-title {
		font-family: var(--font-display);
		font-size: calc(0.82rem * var(--font-display-scale));
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: var(--font-display-transform);
		color: var(--text-accent);
	}
	.fa-header-actions {
		display: flex;
		align-items: center;
		gap: 6px;
		flex: 1;
		justify-content: flex-end;
	}

	.fa-loading,
	.fa-empty {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		font-family: var(--font-ui);
		font-size: 0.8rem;
		color: var(--text-muted);
		padding: 20px;
		gap: 12px;
		text-align: center;
	}

	.fa-empty-icon {
		display: flex;
		width: 48px;
		height: 48px;
		opacity: 0.25;
	}
	.fa-empty-icon :global(svg) {
		width: 100%;
		height: 100%;
		fill: currentColor;
	}

	.fa-empty-text {
		margin: 0;
		line-height: 1.5;
		max-width: 26ch;
	}

	/* Body: single column now that the spine strip is gone (foe switcher
	   moved into the header combobox). Stage fills the whole area. */
	.fa-body {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
	}
	/* Stage — flex / padding / scroll live on the shared `.deck-stage`
	   in app.css so all four decks (Chars / Foes / Exp / Connections)
	   stay in sync. This rule only carries the foe-nature LHS band. */
	.fa-stage {
		border-left: 3px solid var(--fa-nature, var(--text-muted));
	}

	.fa-stage--vanquished .fa-card {
		opacity: 0.6;
	}

	/* Combobox trigger inside the header — takes the flex slack so long
	   foe names truncate before pushing the toggle + delete off-screen. */
	:global(.fa-hdr-combobox) {
		flex: 1 1 auto;
		min-width: 0;
	}
	/* Status toggle (Active/Vanquished) lives above the progress track
	   in the Core card. Label + SegmentedRadio, separator BELOW so the
	   line reads as a section divider under the toggle rather than
	   above it. */
	.fa-status-section {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--border);
	}
	.fa-status-label {
		font-family: var(--font-ui);
		font-size: 0.7rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-dimmer);
	}
	/* Header gear button — sizes the svg to match its siblings across
	   Chars/Exp/Connections. */
	:global(.fa-hdr-settings-btn) {
		flex-shrink: 0;
	}
	:global(.fa-hdr-settings-btn svg) {
		width: 13px;
		height: 13px;
		fill: currentColor;
	}
	:global(.fa-hdr-settings-btn svg path) {
		fill: currentColor;
	}
	/* Header contains a SegmentedRadio that opts into `labels="auto"`;
	   the responsive collapse depends on an inline-size container ancestor. */
	.fa-header-actions {
		container-type: inline-size;
	}

	/* Card tabs — same V1 tab-btn style as CharactersArea. */
	:global(.fa-tabs) {
		display: flex;
		align-items: stretch;
		gap: 0;
		margin-bottom: 8px;
		border-bottom: 1px solid var(--border);
	}
	:global(.fa-tab) {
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
		padding: 7px 8px 6px;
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
	:global(.fa-tab:hover) {
		color: var(--text-muted);
	}
	:global(.fa-tab[data-state='active']) {
		color: var(--text-accent);
		border-bottom-color: var(--text-accent);
	}

	/* Card content — flex layout, padding, gap, background live on the shared
	   `.deck-card` in app.css so the three decks stay in sync. No fa-specific
	   overrides are needed at the base; the `.fa-stage--vanquished .fa-card`
	   opacity rule above still targets this class. */

	/* ── Description tab ── portrait floats right; text wraps. */
	.fa-desc-section {
		display: block;
	}
	:global(.fa-portrait) {
		float: right;
		width: 170px;
		height: 170px;
		max-height: 240px;
		object-fit: cover;
		margin: 0 0 10px 14px;
		border: 1px solid var(--border);
		border-radius: 6px;
		opacity: 0.95;
		shape-outside: margin-box;
		cursor: zoom-in;
		transition:
			opacity 0.12s,
			box-shadow 0.12s;
	}
	:global(.fa-portrait:hover) {
		opacity: 1;
		box-shadow: 0 4px 14px #00000040;
	}
	.fa-desc {
		font-family: var(--font-ui);
		font-size: 0.85rem;
		line-height: 1.5;
		color: var(--text);
		margin: 0 0 0.6em;
		white-space: pre-line;
	}
	.fa-section {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.fa-section-label {
		font-family: var(--font-ui);
		font-size: 0.65rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-dimmer);
	}
	.fa-list {
		font-family: var(--font-ui);
		font-size: 0.82rem;
		line-height: 1.45;
		color: var(--text);
		margin: 0;
		padding-left: 1.2em;
	}
	.fa-list li {
		margin: 0 0 2px;
	}
	.fa-empty-mini {
		font-family: var(--font-ui);
		font-size: 0.78rem;
		color: var(--text-dimmer);
		font-style: italic;
	}

	/* ── Core tab ── pills, escalating spinners, progress track, vanquish. */
	.fa-pills-row {
		display: flex;
		flex-wrap: wrap;
		gap: 5px;
		align-items: center;
		border-bottom: 1px solid var(--border);
		padding-bottom: 8px;
	}
	.fa-badge {
		font-family: var(--font-ui);
		font-size: 0.6rem;
		font-weight: 600;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		padding: 2px 7px;
		border-radius: 10px;
		border: 1px solid color-mix(in srgb, currentColor 35%, transparent);
		line-height: 1;
		white-space: nowrap;
		flex-shrink: 0;
	}
	.fa-badge--qty {
		background: rgba(255, 255, 255, 0.08);
		color: var(--text-muted);
	}
	.fa-badge--harm {
		background: rgba(239, 68, 68, 0.1);
		color: #ef4444;
	}
	.fa-badge--escalating {
		background: rgba(239, 68, 68, 0.18);
		font-style: italic;
	}
	.fa-badge--ensnaring {
		cursor: help;
	}
	.fa-badge--progress {
		background: rgba(59, 130, 246, 0.1);
		color: #60a5fa;
	}
	.fa-badge--defense-progress {
		background: rgba(96, 165, 250, 0.18);
		font-style: italic;
	}

	.fa-escalate-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
		border-bottom: 1px solid var(--border);
		padding-bottom: 8px;
	}
	.fa-escalate-label {
		font-family: var(--font-ui);
		font-size: 0.7rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--text-dimmer);
	}
	/* Hint under the Escalating Harm spinner — wraps to its own line. */
	.fa-escalate-hint {
		flex-basis: 100%;
		margin-top: -4px;
		font-family: var(--font-ui);
		font-size: 0.62rem;
		font-style: italic;
		color: var(--text-dimmer);
	}
	.fa-escalate-ctrl {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.fa-adj-btn {
		all: unset;
		cursor: pointer;
		box-sizing: border-box;
		height: 22px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 1px solid var(--border-mid);
		border-radius: 3px;
		font-family: var(--font-ui);
		font-size: 0.68rem;
		font-weight: 600;
		color: var(--text-muted);
		background: transparent;
		padding: 0 6px;
		flex-shrink: 0;
	}
	.fa-adj-btn[disabled] {
		opacity: 0.35;
		cursor: not-allowed;
	}
	.fa-adj-btn:hover:not([disabled]) {
		background: var(--bg-hover);
	}
	.fa-harm-val {
		font-family: var(--font-ui);
		font-size: 0.95rem;
		font-weight: 700;
		min-width: 1.5ch;
		text-align: center;
		color: var(--text);
	}
	.fa-harm-high {
		color: #ef4444;
	}
	.fa-harm-cap {
		font-family: var(--font-ui);
		font-size: 0.7rem;
		color: var(--text-dimmer);
	}
</style>
