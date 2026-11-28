<script lang="ts">
	/**
	 * A move's three outcomes as the Moves dialog previews them: strong hit,
	 * weak hit, miss (those the move has). `display` renders an outcome's text
	 * (the dialog resolves its harm links); value links are inert here, live
	 * only once rolled into the log. `tour` marks the block for a tutorial.
	 */
	import type { MoveDefinition } from '@ironledger/shared';

	let {
		move: m,
		display,
		tour,
	}: {
		move: MoveDefinition;
		display: (html: string | undefined) => string;
		tour?: string;
	} = $props();
</script>

{#if m.strong || m.weak || m.miss}
	<div class="md-outcomes" data-tour={tour}>
		{#if m.strong}
			<div class="md-outcome-section" style:--outcome-color="var(--color-success, #34d399)">
				<div class="md-outcome-label md-outcome-strong">Strong Hit</div>
				<div class="md-outcome-text">{@html display(m.strong)}</div>
			</div>
		{/if}
		{#if m.weak}
			<div class="md-outcome-section" style:--outcome-color="var(--color-momentum, #60a5fa)">
				<div class="md-outcome-label md-outcome-weak">Weak Hit</div>
				<div class="md-outcome-text">{@html display(m.weak)}</div>
			</div>
		{/if}
		{#if m.miss}
			<div class="md-outcome-section" style:--outcome-color="var(--color-danger, #ef4444)">
				<div class="md-outcome-label md-outcome-miss">Miss</div>
				<div class="md-outcome-text">{@html display(m.miss)}</div>
			</div>
		{/if}
	</div>
{/if}

<style>
	.md-outcomes {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.md-outcome-section {
		padding: 6px 8px;
		border-left: 3px solid var(--outcome-color, var(--border));
		border-radius: 0 4px 4px 0;
		background: var(--bg-inset);
	}
	.md-outcome-label {
		font-family: var(--font-ui);
		font-size: 0.65rem;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		margin-bottom: 3px;
	}
	.md-outcome-strong {
		color: var(--color-success, #34d399);
	}
	.md-outcome-weak {
		color: var(--color-momentum, #60a5fa);
	}
	.md-outcome-miss {
		color: var(--color-danger, #ef4444);
	}
	.md-outcome-text {
		font-family: var(--font-ui);
		font-size: 0.76rem;
		color: var(--text-muted);
		line-height: 1.5;
	}
	.md-outcome-text :global(.log-only) {
		display: none;
	}
	/* renderRich wraps prose in <p>; zero the browser default so spacing matches
	   the old inline output (last-child flush to the container). */
	.md-outcome-text :global(p) {
		margin: 0 0 4px;
	}
	.md-outcome-text :global(p:last-child) {
		margin-bottom: 0;
	}
	.md-outcome-text :global(strong) {
		color: var(--text);
		font-weight: 600;
	}
	.md-outcome-text :global(ul) {
		margin: 3px 0;
		padding-left: 1.3em;
	}
	.md-outcome-text :global(li) {
		margin-bottom: 2px;
	}
	.md-outcome-text :global(a) {
		color: var(--text-accent);
		text-decoration: underline;
		cursor: pointer;
	}
	/* Value links are inert in an outcome preview: they come alive in the log,
	   once the roll is made. Move and oracle links stay live. */
	.md-outcome-text :global(a.cmd-link:not([data-verb])) {
		pointer-events: none;
		cursor: default;
		text-decoration: none;
	}
	/* Harm placeholder: no foe context — player must resolve manually */
	.md-outcome-text :global(.harm-note) {
		font-style: italic;
		color: var(--text-dimmer);
	}
</style>
