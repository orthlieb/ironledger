/**
 * foePortrait.test.ts — a foe's image URLs and captions (#lib/foePortrait.ts).
 */
import { describe, expect, it } from 'vitest';
import { foeGallery, foeImageCaption, foePortraitUrl } from '../../src/lib/foePortrait.js';

describe('foeImageCaption', () => {
	it('gives each image its own caption', () => {
		expect(foeImageCaption(['A', 'B', 'C'], 1)).toBe('B');
	});

	it('gives every image the one caption a foe has', () => {
		expect(foeImageCaption(['Only'], 0)).toBe('Only');
		expect(foeImageCaption(['Only'], 3)).toBe('Only');
	});

	it('leaves an image with no caption, or a blank one, uncaptioned', () => {
		expect(foeImageCaption(undefined, 0)).toBe('');
		expect(foeImageCaption([], 0)).toBe('');
		expect(foeImageCaption(['A', 'B'], 2)).toBe('');
		expect(foeImageCaption(['A', '  '], 1)).toBe('');
	});
});

describe('foeGallery', () => {
	it('lists every image with its URL and caption', () => {
		expect(foeGallery('Locus', ['a.webp', 'b.webp'], ['A', 'B'])).toEqual([
			{ src: '/foes/a.webp', caption: 'A' },
			{ src: '/foes/b.webp', caption: 'B' },
		]);
	});

	it('falls back to the portrait by name when a foe lists none', () => {
		expect(foeGallery('Cave Bear')).toEqual([{ src: '/foes/cave-bear.webp', caption: '' }]);
		expect(foePortraitUrl('Cave Bear')).toBe('/foes/cave-bear.webp');
	});
});
