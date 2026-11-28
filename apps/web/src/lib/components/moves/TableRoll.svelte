<script lang="ts">
	/**
	 * A table-roll move in the Moves dialog (d100 against the move's own
	 * table): the table, then in the footer the formula and Roll Move. `lead`,
	 * `notes` and `aside` come from the dialog (MovesDialog), as for every
	 * kind of move. It rolls: `onroll`.
	 */
	import type { Snippet } from 'svelte';
	import type { MoveDefinition } from '@ironledger/shared';
	import type { DiceCtx } from '#lib/diceContext.svelte.js';
	import { D10 } from './moveDice.js';

	let {
		move,
		ctx,
		rolling,
		display,
		lead,
		notes,
		aside,
		onroll,
		onback,
		onclose,
	}: {
		move: MoveDefinition;
		ctx: DiceCtx | null;
		rolling: boolean;
		display: (html: string | undefined) => string;
		lead: Snippet;
		notes: Snippet;
		aside: Snippet;
		onroll: () => void;
		onback: () => void;
		onclose: () => void;
	} = $props();

	const entries = $derived(
		((move as Record<string, unknown>)['table'] as Array<{ topRange: number; value: string }>) ??
			[],
	);
	const status = `${D10} &amp; ${D10}`;
</script>

<div class="md-detail-scroll">
	{@render lead()}
	{#if entries.length > 0}
		<div class="md-table-list">
			{#each entries as entry, i (entry.topRange)}
				{@const prevTop = i === 0 ? 0 : entries[i - 1].topRange}
				{@const rangeLabel =
					prevTop + 1 === entry.topRange ? `${entry.topRange}` : `${prevTop + 1}–${entry.topRange}`}
				<div class="md-table-row">
					<span class="md-table-range">{rangeLabel}</span>
					<span class="md-table-value">{@html display(entry.value)}</span>
				</div>
			{/each}
		</div>
	{/if}
	{@render notes()}
</div>

<div class="md-detail-footer">
	{@render aside()}
	<div class="md-footer-btns">
		<button class="btn back-btn" onclick={onback}>Back</button>
		<div class="md-roll-status" aria-live="polite">{@html status}</div>
		<button class="btn" onclick={onclose}>Close</button>
		<button class="btn btn-primary md-roll-btn" onclick={onroll} disabled={rolling || !ctx}
			>{rolling ? 'Rolling…' : 'Roll Move'}</button
		>
	</div>
</div>

<style>
	.md-table-list {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 8px 0;
	}
	.md-table-row {
		display: grid;
		grid-template-columns: 3.5rem 1fr;
		gap: 8px;
		font-size: 0.8rem;
		line-height: 1.4;
		padding: 4px 0;
		border-bottom: 1px solid var(--border);
	}
	.md-table-row:last-child {
		border-bottom: none;
	}
	.md-table-range {
		color: var(--text-dimmer);
		font-size: 0.75rem;
		text-align: right;
		padding-right: 4px;
		white-space: nowrap;
		align-self: start;
		padding-top: 1px;
	}
	.md-table-value {
		color: var(--text);
	}
</style>
