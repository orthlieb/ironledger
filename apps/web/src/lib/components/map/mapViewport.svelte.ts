/**
 * The map dialog's view (MapDialog): its zoom, and its pan as the canvas's
 * scroll.
 *
 * The SVG's viewBox is fixed at world units (0 0 cols rows); zoom scales
 * its rendered pixel size and the canvas div's `overflow: auto` handles the
 * pan. Both persist server-side per map (settings.view: zoom, and the pan
 * as a fraction of the scrollable area), and are restored once per (open ×
 * active map). Ctrl/Cmd + wheel (and a trackpad pinch, which arrives as
 * the same event) zooms around the pointer; a two-finger touch pinch zooms
 * around its midpoint.
 *
 * The arithmetic is #lib/mapView.ts's; `MapViewport` wires it to the canvas.
 */
import { mapState, persistSettings } from '#lib/mapStore.svelte.js';
import { clampZoom, scrollAfterZoom, scrollFraction } from '#lib/mapView.js';

/**
 * The view's state and gestures, for one MapDialog. Create it during the
 * component's setup: the constructor sets up the effects that restore the
 * saved view and listen for wheel and pinch on the canvas.
 */
export class MapViewport {
	zoom = $state(1);
	/** The saved zoom has been applied (this open, this map). */
	hydratedZoom = false;
	/** The saved pan has been applied (this open, this map). Until then a
	 *  scroll isn't saved, and a canvas resize doesn't re-pan. */
	restoredPan = false;

	#canvas: () => HTMLDivElement | null;
	#zoomSaveTimer: ReturnType<typeof setTimeout> | null = null;
	#panSaveTimer: ReturnType<typeof setTimeout> | null = null;
	#lastRestoredMapId: string | null = null;
	#pinchStartDist = 0;
	#pinchStartZoom = 1;
	#pinchCenterX = 0;
	#pinchCenterY = 0;

	/**
	 * @param canvas  The scrolling canvas div.
	 * @param size    The map SVG's pixel size, which grows with the zoom:
	 *                the pan is restored once it has.
	 * @param onPinchStart  A second finger came down (a pinch, not a long
	 *                press).
	 */
	constructor(
		canvas: () => HTMLDivElement | null,
		size: () => { width: number; height: number },
		onPinchStart: () => void,
	) {
		this.#canvas = canvas;

		/** Apply the active map's saved zoom (or reset to fit when it has none). */
		$effect(() => {
			if (this.hydratedZoom) return;
			if (!mapState.loaded) return;
			const saved = mapState.settings.view?.zoom;
			this.zoom = typeof saved === 'number' && saved > 0 ? clampZoom(saved) : 1;
			this.hydratedZoom = true;
		});

		// Re-arm the restore whenever the active map changes so each map
		// applies its own saved zoom + pan (the guards would otherwise stick
		// after the first map and leave later maps at the previous view).
		$effect(() => {
			const id = mapState.activeId;
			if (id === this.#lastRestoredMapId) return;
			this.#lastRestoredMapId = id;
			this.arm();
		});

		/** Restore the saved pan fraction once the SVG has grown to its zoomed
		 *  size and the canvas is actually scrollable. Re-armed by `arm()` on
		 *  reopen / map switch.
		 *
		 *  Reading the SVG's size (which folds in the zoom) is load-bearing: it
		 *  makes this re-run *after* the zoom effect enlarges the SVG. Without
		 *  it this ran once at fit size — while the 2× SVG was still only
		 *  scheduled to paint — measured no scroll range, bailed, and never
		 *  restored a zoomed-in map's scroll on reopen. The rAF then measures
		 *  `scrollWidth` after the enlarged SVG has painted. */
		$effect(() => {
			if (this.restoredPan) return;
			const el = this.#canvas();
			if (!el) return;
			if (!mapState.loaded) return;
			const { width, height } = size();
			if (width <= 0 || height <= 0) return;
			const pan = mapState.settings.view?.pan;
			const raf = requestAnimationFrame(() => {
				if (this.restoredPan || !el) return;
				const maxX = el.scrollWidth - el.clientWidth;
				const maxY = el.scrollHeight - el.clientHeight;
				if (maxX <= 0 && maxY <= 0) return; // not scrollable yet — a later run catches it
				el.scrollLeft = Math.max(0, maxX) * (pan?.fx ?? 0.5);
				el.scrollTop = Math.max(0, maxY) * (pan?.fy ?? 0.5);
				this.restoredPan = true;
			});
			return () => cancelAnimationFrame(raf);
		});

		// Wheel + trackpad pinch. Svelte's `onwheel` adds a passive listener,
		// and browsers ignore `preventDefault` on a passive wheel event —
		// including the ctrl+wheel a trackpad pinch synthesises — so attach
		// it with `passive: false`, or the pinch zooms the page instead.
		$effect(() => {
			const el = this.#canvas();
			if (!el) return;
			const handler = (ev: WheelEvent) => this.#onWheel(ev);
			el.addEventListener('wheel', handler, { passive: false });
			return () => el.removeEventListener('wheel', handler);
		});

		// Touch pinch: two fingers zoom around their midpoint. `passive: false`
		// so the browser's page zoom can be prevented.
		$effect(() => {
			const el = this.#canvas();
			if (!el) return;
			const start = (e: TouchEvent) => {
				if (e.touches.length !== 2) return;
				e.preventDefault();
				onPinchStart();
				const [t1, t2] = [e.touches[0], e.touches[1]];
				this.#pinchStartDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
				this.#pinchStartZoom = this.zoom;
				const rect = el.getBoundingClientRect();
				this.#pinchCenterX = (t1.clientX + t2.clientX) / 2 - rect.left;
				this.#pinchCenterY = (t1.clientY + t2.clientY) / 2 - rect.top;
			};
			const move = (e: TouchEvent) => {
				if (e.touches.length !== 2 || this.#pinchStartDist <= 0) return;
				e.preventDefault();
				const [t1, t2] = [e.touches[0], e.touches[1]];
				const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
				if (dist <= 0) return;
				const factor = dist / this.#pinchStartDist;
				this.zoomAround(this.#pinchStartZoom * factor, this.#pinchCenterX, this.#pinchCenterY);
			};
			const end = () => {
				this.#pinchStartDist = 0;
			};
			const opts = { passive: false } as const;
			el.addEventListener('touchstart', start, opts);
			el.addEventListener('touchmove', move, opts);
			el.addEventListener('touchend', end);
			el.addEventListener('touchcancel', end);
			return () => {
				el.removeEventListener('touchstart', start);
				el.removeEventListener('touchmove', move);
				el.removeEventListener('touchend', end);
				el.removeEventListener('touchcancel', end);
			};
		});
	}

	/** Re-arm the restore: on reopen (the canvas is recreated each open, so
	 *  its scroll would otherwise reset to 0) and on a map switch. */
	arm() {
		this.hydratedZoom = false;
		this.restoredPan = false;
	}

	/** The canvas scrolled: save the pan, once the saved one is restored
	 *  (not to stomp it with the pre-restore 0, 0). */
	onScroll() {
		if (!this.restoredPan) return;
		this.savePanSoon();
	}

	saveZoomSoon() {
		if (this.#zoomSaveTimer) clearTimeout(this.#zoomSaveTimer);
		this.#zoomSaveTimer = setTimeout(() => {
			mapState.settings.view = { ...(mapState.settings.view ?? {}), zoom: this.zoom };
			void persistSettings();
		}, 400);
	}

	savePanSoon() {
		if (this.#panSaveTimer) clearTimeout(this.#panSaveTimer);
		this.#panSaveTimer = setTimeout(() => {
			const el = this.#canvas();
			if (!el) return;
			const fx = scrollFraction(el.scrollLeft, el.scrollWidth - el.clientWidth);
			const fy = scrollFraction(el.scrollTop, el.scrollHeight - el.clientHeight);
			// Per-map, server-persisted (beside the zoom under settings.view),
			// so the scroll survives a reload and is restored per map.
			mapState.settings.view = { ...(mapState.settings.view ?? {}), pan: { fx, fy } };
			void persistSettings();
		}, 300);
	}

	/** Zoom so the world point under (anchorX, anchorY), in canvas viewport
	 *  coords, stays under it. */
	zoomAround(newZoom: number, anchorX: number, anchorY: number) {
		const nz = clampZoom(newZoom);
		const el = this.#canvas();
		if (nz === this.zoom || !el) return;
		const to = scrollAfterZoom(
			{ left: el.scrollLeft, top: el.scrollTop },
			{ x: anchorX, y: anchorY },
			this.zoom,
			nz,
		);
		this.zoom = nz;
		this.saveZoomSoon();
		requestAnimationFrame(() => {
			const c = this.#canvas();
			if (!c) return;
			c.scrollLeft = to.left;
			c.scrollTop = to.top;
			this.savePanSoon();
		});
	}

	zoomCentered(newZoom: number) {
		const el = this.#canvas();
		if (!el) {
			this.zoom = clampZoom(newZoom);
			this.saveZoomSoon();
			return;
		}
		this.zoomAround(newZoom, el.clientWidth / 2, el.clientHeight / 2);
	}

	zoomIn() {
		this.zoomCentered(this.zoom * 1.25);
	}

	zoomOut() {
		this.zoomCentered(this.zoom / 1.25);
	}

	/** Fit: zoom 1 (the canvas exactly holds the map), re-centred. */
	zoomFit() {
		this.zoomCentered(1);
		requestAnimationFrame(() => {
			const el = this.#canvas();
			if (!el) return;
			const maxX = el.scrollWidth - el.clientWidth;
			const maxY = el.scrollHeight - el.clientHeight;
			el.scrollLeft = Math.max(0, maxX) / 2;
			el.scrollTop = Math.max(0, maxY) / 2;
			this.savePanSoon();
		});
	}

	// Ctrl/Cmd + wheel zooms to the pointer. A trackpad pinch on macOS and
	// Windows synthesises the same event (ctrlKey + wheel), so this drives
	// it too. A bare wheel scrolls the canvas natively and is left alone.
	#onWheel(e: WheelEvent) {
		if (!e.ctrlKey && !e.metaKey) return;
		e.preventDefault();
		const el = this.#canvas();
		if (!el) return;
		const rect = el.getBoundingClientRect();
		const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
		this.zoomAround(this.zoom * factor, e.clientX - rect.left, e.clientY - rect.top);
	}
}
