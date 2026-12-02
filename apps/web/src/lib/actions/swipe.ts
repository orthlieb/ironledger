/**
 * swipe — a horizontal swipe on an element, by finger, pen or mouse drag:
 * `use:swipe={{ onswipe: (dir) => … }}`, dir −1 for a swipe to the left
 * (show the next image) and +1 for a swipe to the right (the previous).
 *
 * A drag counts when it travels at least `threshold` px sideways and more
 * sideways than up or down, so a vertical drag still scrolls the page
 * (the element sets `touch-action: pan-y`). A drag that counted swallows
 * the click that follows it, so swiping a portrait doesn't also open it.
 * Once a drag moves, the element captures the pointer, so a drag that ends
 * past its edge (a small portrait, a finger sliding off) still counts; a
 * click that doesn't move is left alone, and lands where it would.
 */

/** −1 (swiped left), +1 (swiped right), or 0 (not a swipe). */
export function swipeDirection(dx: number, dy: number, threshold = 40): -1 | 0 | 1 {
	if (Math.abs(dx) < threshold || Math.abs(dx) <= Math.abs(dy)) return 0;
	return dx < 0 ? -1 : 1;
}

export interface SwipeOptions {
	onswipe: (dir: -1 | 1) => void;
	threshold?: number;
	/** Off when false (a single image has nothing to swipe to). */
	enabled?: boolean;
}

export function swipe(node: HTMLElement, options: SwipeOptions) {
	let opts = options;
	let start: { x: number; y: number; id: number } | null = null;
	let swallowClick = false;
	node.style.touchAction = 'pan-y';

	function down(e: PointerEvent) {
		if (opts.enabled === false || (e.pointerType === 'mouse' && e.button !== 0)) return;
		start = { x: e.clientX, y: e.clientY, id: e.pointerId };
	}
	function move(e: PointerEvent) {
		if (!start || e.pointerId !== start.id || node.hasPointerCapture?.(e.pointerId)) return;
		if (Math.abs(e.clientX - start.x) < 10) return;
		try {
			node.setPointerCapture(e.pointerId);
		} catch {
			// Not capturable (a synthetic event): the release must land on the node.
		}
	}
	function up(e: PointerEvent) {
		if (!start || e.pointerId !== start.id) return;
		const dir = swipeDirection(e.clientX - start.x, e.clientY - start.y, opts.threshold);
		start = null;
		if (node.hasPointerCapture?.(e.pointerId)) node.releasePointerCapture(e.pointerId);
		if (dir === 0) return;
		swallowClick = true;
		setTimeout(() => (swallowClick = false), 0);
		opts.onswipe(dir);
	}
	function cancel() {
		start = null;
	}
	function click(e: MouseEvent) {
		if (!swallowClick) return;
		swallowClick = false;
		e.stopPropagation();
		e.preventDefault();
	}

	node.addEventListener('pointerdown', down);
	node.addEventListener('pointermove', move);
	node.addEventListener('pointerup', up);
	node.addEventListener('pointercancel', cancel);
	node.addEventListener('click', click, true);
	return {
		update(next: SwipeOptions) {
			opts = next;
		},
		destroy() {
			node.removeEventListener('pointerdown', down);
			node.removeEventListener('pointermove', move);
			node.removeEventListener('pointerup', up);
			node.removeEventListener('pointercancel', cancel);
			node.removeEventListener('click', click, true);
		},
	};
}
