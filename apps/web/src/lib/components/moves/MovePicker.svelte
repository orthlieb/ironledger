<script lang="ts">
	/**
	 * The Moves dialog's list view: search and category filters (FilterBar),
	 * the hide-unavailable toggle, and a tile per move, grouped by category.
	 * A move whose preconditions fail is dimmed (its tooltip says why) and
	 * can't be picked.
	 *
	 * The search, the categories, the filters' open state and the toggle are
	 * bound to the dialog (MovesDialog), so they outlast a visit to a move and
	 * back; `inputEl` lets the dialog put the caret in the search on open.
	 */
	import type { MoveDefinition } from '@ironledger/shared';
	import DialogHeader from '#lib/components/DialogHeader.svelte';
	import FilterBar from '#lib/components/FilterBar.svelte';
	import LoadingSpinner from '#lib/components/LoadingSpinner.svelte';
	import { tooltip } from '#lib/actions/tooltip.js';
	import { headingText } from '#lib/fontStore.svelte.js';
	import { moveCategoryIcon } from '#lib/iconRegistry.js';

	let {
		moves,
		categories,
		search = $bindable(''),
		active = $bindable(new Set<string>()),
		filtersOpen = $bindable(false),
		hideDisabled = $bindable(false),
		inputEl = $bindable(null),
		failReason,
		catColor,
		onselect,
		onclose,
	}: {
		/** Every move the content packs switched on offer. */
		moves: MoveDefinition[];
		categories: string[];
		search?: string;
		/** The categories filtered to; none is all. */
		active?: Set<string>;
		filtersOpen?: boolean;
		/** Leave out the moves that can't be made now. */
		hideDisabled?: boolean;
		inputEl?: HTMLInputElement | null;
		/** Why a move can't be made now, or null. */
		failReason: (m: MoveDefinition) => string | null;
		catColor: (category: string) => string;
		onselect: (m: MoveDefinition) => void;
		onclose: () => void;
	} = $props();

	const filtered = $derived.by(() => {
		const q = search.trim().toLowerCase();
		return moves.filter((m) => {
			const catMatch = active.size === 0 || active.has(m.category);
			const textMatch =
				!q || m.name.toLowerCase().includes(q) || m.triggerShort.toLowerCase().includes(q);
			return catMatch && textMatch;
		});
	});

	/** A category's moves, less the unavailable ones when they're hidden. */
	function movesIn(cat: string): MoveDefinition[] {
		return filtered.filter((m) => m.category === cat && !(hideDisabled && failReason(m)));
	}
</script>

<DialogHeader title={headingText('Moves')} {onclose} />

<!-- Controls -->
<div class="md-controls" data-tour="moves-search">
	<FilterBar
		bind:search
		bind:active
		bind:filtersOpen
		bind:inputEl
		placeholder="Search moves…"
		categories={categories.map((c) => ({ key: c, label: c, color: catColor(c) }))}
	>
		{#snippet trailing()}
			<button
				class="md-hide-disabled-btn"
				class:md-hide-disabled-btn--active={hideDisabled}
				use:tooltip={hideDisabled ? 'Show all moves' : 'Hide unavailable moves'}
				onclick={() => (hideDisabled = !hideDisabled)}
				aria-label={hideDisabled ? 'Show all moves' : 'Hide unavailable moves'}
			>
				{#if hideDisabled}
					<svg
						xmlns="http://www.w3.org/2000/svg"
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						><path
							d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"
						/><path
							d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"
						/><line x1="1" y1="1" x2="23" y2="23" /><path
							d="M14.12 14.12a3 3 0 1 1-4.24-4.24"
						/></svg
					>
				{:else}
					<svg
						xmlns="http://www.w3.org/2000/svg"
						width="16"
						height="16"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle
							cx="12"
							cy="12"
							r="3"
						/></svg
					>
				{/if}
			</button>
		{/snippet}
	</FilterBar>
</div>

<!-- Tile grid grouped by category -->
<div class="md-body">
	{#if moves.length === 0}
		<div class="md-loading"><LoadingSpinner label="Loading moves…" /></div>
	{:else if filtered.length === 0}
		<div class="md-empty">No moves match.</div>
	{:else}
		{#each categories as cat (cat)}
			{@const catMoves = movesIn(cat)}
			{#if catMoves.length > 0}
				<div class="md-category-header" style:--ccolor={catColor(cat)}>{cat}</div>
				<div class="md-grid">
					{#each catMoves as move (move.id)}
						{@const fail = failReason(move)}
						<button
							class="md-tile"
							class:md-tile--dimmed={!!fail}
							data-tour={`move-${move.id.split('/').pop()}`}
							style:--tcolor={catColor(move.category)}
							use:tooltip={{ text: fail ?? move.triggerShort }}
							onclick={() => {
								if (!fail) onselect(move);
							}}
						>
							<div class="md-tile-stripe"></div>
							<div class="md-tile-body">
								<div class="md-tile-name-row">
									<span class="md-tile-icon" aria-hidden="true">
										{@html moveCategoryIcon(move.category)}
									</span>
									<div class="md-tile-name">{move.name}</div>
								</div>
								<div class="md-tile-desc">{move.triggerShort}</div>
							</div>
						</button>
					{/each}
				</div>
			{/if}
		{/each}
	{/if}
</div>

<style>
	/* ── Controls (search + category tags) ─────────────────────────────── */
	.md-controls {
		padding: 8px 14px 6px;
		border-bottom: 1px solid var(--border);
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.md-hide-disabled-btn {
		background: transparent;
		border: 1px solid transparent;
		color: var(--text-dimmer);
		cursor: pointer;
		padding: 3px 5px;
		border-radius: 3px;
		display: flex;
		align-items: center;
		flex-shrink: 0;
		transition:
			color 0.15s,
			border-color 0.15s;
	}
	.md-hide-disabled-btn:hover {
		color: var(--text);
		border-color: var(--border-mid);
	}
	.md-hide-disabled-btn--active {
		color: var(--text-accent);
	}

	.md-loading,
	.md-empty {
		font-family: var(--font-ui);
		font-size: 0.78rem;
		color: var(--text-dimmer);
		text-align: center;
		padding: 2rem 1rem;
	}

	/* ── Category headers ───────────────────────────────────────────────── */
	.md-category-header {
		font-family: var(--font-ui);
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--ccolor, var(--text-dimmer));
		padding: 10px 0 4px;
	}
	.md-category-header:first-child {
		padding-top: 0;
	}

	/* ── Tile grid ───────────────────────────────────────────────────────── */
	.md-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 6px;
		margin-bottom: 4px;
	}
	.md-tile {
		display: flex;
		flex-direction: row;
		align-items: stretch;
		text-align: left;
		background: var(--bg-control);
		border: 1px solid var(--border);
		border-radius: 6px;
		overflow: hidden;
		cursor: pointer;
		padding: 0;
		color: var(--text);
		font-family: var(--font-ui);
		transition:
			background 0.12s,
			border-color 0.12s;
	}
	.md-tile:hover {
		background: var(--bg-hover);
		border-color: var(--tcolor, var(--border-mid));
	}
	.md-tile--dimmed,
	.md-tile:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
	.md-tile--dimmed:hover:not(:disabled) {
		opacity: 0.65;
	}

	.md-tile-stripe {
		width: 4px;
		flex-shrink: 0;
		background: var(--tcolor, var(--text-accent));
	}
	.md-tile-body {
		padding: 6px 8px;
		flex: 1;
		min-width: 0;
	}
	/* Name row — small category glyph inline before the name, tinted with the
	   category colour. Matches the asset picker tile (icon next to the header,
	   not a full-height left column). */
	.md-tile-name-row {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		margin-bottom: 2px;
	}
	.md-tile-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 15px;
		height: 15px;
		flex-shrink: 0;
		color: var(--tcolor, var(--text-muted));
	}
	.md-tile-icon :global(svg) {
		width: 15px;
		height: 15px;
		fill: currentColor;
	}
	.md-tile-name {
		flex: 1;
		min-width: 0;
		font-size: 0.72rem;
		font-weight: 700;
		line-height: 1.2;
		color: var(--text);
	}
	.md-tile-desc {
		font-size: 0.62rem;
		color: var(--text-dimmer);
		line-height: 1.3;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
</style>
