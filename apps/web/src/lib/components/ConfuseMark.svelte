<script lang="ts">
	/**
	 * The spiral after a foe's harm when it confuses (YRT's `confuses`):
	 * Jaya99's spiral (Noun Project), in the colour of the badge or pill it
	 * sits in. Shown on the Foes area's Harm badge and the foe picker's and
	 * foe roll's Harm pills, whose tooltip gives the rule (harmRule). Renders
	 * nothing for a foe that doesn't confuse.
	 */
	import type { FoeDef } from '#lib/types.js';
	import { foeExtraFlag } from '#lib/foeExtras.js';
	import spiralSvg from '#icons/spiral.svg?raw';

	let { def }: { def: FoeDef | undefined | null } = $props();
</script>

{#if foeExtraFlag(def, 'yrt', 'confuses')}
	<span class="confuse-mark" role="img" aria-label="Confusion" data-confuses="true"
		>{@html spiralSvg}</span
	>
{/if}

<style>
	.confuse-mark {
		display: inline-flex;
		align-items: center;
		margin-left: 0.3em;
		vertical-align: -0.12em;
	}
	.confuse-mark :global(svg) {
		width: 1.05em;
		height: 1.05em;
		fill: currentColor;
	}
	.confuse-mark :global(svg path) {
		fill: currentColor;
	}
</style>
