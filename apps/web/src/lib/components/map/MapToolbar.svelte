<script lang="ts">
	/**
	 * The map dialog's toolbar (MapDialog): the map switcher (with "+ New
	 * map…"), then + Marker, Edit, the ruler, zoom out / in / fit, the layer
	 * new markers go on with the Layers menu, and Map options. Also the
	 * hidden file input a background image is picked with (`fileInput`).
	 *
	 * Everything it does is the dialog's: the callbacks.
	 */
	import Combobox from '#lib/components/Combobox.svelte';
	import MapLayersMenu from '#lib/components/MapLayersMenu.svelte';
	import { tooltip } from '#lib/actions/tooltip.js';
	import { mapListState, mapState } from '#lib/mapStore.svelte.js';
	import iconExpandSvg from '#icons/expand-solid.svg?raw';
	import iconZoomInSvg from '#icons/magnifying-glass-plus-solid.svg?raw';
	import iconZoomOutSvg from '#icons/magnifying-glass-minus-solid.svg?raw';
	import iconGearSvg from '#icons/gear-solid.svg?raw';
	import iconEditSvg from '#icons/pen-to-square-solid.svg?raw';
	import iconRulerSvg from '#icons/ruler-solid.svg?raw';
	import iconLocationDotSvg from '#icons/location-dot-solid.svg?raw';

	let {
		placing,
		measuring,
		hasScale,
		canEdit,
		zoom,
		minZoom,
		maxZoom,
		mobile,
		activeLayerName,
		fileInput = $bindable(null),
		onpickmap,
		onnewmap,
		ontoggleplacing,
		onedit,
		ontogglemeasure,
		onzoomin,
		onzoomout,
		onzoomfit,
		onoptions,
		onfilechosen,
	}: {
		/** + Marker is armed. */
		placing: boolean;
		/** The ruler is armed. */
		measuring: boolean;
		/** The map has a scale, so the ruler can measure. */
		hasScale: boolean;
		/** A marker is selected. */
		canEdit: boolean;
		zoom: number;
		minZoom: number;
		maxZoom: number;
		/** A phone-width screen: no fit button, no layer name. */
		mobile: boolean;
		/** The layer new markers go on. */
		activeLayerName: string;
		fileInput?: HTMLInputElement | null;
		onpickmap: (id: string) => void;
		onnewmap: () => void;
		ontoggleplacing: () => void;
		onedit: () => void;
		ontogglemeasure: () => void;
		onzoomin: () => void;
		onzoomout: () => void;
		onzoomfit: () => void;
		onoptions: () => void;
		onfilechosen: (e: Event) => void;
	} = $props();

	/** The switcher's popover, closed before a pick is acted on. */
	let pickerOpen = $state(false);
	const mapActions = [
		{
			label: '+ New map…',
			value: '+ New map',
			onselect: () => {
				pickerOpen = false;
				onnewmap();
			},
		},
	];
</script>

<div class="mp-toolbar">
	<div class="mp-tools mp-tools-map">
		<!-- Map switcher — shadcn-style combobox (Popover + Command). Same visual +
		     interaction as the marker link picker so the two chips on the dialog
		     stay consistent. Sits alone on the first row so long map names never
		     crowd out the zoom controls at phone widths. -->
		<Combobox
			bind:open={pickerOpen}
			items={mapListState.maps}
			getKey={(m) => m.id}
			getLabel={(m) => m.name}
			activeKey={mapState.activeId}
			onselect={(m) => {
				pickerOpen = false;
				onpickmap(m.id);
			}}
			triggerValue={mapState.name || 'Map'}
			searchPlaceholder="Search maps…"
			emptyText="No matching maps."
			ariaLabel="Switch, create, or manage maps"
			class="mp-picker-btn"
			actions={mapActions}
		/>
	</div>
	<div class="mp-tools mp-tools-actions">
		<button
			class="mp-btn mp-btn-add mp-btn-icon mp-btn-add-marker"
			class:mp-btn-add--armed={placing}
			onclick={ontoggleplacing}
			aria-pressed={placing}
			data-tour="map-add-marker"
			use:tooltip={placing
				? 'Click on the map to place the marker (Esc to cancel)'
				: 'Click, then tap the map to place a marker'}
			aria-label="Add marker"
			><span class="mp-btn-add-plus" aria-hidden="true">+</span>{@html iconLocationDotSvg}</button
		>
		<span class="mp-tool-divider" aria-hidden="true"></span>
		<!-- Edit selected marker — double-click and Ctrl/Cmd+E do the same thing;
		     the button surfaces the affordance for touch users. Cut / copy /
		     paste stay keyboard-only (Ctrl+X / +C / +V) to keep the toolbar
		     tight. -->
		<button
			class="mp-btn mp-btn-icon"
			onclick={onedit}
			disabled={!canEdit}
			use:tooltip={'Edit selected marker (double-click / Ctrl+E)'}
			aria-label="Edit marker">{@html iconEditSvg}</button
		>
		<!-- Measure distance — polyline ruler that only lights up when the map
		     has a scale defined (Map options → Scale). Click to arm, click on the
		     map to drop each waypoint, double-click on the map to commit + keep
		     the pins visible. Click the ruler button again (or Esc on desktop) to
		     clear the measurement entirely — this is the mobile abort path since
		     there's no Escape key on touch. -->
		<button
			class="mp-btn mp-btn-icon"
			class:mp-btn-add--armed={measuring}
			onclick={ontogglemeasure}
			disabled={!hasScale}
			aria-pressed={measuring}
			use:tooltip={hasScale
				? measuring
					? 'Click the map to add waypoints; Backspace undoes; Enter or double-click commits; Esc cancels'
					: 'Measure distance — click to arm the ruler'
				: 'Turn on Scale in Map options (⚙) to measure distances'}
			aria-label="Measure distance">{@html iconRulerSvg}</button
		>
		<span class="mp-tool-divider" aria-hidden="true"></span>
		<div class="mp-zoom" role="group" aria-label="Zoom controls">
			<button
				class="mp-btn mp-btn-icon"
				onclick={onzoomout}
				disabled={zoom <= minZoom}
				use:tooltip={`Zoom out (Ctrl/Cmd + wheel) — currently ${Math.round(zoom * 100)}%`}
				aria-label="Zoom out">{@html iconZoomOutSvg}</button
			>
			<button
				class="mp-btn mp-btn-icon"
				onclick={onzoomin}
				disabled={zoom >= maxZoom}
				use:tooltip={`Zoom in (Ctrl/Cmd + wheel) — currently ${Math.round(zoom * 100)}%`}
				aria-label="Zoom in">{@html iconZoomInSvg}</button
			>
			{#if !mobile}
				<button
					class="mp-btn mp-btn-icon"
					onclick={onzoomfit}
					disabled={zoom === 1}
					use:tooltip={'Fit map to view (100%)'}
					aria-label="Fit to view">{@html iconExpandSvg}</button
				>
			{/if}
		</div>
		<span class="mp-tool-divider" aria-hidden="true"></span>
		{#if !mobile}
			<span class="mp-active-layer" use:tooltip={'New markers go on this layer'}
				>{activeLayerName}</span
			>
		{/if}
		<MapLayersMenu />
		<span class="mp-tool-divider" aria-hidden="true"></span>
		<button
			class="mp-btn mp-btn-icon mp-btn-gear"
			onclick={onoptions}
			use:tooltip={'Map options — names, grid, scale bar, danger zone'}
			aria-label="Map options">{@html iconGearSvg}</button
		>
	</div>
	<input
		id="mp-file-input"
		name="mp-file-input"
		bind:this={fileInput}
		type="file"
		accept="image/*"
		hidden
		onchange={onfilechosen}
	/>
</div>
