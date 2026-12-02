/**
 * foe-gallery.spec.ts — a foe with several images (the Locus, five).
 *
 * The Foes card's portrait (Description tab) is a carousel with tracking
 * dots and no arrows; a left swipe steps to the next image without opening
 * anything, and a click opens the gallery Lightbox at the image shown. The
 * lightbox steps by its arrows, its dots, ← →, and a swipe, and shows the
 * caption under the image.
 */
import { test, expect, type Locator, type Page } from '@playwright/test';
import {
	resetAll,
	resetExpansions,
	resetFoes,
	getTestToken,
	seedCharacter,
	seedFoeEncounter,
	setExpansions,
} from './helpers/reset';
import { settleHome, waitForArea } from './helpers/home';

const FOE_AREA = '.home-area--foes';
const PORTRAIT = `${FOE_AREA} .fa-portrait`;

/** Drag across the middle of an element with the mouse: `dx` px sideways. */
async function drag(page: Page, el: Locator, dx: number) {
	const box = await el.boundingBox();
	if (!box) throw new Error('no box to drag on');
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + dx / 2, y, { steps: 4 });
	await page.mouse.move(x + dx, y, { steps: 4 });
	await page.mouse.up();
}

const activeDot = (scope: Locator, dot: string) => scope.locator(`${dot}.is-active`);

test.describe('Foe image gallery', () => {
	test.beforeEach(async ({ page }) => {
		const tok = await getTestToken();
		await resetAll(tok);
		await setExpansions({ yrt: true }, tok);
		await seedCharacter('Bjorn', tok);
		await seedFoeEncounter({ name: 'Locus', foeId: 'yrt/locus' }, tok);
		await page.goto('/home');
		await waitForArea(page, 'foes', { settle: true });
		await settleHome(page);
		await page.locator(`${FOE_AREA} [data-tour="foe-tab-description"]`).click();
		await expect(page.locator(PORTRAIT)).toBeVisible();
	});
	test.afterAll(async () => {
		await resetFoes();
		await resetExpansions();
	});

	test('the card shows a dot per image and no arrows', async ({ page }) => {
		const portrait = page.locator(PORTRAIT);
		await expect(portrait.locator('.foe-carousel-dot')).toHaveCount(5);
		await expect(portrait.locator('.foe-carousel-arrow')).toHaveCount(0);
		await expect(portrait.locator('.foe-carousel-dot').nth(0)).toHaveClass(/is-active/);
	});

	test('a swipe on the card steps to the next image and opens nothing', async ({ page }) => {
		const portrait = page.locator(PORTRAIT);
		await drag(page, portrait, -100);
		await expect(portrait.locator('.foe-carousel-dot').nth(1)).toHaveClass(/is-active/);
		await expect(page.locator('.lightbox')).toHaveCount(0);
	});

	test('a click opens the lightbox at the image shown, which steps every way', async ({ page }) => {
		const portrait = page.locator(PORTRAIT);
		await portrait.locator('.foe-carousel-dot').nth(2).click();
		await portrait.locator('img').click();

		const box = page.locator('.lightbox');
		const figure = box.locator('.lb-figure');
		await expect(box).toBeVisible();
		await expect(box.locator('.lb-dot')).toHaveCount(5);
		await expect(figure).toHaveAttribute('data-lb-index', '2');
		await expect(box.locator('.lb-caption')).toContainText(/locus/i);

		await page.keyboard.press('ArrowRight');
		await expect(figure).toHaveAttribute('data-lb-index', '3');
		await box.locator('.lb-arrow--prev').click();
		await expect(figure).toHaveAttribute('data-lb-index', '2');
		await box.locator('.lb-dot').nth(4).click();
		await expect(figure).toHaveAttribute('data-lb-index', '4');
		await expect(activeDot(box, '.lb-dot')).toHaveCount(1);

		// Past the last image, back to the first.
		await drag(page, figure, -120);
		await expect(figure).toHaveAttribute('data-lb-index', '0');
		await drag(page, figure, 120);
		await expect(figure).toHaveAttribute('data-lb-index', '4');

		await page.keyboard.press('Escape');
		await expect(box).toHaveCount(0);
		await expect(page.locator(PORTRAIT)).toBeVisible();
	});
});
