<script lang="ts">
	/**
	 * A progress roll in the Moves dialog (progress score vs 2d10): the
	 * outcomes, then in the footer the Adds, the formula and Roll Move. The
	 * dialog (MovesDialog) works out the progress (a chosen vow's, or the
	 * track the move names) and supplies `lead`, `notes` and `aside`, as for
	 * every kind of move. It rolls: `onroll` gets the adds.
	 */
	import type { Snippet } from 'svelte';
	import type { MoveDefinition } from '@ironledger/shared';
	import AddsStepper from './AddsStepper.svelte';
	import MoveOutcomes from './MoveOutcomes.svelte';
	import { D10, addsTerm } from './moveDice.js';

	let {
		move,
		progress,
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
		/** The progress score: filled boxes. */
		progress: number;
		rolling: boolean;
		display: (html: string | undefined) => string;
		lead: Snippet;
		notes: Snippet;
		aside: Snippet;
		onroll: (adds: number) => void;
		onback: () => void;
		onclose: () => void;
	} = $props();

	// The dialog remounts this for each move it opens, so it starts afresh.
	let adds = $state(0);

	const status = $derived(`progress[${progress}]${addsTerm(adds)} vs ${D10} &amp; ${D10}`);
</script>

<div class="md-detail-scroll">
	{@render lead()}
	<MoveOutcomes {move} {display} />
	{@render notes()}
</div>

<div class="md-detail-footer">
	{@render aside()}
	<div class="md-footer-top">
		<div class="md-adds-row">
			<!-- A progress roll needs no character. -->
			<AddsStepper bind:value={adds} disabled={rolling} />
		</div>
		<div class="md-roll-status" aria-live="polite">{@html status}</div>
	</div>
	<div class="md-footer-btns">
		<button class="btn back-btn" onclick={onback} style="margin-right: auto">Back</button>
		<button class="btn" onclick={onclose}>Close</button>
		<button class="btn btn-primary md-roll-btn" onclick={() => onroll(adds)} disabled={rolling}>
			{rolling ? 'Rolling…' : 'Roll Move'}
		</button>
	</div>
</div>
