<script lang="ts">
	/**
	 * A spell roll in the Moves dialog (1d6 + mana + adds vs the difficulty
	 * and 1d10; Cast Conclave Ritual): the outcomes and, with a ritual asset,
	 * its difficulty factors (picking their levels sets the difficulty), then
	 * in the footer the Adds, Mana and Difficulty, the formula and Roll Move.
	 *
	 * `lead`, `notes` and `aside` come from the dialog (MovesDialog), as for
	 * every kind of move. It rolls: `onroll` gets the adds, mana and
	 * difficulty.
	 */
	import type { Snippet } from 'svelte';
	import type { MoveDefinition } from '@ironledger/shared';
	import type { DiceCtx } from '#lib/diceContext.svelte.js';
	import type { PreconditionContext } from '#lib/preconditions.js';
	import AddsStepper from './AddsStepper.svelte';
	import MoveOutcomes from './MoveOutcomes.svelte';
	import { D6, D10 } from './moveDice.js';

	let {
		move,
		ctx,
		rolling,
		ritualAssets,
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
		/** The character's ritual assets, with their difficulty factors. */
		ritualAssets: NonNullable<PreconditionContext['ritualAssets']>;
		display: (html: string | undefined) => string;
		lead: Snippet;
		notes: Snippet;
		aside: Snippet;
		onroll: (r: { adds: number; mana: number; difficulty: number }) => void;
		onback: () => void;
		onclose: () => void;
	} = $props();

	// The dialog remounts this for each move it opens, so these start afresh.
	let adds = $state(0);
	let mana = $state(0);
	let difficulty = $state(1);
	let factorLevels = $state<Record<string, number>>({});
	let factorsSet = $state(false);

	/** The mana the character has to commit. */
	const manaMax = $derived(parseInt(ctx?.data?.globalValues?.['mana'] ?? '0'));

	// Once a factor's level is picked, the levels add up to the difficulty.
	$effect(() => {
		if (!factorsSet) return;
		difficulty = Math.max(
			1,
			Object.values(factorLevels).reduce((s, v) => s + v, 0),
		);
	});

	function setFactorLevel(ritualId: string, factorKey: string, level: number) {
		factorsSet = true;
		factorLevels = { ...factorLevels, [`${ritualId}|${factorKey}`]: level };
	}

	const status = $derived(
		`${D6} + mana[${mana}] + adds[${adds >= 0 ? '+' : ''}${adds}] vs difficulty[${difficulty}] &amp; ${D10}`,
	);
</script>

<div class="md-detail-scroll">
	{@render lead()}
	<MoveOutcomes {move} {display} />
	{#if ritualAssets.length > 0}
		<details class="md-factors">
			<summary class="md-factors-summary">
				Difficulty Factors
				{#if factorsSet}
					<span class="md-factors-total">= {difficulty}</span>
				{/if}
			</summary>
			{#each ritualAssets as ritual (ritual.id)}
				{#if ritualAssets.length > 1}
					<div class="md-factors-ritual-name">{ritual.name}</div>
				{/if}
				{#each ritual.inspectionFactors as factor (factor.key)}
					{@const currentLevel = factorLevels[`${ritual.id}|${factor.key}`] ?? 0}
					<div class="md-factor">
						<div class="md-factor-header">
							<span class="md-factor-name">{factor.name}</span>
							<div class="md-factor-levels">
								{#each [0, 1, 2] as lvl (lvl)}
									<button
										class="md-factor-lvl"
										class:active={currentLevel === lvl}
										onclick={() => setFactorLevel(ritual.id, factor.key, lvl)}>{lvl}</button
									>
								{/each}
							</div>
						</div>
						<div class="md-factor-desc">{factor.levels[currentLevel]}</div>
					</div>
				{/each}
			{/each}
		</details>
	{/if}
	{@render notes()}
</div>

<div class="md-detail-footer">
	{@render aside()}
	<div class="md-footer-top">
		<div class="md-adds-row">
			<AddsStepper bind:value={adds} disabled={rolling || !ctx} />
			<span class="md-adds-label md-adds-label--gap">Mana</span>
			<button
				class="md-adj"
				onclick={() => (mana = Math.max(0, mana - 1))}
				disabled={rolling || mana <= 0}
				aria-label="Decrease mana">−</button
			>
			<span class="md-adds-val" class:positive={mana > 0}>{mana}</span>
			<button
				class="md-adj"
				onclick={() => (mana = Math.min(manaMax, mana + 1))}
				disabled={rolling || mana >= manaMax}
				aria-label="Increase mana">+</button
			>
			<span class="md-adds-label md-adds-label--gap">Difficulty</span>
			<button
				class="md-adj"
				onclick={() => (difficulty = Math.max(1, difficulty - 1))}
				disabled={rolling || difficulty <= 1}
				aria-label="Decrease difficulty">−</button
			>
			<span class="md-adds-val">{difficulty}</span>
			<button
				class="md-adj"
				onclick={() => (difficulty = Math.min(10, difficulty + 1))}
				disabled={rolling || difficulty >= 10}
				aria-label="Increase difficulty">+</button
			>
		</div>
		<div class="md-roll-status" aria-live="polite">{@html status}</div>
	</div>
	<div class="md-footer-btns">
		<button class="btn back-btn" onclick={onback} style="margin-right: auto">Back</button>
		<button class="btn" onclick={onclose}>Close</button>
		<button
			class="btn btn-primary md-roll-btn md-roll-btn--spell"
			onclick={() => onroll({ adds, mana, difficulty })}
			disabled={rolling || !ctx}
		>
			{rolling ? 'Rolling…' : 'Roll Move'}
		</button>
	</div>
</div>

<style>
	/* ── Difficulty Factors (collapsible) ───────────────────────────────── */
	.md-factors {
		margin-top: 6px;
		border: 1px solid var(--border-mid);
		border-radius: 6px;
		overflow: hidden;
	}

	.md-factors-summary {
		padding: 6px 10px;
		font-size: 0.7rem;
		font-weight: 600;
		color: var(--text-muted);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		cursor: pointer;
		list-style: none;
		display: flex;
		align-items: center;
		gap: 6px;
		user-select: none;
	}
	.md-factors-summary::-webkit-details-marker {
		display: none;
	}
	.md-factors-summary::before {
		content: '\25B8';
		font-size: 0.65rem;
		transition: transform 0.15s;
	}
	details.md-factors[open] .md-factors-summary::before {
		transform: rotate(90deg);
	}

	.md-factors-total {
		margin-left: auto;
		font-size: 0.8rem;
		font-weight: 700;
		color: var(--text-accent, #60a5fa);
	}

	.md-factors-ritual-name {
		padding: 4px 10px 2px;
		font-size: 0.65rem;
		color: var(--text-dimmer);
		text-transform: uppercase;
		letter-spacing: 0.05em;
		font-weight: 600;
	}

	.md-factor {
		padding: 5px 10px;
		border-top: 1px solid var(--border-mid);
	}

	.md-factor-header {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.md-factor-name {
		flex: 1;
		font-size: 0.72rem;
		color: var(--text);
		font-weight: 500;
	}

	.md-factor-levels {
		display: flex;
		gap: 3px;
	}

	.md-factor-lvl {
		width: 22px;
		height: 22px;
		border-radius: 4px;
		border: 1px solid var(--border-mid);
		background: transparent;
		color: var(--text-muted);
		font-size: 0.72rem;
		cursor: pointer;
		padding: 0;
		text-align: center;
		transition:
			background 0.1s,
			color 0.1s;
	}
	.md-factor-lvl.active {
		background: var(--text-accent, #60a5fa);
		color: #fff;
		border-color: transparent;
	}
	.md-factor-lvl:hover:not(.active) {
		background: rgba(255, 255, 255, 0.06);
		color: var(--text);
	}

	.md-factor-desc {
		margin-top: 2px;
		font-size: 0.67rem;
		color: var(--text-dimmer);
		line-height: 1.45;
	}
</style>
