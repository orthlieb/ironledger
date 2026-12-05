<script lang="ts">
	/**
	 * The heart after a foe's progress when it regenerates (YRT's
	 * `regenerates`): Font Awesome Pro's heart, in the colour of the badge or
	 * pill it sits in. Shown on the Foes area's Progress badge and the foe
	 * picker's and foe roll's Progress pills, whose tooltip gives the rule
	 * (progressRule). Renders nothing for a foe that doesn't regenerate.
	 */
	import type { FoeDef } from '#lib/types.js';
	import { foeExtraFlag } from '#lib/foeExtras.js';
	import heartSvg from '#icons/icon-heart.svg?raw';

	let { def }: { def: FoeDef | undefined | null } = $props();
</script>

{#if foeExtraFlag(def, 'yrt', 'regenerates')}
	<span class="regenerate-mark" role="img" aria-label="Regeneration" data-regenerates="true"
		>{@html heartSvg}</span
	>
{/if}

<style>
	.regenerate-mark {
		display: inline-flex;
		align-items: center;
		margin-left: 0.3em;
		vertical-align: -0.1em;
	}
	.regenerate-mark :global(svg) {
		width: 1.05em;
		height: 1.05em;
		fill: currentColor;
	}
	.regenerate-mark :global(svg path) {
		fill: currentColor;
	}
</style>
