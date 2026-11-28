<script lang="ts">
	/**
	 * The map's scale bar (Map options → Scale), on an SVG laid over the
	 * canvas at its pixel size, so it stays put and the same size while the
	 * map pans and zooms underneath. Clicks pass through it.
	 *
	 * One segment is one grid cell wide at zoom 1. At other zooms the cells
	 * draw bigger or smaller than the bar, so the tick labels rescale to keep
	 * the ruler honest: the distance per segment is the map's per-cell
	 * distance ÷ zoom.
	 */
	import type { MapServerSettings } from '#lib/mapStore.svelte.js';

	let {
		width,
		height,
		cols,
		zoom,
		scale,
	}: {
		/** The canvas, in pixels. */
		width: number;
		height: number;
		/** The grid's columns, for a cell's width. */
		cols: number;
		zoom: number;
		scale: MapServerSettings['scale'];
	} = $props();

	const geom = $derived.by(() => {
		const cellW = width / cols;

		const sb = scale ?? {};
		const sbEnabled = sb.enabled === true;
		const sbSegments = sb.segments ?? 4;
		const sbPerCellAtZoom1 = sb.perHex ?? 5;
		const sbPerSegment = sbPerCellAtZoom1 / zoom;
		const sbUnit = sb.unit ?? 'miles';
		const sbSegW = cellW;
		const sbTotalW = sbSegments * sbSegW;
		// Slim bar (~half the old height) — reads clearly at a glance but
		// stops covering marker labels near the bottom edge.
		const sbH = Math.max(3, Math.round(cellW * 0.15));
		const sbBottomMargin = 24;
		const sbLeftMargin = 20;
		return {
			sbEnabled,
			sbSegments,
			sbPerSegment,
			sbUnit,
			sbSegW,
			sbTotalW,
			sbH,
			sbX: sbLeftMargin,
			sbY: height - sbBottomMargin - sbH,
		};
	});

	/** A tick's label: always the nearest integer, so the ruler stays
	 *  legible in the narrow overlay. */
	const tick = (n: number) => String(Math.round(n));
</script>

<svg class="mp-overlay-svg" {width} {height} viewBox="0 0 {width} {height}" aria-hidden="true">
	{#if geom.sbEnabled}
		<g class="mp-scale" transform="translate({geom.sbX} {geom.sbY})">
			{#each Array(geom.sbSegments) as _, i (`ss-${i}`)}
				<rect
					x={i * geom.sbSegW}
					y="0"
					width={geom.sbSegW}
					height={geom.sbH}
					fill={i % 2 === 0 ? '#111' : '#fff'}
					stroke="#111"
					stroke-width="0.75"
				/>
			{/each}
			{#each Array(geom.sbSegments + 1) as _, i (`st-${i}`)}
				<text class="mp-scale-tick" x={i * geom.sbSegW} y={-4} text-anchor="middle"
					>{tick(i * geom.sbPerSegment)}</text
				>
			{/each}
			<text class="mp-scale-unit" x={geom.sbTotalW / 2} y={geom.sbH + 12} text-anchor="middle"
				>{geom.sbUnit === 'miles' ? 'MILES' : 'KM'}</text
			>
		</g>
	{/if}
</svg>

<style>
	/* Overlay SVG — floats above .mp-canvas at fixed canvas-pixel
	   dimensions so the scale bar stays put while the map pans and zooms
	   underneath. pointer-events: none so clicks pass through to the
	   click-capture rect. */
	:global(.mp-overlay-svg) {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	/* Scale bar overlay — parchment-style black-and-white with a soft
	   drop-shadow so it reads over both light and dark map images. */
	:global(.mp-scale-tick) {
		font-family: var(--font-ui);
		font-size: 9px;
		font-weight: 600;
		fill: #111;
		paint-order: stroke fill;
		stroke: #fff;
		stroke-width: 2.5px;
		stroke-linejoin: round;
	}
	:global(.mp-scale-unit) {
		font-family: var(--font-ui);
		font-size: 8px;
		font-weight: 700;
		letter-spacing: 0.08em;
		fill: #111;
		paint-order: stroke fill;
		stroke: #fff;
		stroke-width: 2.5px;
		stroke-linejoin: round;
	}
	:global(.mp-scale rect) {
		filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.25));
	}
</style>
