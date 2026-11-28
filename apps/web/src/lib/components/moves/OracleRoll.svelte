<script lang="ts">
	/**
	 * Ask the Oracle in the Moves dialog: the odds to pick from (50/50 to
	 * start), then in the footer the formula (2d10 against the odds) and Roll
	 * Move. `lead`, `notes` and `aside` come from the dialog (MovesDialog), as
	 * for every kind of move. It rolls: `onroll` gets the odds picked.
	 */
	import type { Snippet } from 'svelte';
	import { D10 } from './moveDice.js';

	type Odds = { topRange: number; value: { odds: string; threshold: number } };

	let {
		table,
		rolling,
		lead,
		notes,
		aside,
		onroll,
		onback,
		onclose,
	}: {
		/** The odds, likeliest last. */
		table: Odds[];
		rolling: boolean;
		lead: Snippet;
		notes: Snippet;
		aside: Snippet;
		onroll: (odds: Odds) => void;
		onback: () => void;
		onclose: () => void;
	} = $props();

	// The dialog remounts this for each move it opens: 50/50 again.
	let picked = $state(2);

	const status = $derived(
		table.length ? `${D10} &amp; ${D10} &ge; odds[${table[picked]?.value?.threshold ?? '?'}]` : '',
	);

	function roll() {
		const entry = table[picked];
		if (entry) onroll(entry);
	}
</script>

<div class="md-detail-scroll">
	{@render lead()}
	<div class="md-stat-list">
		{#each table as entry, i (entry.value.odds)}
			<button
				class="md-stat-row-btn"
				class:selected={picked === i}
				style="--scolor: var(--color-accent, #f59e0b)"
				onclick={() => (picked = i)}
			>
				<span class="md-stat-check" aria-hidden="true">{picked === i ? '✔' : ''}</span>
				<span class="md-sdesc">{entry.value.odds}</span>
				<span class="md-oracle-threshold">{entry.value.threshold}</span>
			</button>
		{/each}
	</div>
	{@render notes()}
</div>

<div class="md-detail-footer">
	{@render aside()}
	<div class="md-footer-btns">
		<button class="btn back-btn" onclick={onback}>Back</button>
		<div class="md-roll-status" aria-live="polite">{@html status}</div>
		<button class="btn" onclick={onclose}>Close</button>
		<button class="btn btn-primary md-roll-btn" onclick={roll} disabled={rolling}
			>{rolling ? 'Rolling…' : 'Roll Move'}</button
		>
	</div>
</div>

<style>
	.md-oracle-threshold {
		margin-left: auto;
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--text-muted);
		min-width: 2.5em;
		text-align: right;
	}
	.md-stat-row-btn.selected .md-oracle-threshold {
		color: var(--scolor);
	}
</style>
