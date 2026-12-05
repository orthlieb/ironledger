<script lang="ts">
	/**
	 * An action roll in the Moves dialog (1d6 + stat + adds vs 2d10): the
	 * move's stats to pick from (its first picked), the outcomes, then in the
	 * footer the Adds, the roll's formula (with a next-roll modifier the roll
	 * will take) and Roll Move.
	 *
	 * The dialog (MovesDialog) supplies what every kind of move shows: `lead`
	 * (the trigger, the vow or companion chooser, Endure Harm's amount),
	 * `notes`, and `aside` (relevant assets, debilities). It rolls: `onroll`
	 * gets the stat and adds.
	 */
	import type { Snippet } from 'svelte';
	import type { MoveDefinition } from '@ironledger/shared';
	import type { DiceCtx } from '#lib/diceContext.svelte.js';
	import { tooltip } from '#lib/actions/tooltip.js';
	import { escHtml } from '#lib/markdown.js';
	import AddsStepper from './AddsStepper.svelte';
	import MoveOutcomes from './MoveOutcomes.svelte';
	import { D6, D10, addsTerm } from './moveDice.js';
	import { nextRollTerm } from '#lib/moveRoll.js';

	let {
		move,
		ctx,
		rolling,
		fail,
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
		/** Why it can't be made now, or null. */
		fail: string | null;
		display: (html: string | undefined) => string;
		lead: Snippet;
		notes: Snippet;
		aside: Snippet;
		onroll: (stat: string, adds: number) => void;
		onback: () => void;
		onclose: () => void;
	} = $props();

	const STAT_COLORS: Record<string, string> = {
		edge: 'var(--color-edge)',
		heart: 'var(--color-heart)',
		iron: 'var(--color-iron)',
		shadow: 'var(--color-shadow)',
		wits: 'var(--color-wits)',
		health: 'var(--color-health)',
		spirit: 'var(--color-spirit)',
		supply: 'var(--color-supply)',
		mana: 'var(--color-touched)',
	};
	const statColor = (stat: string) => STAT_COLORS[stat] ?? 'var(--text-accent)';
	const statValue = (stat: string): number | string =>
		ctx ? (((ctx.data as unknown as Record<string, unknown>)[stat] as number) ?? 0) : '—';

	// The dialog remounts this for each move it opens, so these start afresh:
	// the move's first stat is the one wanted, once.
	// svelte-ignore state_referenced_locally
	let stat = $state(move.stats?.[0]?.stat ?? '');
	let adds = $state(0);

	const status = $derived.by(() => {
		if (!stat || !ctx) return '';
		// Number(): a character's data can come from a shared backup, and this
		// string is rendered as HTML.
		const val = Number((ctx.data as unknown as Record<string, unknown>)[stat]) || 0;
		// A modifier waiting for the next roll (YRT's Confusion), which this
		// roll takes.
		const next = Math.trunc(Number(ctx.data.nextRoll)) || 0;
		return `${D6} + ${escHtml(stat)}[${val}]${addsTerm(adds)}${nextRollTerm(next)} vs ${D10} &amp; ${D10}`;
	});
</script>

<div class="md-detail-scroll">
	{@render lead()}
	{#if move.stats && move.stats.length > 0}
		<div class="md-stat-list" data-tour="move-stats">
			{#each move.stats as s (s.stat)}
				<button
					class="md-stat-row-btn"
					class:selected={stat === s.stat}
					style:--scolor={statColor(s.stat)}
					onclick={() => (stat = s.stat)}
					disabled={rolling || !ctx}
				>
					<span class="md-stat-check" aria-hidden="true">{stat === s.stat ? '✔' : ''}</span>
					<span class="md-sdesc">{s.desc}</span>
					<span class="md-stat-chip" style:--scolor={statColor(s.stat)}>
						<span class="md-sname">{s.stat}</span>
						<span class="md-sval">+{statValue(s.stat)}</span>
					</span>
				</button>
			{/each}
		</div>
	{/if}
	<MoveOutcomes {move} {display} tour="move-outcomes" />
	{@render notes()}
</div>

<div class="md-detail-footer">
	{@render aside()}
	<div class="md-footer-top">
		<div class="md-adds-row">
			<AddsStepper bind:value={adds} disabled={rolling || !ctx} />
		</div>
		<div class="md-roll-status" aria-live="polite">{@html status}</div>
	</div>
	<div class="md-footer-btns">
		<button class="btn back-btn" onclick={onback} style="margin-right: auto">Back</button>
		<button class="btn" onclick={onclose}>Close</button>
		<span use:tooltip={{ text: fail ?? '' }} style="display: inline-flex;">
			<button
				class="btn btn-primary md-roll-btn"
				onclick={() => onroll(stat, adds)}
				data-tour="move-roll"
				disabled={rolling || !ctx || !!fail}
			>
				{rolling ? 'Rolling…' : 'Roll Move'}
			</button>
		</span>
	</div>
</div>

<style>
	.md-stat-chip {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 4px;
		min-width: 80px;
		padding: 2px 8px;
		border-radius: 4px;
		background: color-mix(in srgb, var(--scolor) 12%, var(--bg-control));
		border: 1px solid color-mix(in srgb, var(--scolor) 30%, transparent);
		color: var(--scolor);
		flex-shrink: 0;
	}
	.md-sname {
		font-size: 0.58rem;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		line-height: 1;
	}
	.md-sval {
		font-size: 0.85rem;
		font-weight: 700;
		line-height: 1;
	}
</style>
