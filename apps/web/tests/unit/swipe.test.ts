/**
 * swipe.test.ts — which drags count as a swipe (#lib/actions/swipe.ts).
 */
import { describe, expect, it } from 'vitest';
import { swipeDirection } from '../../src/lib/actions/swipe.js';

describe('swipeDirection', () => {
	it('reads a sideways drag past the threshold as a swipe', () => {
		expect(swipeDirection(-60, 5)).toBe(-1);
		expect(swipeDirection(60, -5)).toBe(1);
		expect(swipeDirection(-40, 0)).toBe(-1);
	});

	it('ignores a short drag', () => {
		expect(swipeDirection(-39, 0)).toBe(0);
		expect(swipeDirection(10, 2)).toBe(0);
		expect(swipeDirection(-25, 0, 20)).toBe(-1);
	});

	it('ignores a drag that goes more up or down than sideways, so the page scrolls', () => {
		expect(swipeDirection(-60, 80)).toBe(0);
		expect(swipeDirection(60, -60)).toBe(0);
	});
});
