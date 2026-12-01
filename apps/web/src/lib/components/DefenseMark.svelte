<script lang="ts">
	/**
	 * The shield after a foe's progress when its defense escalates (YRT's
	 * `escalatesDefense`), in the colour of the badge or pill it sits in. Shown
	 * on the Foes area's Progress badge and the foe picker's and foe roll's
	 * Progress pills, whose tooltip gives the rule (progressRule). Renders
	 * nothing for a foe whose defense doesn't escalate.
	 */
	import type { FoeDef } from '#lib/types.js';
	import { foeExtraFlag } from '#lib/foeExtras.js';
	import shieldSvg from '#icons/shield-halved-solid.svg?raw';

	let { def }: { def: FoeDef | undefined | null } = $props();
</script>

{#if foeExtraFlag(def, 'yrt', 'escalatesDefense')}
	<span class="defense-mark" role="img" aria-label="Escalating defense" data-defense-mark="true"
		>{@html shieldSvg}</span
	>
{/if}

<style>
	.defense-mark {
		display: inline-flex;
		align-items: center;
		margin-left: 0.3em;
		vertical-align: -0.1em;
	}
	.defense-mark :global(svg) {
		width: 0.95em;
		height: 0.95em;
		fill: currentColor;
	}
	.defense-mark :global(svg path) {
		fill: currentColor;
	}
</style>
