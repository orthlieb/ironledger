<svelte:options namespace="svg" />

<script lang="ts">
	/**
	 * The measuring tool's polyline on the map (MapDialog's canvas): the
	 * waypoints, the line through them (and on to the pointer while the tool
	 * is armed), and the running distance by its far end. In world units, so
	 * it pans and zooms with the map; strokes keep their screen weight
	 * (non-scaling-stroke). Drawn after the markers so a dense cluster never
	 * hides it.
	 */
	import { formatMapDistance, polylineLength } from '#lib/mapGeometry.js';

	type Pt = { x: number; y: number };

	let {
		measuring,
		points,
		cursor,
		perCell,
		unit,
	}: {
		/** The tool is armed: the line runs on to the pointer. */
		measuring: boolean;
		/** The waypoints placed. */
		points: Pt[];
		/** The pointer, while it's over the map. */
		cursor: Pt | null;
		/** The map's scale: distance per grid cell. */
		perCell: number;
		unit: 'miles' | 'km';
	} = $props();

	const pts = $derived(measuring && cursor && points.length > 0 ? [...points, cursor] : points);
	/** The committed waypoints, plus the pending segment to the cursor. */
	const total = $derived(polylineLength(cursor ? [...points, cursor] : points));
</script>

{#if pts.length > 1}
	<polyline
		class="mp-measure-line"
		points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
		fill="none"
		vector-effect="non-scaling-stroke"
	/>
{/if}
{#each points as pt, i (`mp-${i}`)}
	<circle class="mp-measure-dot" cx={pt.x} cy={pt.y} r="0.06" />
{/each}
{#if pts.length > 1}
	{@const last = pts[pts.length - 1]}
	<text
		class="mp-measure-total"
		x={last.x + 0.15}
		y={last.y - 0.15}
		font-size="0.35"
		paint-order="stroke"
		stroke="#fff"
		stroke-width="0.05"
		stroke-linejoin="round">{formatMapDistance(total, perCell, unit)}</text
	>
{/if}

<style>
	/* Global, as they were in MapDialog: map exports (mapExport.ts) read
	   these drawing styles off the live map. */
	/* Measure-ruler overlay drawn inside the world-coord SVG. Colour is
	   the app accent so it reads as a UI overlay, not map content; the
	   dashed line makes it easy to tell from a marker's radial link. */
	:global(.mp-measure-line) {
		stroke: var(--text-accent);
		stroke-width: 2;
		stroke-dasharray: 6 4;
		stroke-linecap: round;
		stroke-linejoin: round;
		pointer-events: none;
	}
	/* Waypoint dot: `r` is in the map's world units (grid cells), and
	   the halo is a narrow world-unit stroke rather than a
	   non-scaling-stroke — iOS Safari doesn't honour non-scaling-stroke
	   on descendants of an SVG with `preserveAspectRatio: none`, so a
	   `stroke-width: 1.5` there would render as 1.5 world units (~40 px
	   at typical mobile scales), which is what the initial ruler
	   commit shipped and looked like a giant translucent blob. Small
	   world-unit values keep the render consistent between desktop and
	   mobile. */
	:global(.mp-measure-dot) {
		fill: var(--text-accent);
		stroke: #fff;
		stroke-width: 0.02;
		pointer-events: none;
	}
	:global(.mp-measure-total) {
		font-family: var(--font-ui);
		font-weight: 700;
		fill: var(--text-accent);
		pointer-events: none;
	}
</style>
