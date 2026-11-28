/**
 * The map dialog's view arithmetic (src/lib/mapView.ts):
 * the zoom range, zoom-to-cursor scrolling, the pan fraction, the map SVG's
 * size (fitted inside the canvas in fullscreen), and the dialog's size.
 */
import { describe, it, expect } from 'vitest';
import {
	MAX_ZOOM,
	MIN_ZOOM,
	clampZoom,
	dialogSize,
	scrollAfterZoom,
	scrollFraction,
	svgSize,
} from '../../src/lib/mapView.js';

describe('clampZoom', () => {
	it('keeps the zoom between fit (1×) and 4×', () => {
		expect(MIN_ZOOM).toBe(1);
		expect(MAX_ZOOM).toBe(4);
		expect(clampZoom(0.5)).toBe(1);
		expect(clampZoom(2.5)).toBe(2.5);
		expect(clampZoom(9)).toBe(4);
	});
});

describe('scrollAfterZoom', () => {
	it('keeps the point under the cursor under it', () => {
		// Scrolled 100 across, cursor 50 in: world x 150 at 1×, 300 at 2×.
		const to = scrollAfterZoom({ left: 100, top: 40 }, { x: 50, y: 20 }, 1, 2);
		expect(to).toEqual({ left: 250, top: 100 });
		// The world point under the cursor is the same fraction of the map.
		expect((to.left + 50) / 2).toBe(100 + 50);
	});

	it('zooming out scrolls back by the same rule', () => {
		expect(scrollAfterZoom({ left: 250, top: 100 }, { x: 50, y: 20 }, 2, 1)).toEqual({
			left: 100,
			top: 40,
		});
	});
});

describe('scrollFraction', () => {
	it('is the offset over the scrollable range, or the middle with none', () => {
		expect(scrollFraction(0, 400)).toBe(0);
		expect(scrollFraction(100, 400)).toBe(0.25);
		expect(scrollFraction(400, 400)).toBe(1);
		expect(scrollFraction(0, 0)).toBe(0.5);
		expect(scrollFraction(0, -5)).toBe(0.5);
	});
});

describe('svgSize', () => {
	const base = { canvasW: 800, canvasH: 400, cols: 20, rows: 10 };

	it('fills the canvas × zoom out of fullscreen', () => {
		expect(svgSize({ ...base, zoom: 1, fullscreen: false })).toEqual({ width: 800, height: 400 });
		expect(svgSize({ ...base, zoom: 2, fullscreen: false })).toEqual({ width: 1600, height: 800 });
	});

	it('in fullscreen, fits a wide map in a taller canvas: full width, letterboxed', () => {
		// Map 2:1; canvas 1:1 (more portrait): width fills, height is half.
		expect(
			svgSize({ canvasW: 600, canvasH: 600, cols: 20, rows: 10, zoom: 1, fullscreen: true }),
		).toEqual({ width: 600, height: 300 });
	});

	it('in fullscreen, fits a map in a wider canvas: full height, letterboxed sides', () => {
		// Map 2:1; canvas 4:1 (wider): height fills, width is twice it.
		expect(
			svgSize({ canvasW: 1600, canvasH: 400, cols: 20, rows: 10, zoom: 2, fullscreen: true }),
		).toEqual({ width: 1600, height: 800 });
	});

	it('in fullscreen, a canvas of no height falls back to canvas × zoom', () => {
		expect(
			svgSize({ canvasW: 800, canvasH: 0, cols: 20, rows: 10, zoom: 1, fullscreen: true }),
		).toEqual({ width: 800, height: 0 });
	});
});

describe('dialogSize', () => {
	it('fits the map inside 80% of a desktop window, under its chrome', () => {
		// 1000×800 window, 100px of chrome: room 800 × 540; a 2:1 map is
		// limited by width: 800 × 400, plus the chrome.
		expect(dialogSize({ cols: 20, rows: 10, chrome: 100, windowW: 1000, windowH: 800 })).toEqual({
			width: 800,
			height: 500,
		});
	});

	it('uses 90% of a phone-width window', () => {
		// 400×800: room 360 × (720 − 60); a 1:1 map is limited by width.
		expect(dialogSize({ cols: 10, rows: 10, chrome: 60, windowW: 400, windowH: 800 })).toEqual({
			width: 360,
			height: 420,
		});
	});

	it('is limited by height when the window is short', () => {
		// 1000×300: room 800 × (240 − 40) = 200; a 1:1 map is 200 × 200.
		expect(dialogSize({ cols: 10, rows: 10, chrome: 40, windowW: 1000, windowH: 300 })).toEqual({
			width: 200,
			height: 240,
		});
	});

	it('is null with no room under the chrome', () => {
		expect(dialogSize({ cols: 10, rows: 10, chrome: 500, windowW: 1000, windowH: 600 })).toBeNull();
	});
});
