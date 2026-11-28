/**
 * The map dialog's view arithmetic (MapDialog, via
 * components/map/mapViewport.svelte.ts): the zoom range, zoom-to-cursor
 * scrolling, the pan as a fraction of the scroll range, the map SVG's size,
 * and the dialog's. Plain functions, unit-tested (tests/unit/mapView.test.ts).
 */

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

export function clampZoom(z: number): number {
	return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
}

/** Where to scroll so the world point under `anchor` (canvas viewport
 *  coords) stays under it after zooming from `from` to `to`: the standard
 *  "zoom to cursor". */
export function scrollAfterZoom(
	scroll: { left: number; top: number },
	anchor: { x: number; y: number },
	from: number,
	to: number,
): { left: number; top: number } {
	const scale = to / from;
	return {
		left: (scroll.left + anchor.x) * scale - anchor.x,
		top: (scroll.top + anchor.y) * scale - anchor.y,
	};
}

/** How far along its scrollable range a scroll offset is, 0 to 1; the
 *  middle (0.5) when there's nothing to scroll. */
export function scrollFraction(offset: number, max: number): number {
	return max > 0 ? offset / max : 0.5;
}

/**
 * The map SVG's pixel size. Normally the canvas body has already been sized
 * to the map's aspect, so the SVG simply fills it: canvas × zoom.
 *
 * In fullscreen the body grows to fill the dialog, so its shape no longer
 * matches the map's, and sizing the SVG to it would stretch the map
 * (`preserveAspectRatio="none"`). Instead it's fitted inside ("contain"):
 * the map fills the body's tighter axis and is letterboxed on the other,
 * so cells, labels and icons keep the size they'd have out of fullscreen.
 */
export function svgSize(o: {
	canvasW: number;
	canvasH: number;
	cols: number;
	rows: number;
	zoom: number;
	fullscreen: boolean;
}): { width: number; height: number } {
	const plain = { width: o.canvasW * o.zoom, height: o.canvasH * o.zoom };
	if (!o.fullscreen) return plain;
	const mapAspect = o.cols / o.rows;
	const bodyAspect = o.canvasW / o.canvasH;
	if (!Number.isFinite(mapAspect) || !Number.isFinite(bodyAspect) || bodyAspect <= 0) return plain;
	// Body more portrait than the map: fill its width, letterbox top and
	// bottom. Otherwise fill its height, letterbox the sides.
	return bodyAspect < mapAspect
		? { width: o.canvasW * o.zoom, height: (o.canvasW / mapAspect) * o.zoom }
		: { width: o.canvasH * mapAspect * o.zoom, height: o.canvasH * o.zoom };
}

/**
 * The dialog's size out of fullscreen: the map (cols × rows) fitted inside
 * 80% of the window (90% on a phone-width one, so a small screen isn't
 * mostly bezel), under `chrome` pixels of title and toolbars:
 *
 *     maxW = f × windowW;  maxH = f × windowH − chrome
 *     scale = min(maxW / cols, maxH / rows)
 *     dialog = (cols × scale) × (rows × scale + chrome)
 *
 * Null when there's no room to fit it.
 */
export function dialogSize(o: {
	cols: number;
	rows: number;
	chrome: number;
	windowW: number;
	windowH: number;
}): { width: number; height: number } | null {
	const fraction = o.windowW <= 640 ? 0.9 : 0.8;
	const maxW = fraction * o.windowW;
	const maxH = Math.max(0, fraction * o.windowH - o.chrome);
	if (maxW <= 0 || maxH <= 0) return null;
	const scale = Math.min(maxW / o.cols, maxH / o.rows);
	return {
		width: Math.round(Math.max(1, o.cols * scale)),
		height: Math.round(Math.max(1, o.rows * scale) + o.chrome),
	};
}
