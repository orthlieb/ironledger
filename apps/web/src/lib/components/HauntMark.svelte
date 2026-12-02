<script lang="ts">
	/**
	 * The ghost after a foe's harm when it haunts (YRT's `haunts`): the Font
	 * Awesome Free ghost, in the colour of the badge or pill it sits in.
	 * Shown on the Foes area's Harm badge and the foe picker's and foe roll's
	 * Harm pills, whose tooltip gives the rule (harmRule). Renders nothing for
	 * a foe that doesn't haunt.
	 */
	import type { FoeDef } from '#lib/types.js';
	import { foeExtraFlag } from '#lib/foeExtras.js';
	import ghostSvg from '#icons/ghost.svg?raw';

	let { def }: { def: FoeDef | undefined | null } = $props();
</script>

{#if foeExtraFlag(def, 'yrt', 'haunts')}
	<span class="haunt-mark" role="img" aria-label="Haunting" data-haunting-mark="true"
		>{@html ghostSvg}</span
	>
{/if}

<style>
	.haunt-mark {
		display: inline-flex;
		align-items: center;
		margin-left: 0.3em;
		vertical-align: -0.12em;
	}
	.haunt-mark :global(svg) {
		width: 1.05em;
		height: 1.05em;
		fill: currentColor;
	}
	.haunt-mark :global(svg path) {
		fill: currentColor;
	}
</style>
