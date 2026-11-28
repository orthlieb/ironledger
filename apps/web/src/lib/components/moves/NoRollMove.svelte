<script lang="ts">
	/**
	 * A move with no roll in the Moves dialog: its outcomes, and Use Move when
	 * using it writes something (a move with a `logBody`, Take a Hiatus,
	 * Forsake Your Vow). `lead`, `notes` and `aside` come from the dialog
	 * (MovesDialog), as for every kind of move, which also writes the entry:
	 * `onuse`.
	 */
	import type { Snippet } from 'svelte';
	import type { MoveDefinition } from '@ironledger/shared';
	import MoveOutcomes from './MoveOutcomes.svelte';

	let {
		move,
		usable,
		useDisabled,
		display,
		lead,
		notes,
		aside,
		onuse,
		onback,
		onclose,
	}: {
		move: MoveDefinition;
		/** It has a Use Move. */
		usable: boolean;
		/** Use Move can't be used yet (Forsake Your Vow with no active vow). */
		useDisabled: boolean;
		display: (html: string | undefined) => string;
		lead: Snippet;
		notes: Snippet;
		aside: Snippet;
		onuse: () => void;
		onback: () => void;
		onclose: () => void;
	} = $props();
</script>

<div class="md-detail-scroll">
	{@render lead()}
	<MoveOutcomes {move} {display} />
	{@render notes()}
</div>

<div class="md-detail-footer">
	{@render aside()}
	<div class="md-footer-btns">
		<button class="btn back-btn" onclick={onback} style="margin-right: auto">Back</button>
		{#if usable}
			<button
				class="btn btn-primary md-roll-btn md-roll-btn--full"
				disabled={useDisabled}
				onclick={onuse}>Use Move</button
			>
		{/if}
		<button class="btn" onclick={onclose}>Close</button>
	</div>
</div>
