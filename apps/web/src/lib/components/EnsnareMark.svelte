<script lang="ts">
	/**
	 * The web after a foe's harm when it ensnares (YRT's `ensnares`): the Font
	 * Awesome Pro spider-web, in the colour of the badge or pill it sits in.
	 * Shown on the Foes area's Harm badge and the foe picker's and foe roll's
	 * Harm pills, whose tooltip gives the rule (harmRule). Renders nothing for
	 * a foe that doesn't ensnare.
	 */
	import type { FoeDef } from '#lib/types.js';
	import { foeExtraFlag } from '#lib/foeExtras.js';
	import webSvg from '#icons/spider-web.svg?raw';

	let { def }: { def: FoeDef | undefined | null } = $props();
</script>

{#if foeExtraFlag(def, 'yrt', 'ensnares')}
	<span class="ensnare-mark" role="img" aria-label="Ensnaring" data-ensnaring="true"
		>{@html webSvg}</span
	>
{/if}

<style>
	.ensnare-mark {
		display: inline-flex;
		align-items: center;
		margin-left: 0.3em;
		vertical-align: -0.12em;
	}
	.ensnare-mark :global(svg) {
		width: 1.05em;
		height: 1.05em;
		fill: currentColor;
	}
	.ensnare-mark :global(svg path) {
		fill: currentColor;
	}
</style>
