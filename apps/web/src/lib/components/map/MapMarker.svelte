<svelte:options namespace="svg" />

<script lang="ts">
	/**
	 * One marker on the map (MapDialog's canvas): its icon (coloured, with a
	 * halo so it reads over any background) or a plain dot when the icon is
	 * missing, the selection square when selected, and its label beside the
	 * icon (or centred, with no icon). Drawn at its point in world units,
	 * then `scale(1/zoom)` so it stays the same size on screen at any zoom.
	 *
	 * Markers take no pointer events of their own: the dialog hit-tests the
	 * map's coordinates (markersAt).
	 */
	import { DEFAULT_MARKER_COLOR, haloColor, mapGlyphInner } from '#lib/mapConstants.js';
	import { normalizeAngle } from '#lib/mapGeometry.js';
	import { LABEL_SIZE_MULT, labelPlacement, labelStyleCss } from '#lib/mapLabel.js';
	import {
		markerScale,
		markerShowsIcon,
		markerShowsLabel,
		type MapMarker,
	} from '#lib/mapStore.svelte.js';
	import { resolveMarkerIcon } from '#lib/settlementIcons.svelte.js';

	let {
		marker: m,
		x,
		y,
		zoom,
		selected,
		dragging,
		iconSize,
		labelGap,
		labelFontSize,
		pxPerUnit,
	}: {
		marker: MapMarker;
		/** Where it's drawn: its own point, or the drag's while it's dragged. */
		x: number;
		y: number;
		zoom: number;
		selected: boolean;
		dragging: boolean;
		/** The icon's box, in world units (bigger on phones). */
		iconSize: number;
		/** Between the icon's edge and its label, in world units. */
		labelGap: number;
		/** The label's font size, in world units at zoom 1. */
		labelFontSize: number;
		/** Screen pixels per world unit, which tells mapGlyphInner how big
		 *  the icon really draws (small ones skip wall patterns). */
		pxPerUnit: number;
	} = $props();

	/** Raster (PNG) icons and layered settlement-kit icons are detailed art
	 *  that reads visually smaller than the bold vector glyph silhouettes at
	 *  the same box size, so they render at this multiple of the icon size.
	 *  Vector icons stay at 1×. The marker's `<svg>` element is enlarged and
	 *  re-centred on the anchor point (not the image inside a fixed box), so
	 *  nothing clips. */
	const RASTER_ICON_SCALE = 2;

	const ic = $derived(resolveMarkerIcon(m));
	const color = $derived(m.color || DEFAULT_MARKER_COLOR);
	const halo = $derived(haloColor(color));
	const showIcon = $derived(markerShowsIcon(m));
	const showLabel = $derived(markerShowsLabel(m));
	const rot = $derived(normalizeAngle(m.angle));
	/** The icon's size at 1×, before the marker's own scale. */
	const baseExtent = $derived(iconSize * (ic?.raster || ic?.layered ? RASTER_ICON_SCALE : 1));
</script>

<!--
	`scale(1/zoom)` keeps the whole marker (icon + label + strokes) a constant
	on-screen size regardless of zoom — children keep their world-unit sizes;
	the scale absorbs the zoom. When the marker shows no icon (a label-only
	`type`, or no icon chosen) the label centres both axes on the point
	instead of hanging below where the icon would be.
-->
<g
	class="mp-marker"
	data-marker-id={m.id}
	class:mp-marker-selected={selected}
	class:mp-marker-dragging={dragging}
	transform="translate({x} {y}) scale({1 / zoom}) rotate({rot})"
>
	{#if showIcon && ic}
		{@const iconExtent = baseExtent * markerScale(m)}
		<svg
			class="mp-marker-icon"
			x={-iconExtent / 2}
			y={-iconExtent / 2}
			width={iconExtent}
			height={iconExtent}
			viewBox={ic.viewBox}
		>
			<!--
				mapGlyphInner() colours the glyph to the marker's `color` and lays a
				white halo behind it so the icon stays readable over any background
				map — a `paint-order="stroke"` halo for vector icons (pinned to 2
				device px via non-scaling-stroke, matching the label halo) and a
				dilated-alpha white flood for raster (PNG) icons, whose black
				line-art is tinted through the same call. `m.id` keys the raster
				filter id.
			-->
			{@html mapGlyphInner(ic, color, `mk-${m.id}`, true, iconExtent * pxPerUnit)}
		</svg>
	{:else if showIcon}
		<!-- Legacy/broken slug: fall back to a plain dot so the marker doesn't
		     vanish. Non-scaling stroke + stroke-width 2 for the same halo weight
		     everywhere. -->
		<circle
			r={(iconSize * markerScale(m)) / 2 - 0.04}
			fill={color}
			stroke={halo}
			stroke-width="2"
			paint-order="stroke"
			vector-effect="non-scaling-stroke"
		/>
	{/if}
	{#if selected}
		<!-- Selection outline — a square wrapping the icon itself, drawn inside
		     the marker group so it shares the icon's zoom compensation and
		     rotation and is sized from the icon's real extent: layered
		     settlement and raster icons draw at RASTER_ICON_SCALE, so a fixed
		     square was hidden under them. `non-scaling-stroke` keeps the outline
		     a fixed screen weight. Drawn AFTER the icon, with margin to clear it,
		     so the icon's halo can't paint over it. -->
		{@const cell = baseExtent * 1.3 * markerScale(m)}
		<rect
			class="mp-marker-selection"
			x={-cell / 2}
			y={-cell / 2}
			width={cell}
			height={cell}
			vector-effect="non-scaling-stroke"
		/>
	{/if}
	{#if showLabel}
		{@const labelCss = labelStyleCss(m.labelStyle)}
		{#if showIcon}
			<!-- Label placement intentionally ignores `markerScale(m)`: only the
			     icon scales, the label stays anchored where the default-sized
			     icon's edge would be. A marker set to 3× has its glyph drawn 3×
			     bigger but the label still hangs at the 1× offset, so a group of
			     mixed-size markers lines their labels up to the same visual
			     baseline (and label text size, driven by `labelStyle.size`,
			     remains the only control that changes label size). -->
			{@const p = labelPlacement(
				m.labelPosition ?? 'bottom',
				baseExtent / 2,
				labelGap,
				labelFontSize * LABEL_SIZE_MULT[m.labelStyle?.size ?? 'md'],
			)}
			<text
				class="mp-marker-label"
				fill={color}
				style={`--halo:${halo}${labelCss ? ';' + labelCss : ''}`}
				vector-effect="non-scaling-stroke"
				x={p.x}
				y={p.y}
				text-anchor={p.anchor}
				dominant-baseline={p.baseline}>{m.label}</text
			>
		{:else}
			<text
				class="mp-marker-label mp-marker-label--centered"
				fill={color}
				style={`--halo:${halo}${labelCss ? ';' + labelCss : ''}`}
				vector-effect="non-scaling-stroke"
				text-anchor="middle"
				y="0">{m.label}</text
			>
		{/if}
	{/if}
</g>

<style>
	/* Global, as they were in MapDialog: map exports (mapExport.ts) read
	   these drawing styles off the live map. */
	:global(.mp-marker) {
		pointer-events: none;
	}
	/* Selected marker owns its own pointer/touch: pointer-events: auto so
	   a tap lands on the icon (not the capture rect below), and
	   touch-action: none so a mobile finger-drag on it moves the marker
	   instead of the browser stealing the gesture as a native pan of the
	   .mp-canvas container. Only the selected marker takes this — every
	   other marker still falls through to markersAt hit-testing via the
	   capture rect, so panning from anywhere else on the map still works
	   naturally. */
	:global(.mp-marker-selected) {
		filter: drop-shadow(0 0 3px var(--text-accent));
		pointer-events: auto;
		touch-action: none;
	}
	/* Selection outline — a bright square around the snap-cell the
	   selected marker sits in. Sizes with the sub-grid at current zoom
	   so it always matches the granularity the user is placing at. */
	:global(.mp-marker-selection) {
		fill: none;
		stroke: var(--text-accent);
		stroke-width: 2;
		pointer-events: none;
	}
	:global(.mp-marker-dragging) {
		opacity: 0.85;
	}
	/* Cursor cue for markers under the pointer (only when not in placing
	   mode, since placing has its own crosshair cue). Since the grid-
	   capture rect is what receives the pointer, we can't target markers
	   directly for hover cursor — but a `grab` cursor over the whole
	   canvas would be misleading. Leave the default `pointer` on the
	   capture rect and rely on the drag threshold to feel discoverable. */
	:global(.mp-marker-icon) {
		overflow: visible;
	}
	/* `vector-effect` is NOT inherited per the SVG spec, so setting it
	   on the wrapping <g> doesn't reach the child <path> elements
	   pulled in via `{@html ic.inner}`. Force it on every descendant
	   here so the icon halo renders at 2 device pixels — same weight
	   as the label halo. Without this the stroke was being interpreted
	   in the icon's local viewBox coords (~2/640 of an icon unit,
	   invisible). */
	:global(.mp-marker-icon *) {
		vector-effect: non-scaling-stroke;
	}
	:global(.mp-marker-label) {
		/* Font size is in world units at zoom 1. The parent `<g>` applies
		   `scale(1/zoom)`, which cancels the zoom so labels render at a
		   constant screen size at any zoom level. Fill is set inline to
		   the marker's colour so the label reads as the annotation, not
		   as generic body text. Stroke uses `vector-effect: non-scaling-
		   stroke` (set on the element) so `1` translates to 1 device
		   pixel — a crisp white halo that traces cleanly against a
		   busy background map. Labels never capture pointer events —
		   they can extend well past the icon (esp. position: right /
		   top-right / etc), and a tap on the far end of the label should
		   not arm a drag or block a mobile pan gesture that starts
		   there. Only the icon captures.
		   No `text-anchor` here on purpose — each label carries its own
		   text-anchor attribute (start/middle/end) matching its position
		   (labelPlacement). A CSS `text-anchor` here beats the SVG
		   presentation attribute per the spec, which used to force every
		   label to `middle` and made left/right positioned labels sit
		   centered on their anchor point instead of aligning to the far
		   side of it — so a `left` label overlapped the icon by half its
		   width.
		   Font: Fira Sans — a humanist sans that stays legible at label
		   size under the halo (the serif it replaced, EB Garamond, broke
		   up there: thin strokes, small x-height), with real bold (loaded
		   at 400/700/800) and true italics for each (see app.html).
		   Small caps go through `font-variant: small-caps` (see
		   labelStyleCss), browser-synthesised from its caps. Falls back
		   through the UI stack when Fira Sans isn't available. */
		font-family: 'Fira Sans', var(--font-ui);
		font-size: calc(0.24px * var(--label-size-mult, 1));
		font-weight: 400;
		paint-order: stroke fill;
		pointer-events: none;
		/* Halo colour is set inline per marker via `--halo` (haloColor of
		   the label colour): white behind a dark label, black behind a
		   light one so it never vanishes on a light map. Falls back to
		   white when `--halo` is absent. */
		stroke: var(--halo, #fff);
		stroke-width: 2;
		stroke-linejoin: round;
	}
	/* Doubled on mobile so labels stay legible when the whole map
	   is inside a phone-width viewport. Matches the ICON_SIZE
	   doubling in the marker render loop. Mobile keeps stroke-width
	   at 1 device px: phone displays are 2–3× DPR, so a non-scaling-
	   `stroke-width: 1` already renders as a thicker halo there, and
	   the desktop bump (2) would swallow the label glyphs. */
	@media (max-width: 640px) {
		:global(.mp-marker-label) {
			font-size: calc(0.48px * var(--label-size-mult, 1));
			stroke-width: 1;
		}
	}
	/* Label-only markers (no icon chosen) centre both axes on the point
	   instead of sitting below where the icon would be. */
	:global(.mp-marker-label--centered) {
		dominant-baseline: central;
	}
</style>
