<script lang="ts">
	/**
	 * A badge for each escalating mechanic a foe has but escalating harm (YRT's
	 * escalating defense), its tooltip the rule (foeExtras.ts's
	 * ESCALATION_RULES). Shown in the Foes area's pills row and in the foe
	 * picker's and the foe roll's, so a foe that escalates says so before it's
	 * chosen. Escalating harm needs no badge: its Harm badge reads "Harm: N ↑"
	 * and carries the rule (harmRule). Renders nothing for a foe without one.
	 */
	import type { FoeDef } from '#lib/types.js';
	import { foeEscalations } from '#lib/foeExtras.js';
	import { tooltip } from '#lib/actions/tooltip.js';

	let { def }: { def: FoeDef | undefined | null } = $props();

	const escalations = $derived(foeEscalations(def).filter((e) => e.kind !== 'harm'));
</script>

{#each escalations as e (e.kind)}
	<span
		class="foe-escalation foe-escalation--{e.kind}"
		data-escalation={e.kind}
		aria-label={e.rule}
		role="note"
		use:tooltip={e.rule}>{e.label} ↓</span
	>
{/each}

<style>
	.foe-escalation {
		font-family: var(--font-ui);
		font-size: 0.6rem;
		font-weight: 600;
		font-style: italic;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		padding: 2px 7px;
		border-radius: 10px;
		border: 1px dashed color-mix(in srgb, currentColor 55%, transparent);
		line-height: 1;
		white-space: nowrap;
		flex-shrink: 0;
		cursor: help;
	}
	.foe-escalation--harm {
		background: rgba(239, 68, 68, 0.12);
		color: #ef4444;
	}
	.foe-escalation--defense {
		background: rgba(96, 165, 250, 0.12);
		color: #60a5fa;
	}
</style>
