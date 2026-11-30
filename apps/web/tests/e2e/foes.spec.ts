/**
 * foes.spec.ts — Foes area (v2): add and delete a foe.
 *
 * v2 header: a combobox switcher (`.fa-hdr-combobox`) with "+ New foe…" opens
 * the FoePickerDialog (`.foe-dialog`); the picked foe becomes the active
 * encounter. Live count is on `.fa-area` (`data-foe-count`); deleting the
 * active foe is the trash button (`.fa-hdr-settings-btn`) → confirm.
 *
 * Also: End the Fight's Vanquish Foe link, in the log entry a hit writes,
 * vanquishes the foe it was rolled against (Lodestar's version and the base
 * move's).
 */
import { test, expect, type Page } from '@playwright/test';
import {
	resetAll,
	resetExpansions,
	resetFoes,
	getTestToken,
	seedCharacter,
	seedFoeEncounter,
	setExpansions,
} from './helpers/reset';
import { expectSwitcherShowsActiveIcon, settleHome, waitForArea } from './helpers/home';
import { loadDice, queueDice } from './helpers/dice';

const FOE_AREA = '.home-area--foes';
const FOE_HEADER = `${FOE_AREA} .fa-header`;
const FOE_COMBOBOX = `${FOE_HEADER} .fa-hdr-combobox`;

async function foeCount(page: Page): Promise<number> {
	// data-foe-count lives on the inner .fa-area root, not the .home-area--foes wrapper.
	return Number((await page.locator(`${FOE_AREA} .fa-area`).getAttribute('data-foe-count')) ?? '0');
}

/** Open the foe picker via the combobox "+ New foe…" action. */
async function openFoePicker(page: Page) {
	await page.locator(FOE_COMBOBOX).click();
	await page.locator('.cb-item--action', { hasText: /New foe/i }).click();
	await expect(page.locator('.foe-dialog')).toBeVisible({ timeout: 5_000 });
}

/** Add a foe: open picker, pick the first tile, confirm "Add to Foes". */
async function addFoe(page: Page) {
	await openFoePicker(page);
	const foeTile = page.locator('.foe-dialog .fd-tile').first();
	await expect(foeTile).toBeVisible({ timeout: 8_000 });
	await foeTile.click();
	const addBtn = page.locator('.foe-dialog button:has-text("Add to Foes")');
	await expect(addBtn).toBeVisible({ timeout: 3_000 });
	await addBtn.click();
	await expect(page.locator('.foe-dialog')).not.toBeVisible({ timeout: 5_000 });
}

async function deleteActiveFoe(page: Page) {
	// Delete lives behind the header gear → FoeOptionsDialog → confirm.
	await page.locator(`${FOE_HEADER} .fa-hdr-settings-btn`).click();
	await page.locator('.co-dialog button.btn-danger').click();
	const confirmBtn = page.locator('.confirm-modal button.btn-danger');
	await expect(confirmBtn).toBeVisible({ timeout: 3_000 });
	await confirmBtn.click();
	await expect(page.locator('.confirm-modal')).not.toBeVisible({ timeout: 5_000 });
}

test.describe('Foes area (v2)', () => {
	test.beforeAll(async () => {
		await resetFoes();
	});

	test.beforeEach(async ({ page }) => {
		await page.goto('/home');
		await waitForArea(page, 'foes', { settle: true });
	});

	test('shows header with the foe switcher combobox', async ({ page }) => {
		await expect(page.locator(FOE_COMBOBOX)).toBeVisible();
	});

	test('the switcher opens the foe picker dialog', async ({ page }) => {
		await openFoePicker(page);
		await page.keyboard.press('Escape');
	});

	test('can add a foe from the picker', async ({ page }) => {
		const before = await foeCount(page);
		await addFoe(page);
		expect(await foeCount(page)).toBe(before + 1);
	});

	test('the Simulacrum (Awakening’s, turned on its maker) is a Formidable horror', async ({
		page,
	}) => {
		await openFoePicker(page);
		await page.locator('.foe-dialog .fd-search-field input').fill('Simulacrum');
		const tile = page.locator('.foe-dialog .fd-tile', { hasText: 'Simulacrum' });
		await expect(tile).toHaveCount(1, { timeout: 8_000 });
		await tile.click();
		const pills = page.locator('.foe-dialog .fd-confirm-pills');
		await expect(pills).toContainText('Horror');
		await expect(pills).toContainText('Formidable');
		await expect(pills).toContainText('Harm: 3');
		await page.locator('.foe-dialog button:has-text("Add to Foes")').click();
		await expect(page.locator('.foe-dialog')).not.toBeVisible({ timeout: 5_000 });
		await expect(page.locator(`${FOE_AREA} .fa-pills-row`)).toContainText('Formidable');
	});

	test('a newly-added foe becomes active and shows its stage', async ({ page }) => {
		if ((await foeCount(page)) === 0) await addFoe(page);
		// Active foe → its stage tabs and the delete control render.
		await expect(page.locator(`${FOE_AREA} .fa-tab`).first()).toBeVisible({ timeout: 3_000 });
		await expect(page.locator(`${FOE_HEADER} .fa-hdr-settings-btn`)).toBeVisible({
			timeout: 3_000,
		});
	});

	test('can delete a foe', async ({ page }) => {
		if ((await foeCount(page)) === 0) await addFoe(page);
		const before = await foeCount(page);
		await deleteActiveFoe(page);
		expect(await foeCount(page)).toBe(before - 1);
	});

	// ── Cleanup ───────────────────────────────────────────────────────────────

	test('cleanup: delete all foes', async ({ page }) => {
		for (let guard = 0; guard < 30; guard++) {
			if ((await foeCount(page)) === 0) break;
			await deleteActiveFoe(page);
		}
		expect(await foeCount(page)).toBe(0);
		await expect(page.locator(`${FOE_AREA} .fa-empty`)).toBeVisible({ timeout: 5_000 });
	});
});

// ── The switcher's icon ─────────────────────────────────────────────────────

test.describe('Foes switcher icon', () => {
	const API = 'http://127.0.0.1:3000/api/v1';
	const foe = (customName: string, foeId: string) => ({
		id: crypto.randomUUID(),
		foeId,
		quantity: 'solo',
		effectiveRank: 2,
		ticks: 0,
		notes: '',
		customName,
		vanquished: false,
	});

	test.beforeAll(async () => {
		// An animal and a person: two natures, two icons, two colours.
		const res = await fetch(`${API}/session/encounters`, {
			method: 'PATCH',
			headers: {
				Authorization: `Bearer ${await getTestToken()}`,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({
				encounters: [foe('Icon Bear', 'ironsworn/bear'), foe('Icon Broken', 'ironsworn/broken')],
			}),
		});
		expect(res.ok, 'seed foes').toBeTruthy();
	});
	test.afterAll(async () => {
		await resetFoes();
	});

	test('the switcher shows the selected foe’s icon, an animal’s or a person’s', async ({
		page,
	}) => {
		await page.goto('/home');
		await waitForArea(page, 'foes', { settle: true });
		const pick = async (name: string) => {
			await page.locator(FOE_COMBOBOX).click();
			await page.locator('.cb-popover .cb-item', { hasText: name }).click();
			await expect(page.locator('.cb-popover')).toBeHidden({ timeout: 3_000 });
		};

		await pick('Icon Bear');
		await expectSwitcherShowsActiveIcon(page, FOE_COMBOBOX);
		const bearIcon = await page.locator(`${FOE_COMBOBOX} .cb-item-icon`).innerHTML();

		await pick('Icon Broken');
		await expectSwitcherShowsActiveIcon(page, FOE_COMBOBOX);
		expect(await page.locator(`${FOE_COMBOBOX} .cb-item-icon`).innerHTML()).not.toBe(bearIcon);
	});
});

// ── Vanquished by End the Fight ─────────────────────────────────────────────

test.describe('End the Fight', () => {
	let foeId = '';
	test.beforeEach(async () => {
		const tok = await getTestToken();
		await resetAll(tok);
		// With initiative, so Lodestar's End the Fight keeps a strong hit strong.
		await seedCharacter('Bjorn', tok, { initiative: 1 });
		// 32 ticks: 8 boxes of progress.
		foeId = await seedFoeEncounter({ name: 'Raider', foeId: 'ironsworn/raider', ticks: 32 }, tok);
	});
	test.afterAll(async () => {
		await resetFoes();
		await resetExpansions();
	});

	// Lodestar's End the Fight stands in for the base move while Lodestar is on
	// (the default).
	for (const { name, move, lodestar } of [
		{ name: 'Lodestar’s', move: 'end-the-fight-lodestar', lodestar: true },
		{ name: 'the base move’s', move: 'end-the-fight', lodestar: false },
	])
		test(`${name} Vanquish Foe link, in the log, vanquishes the foe`, async ({ page }) => {
			await setExpansions({ lodestar });
			await loadDice(page);
			await page.goto('/home');
			await waitForArea(page, 'foes', { settle: true });
			await settleHome(page);
			const bar = page.locator('.cb-input');
			await bar.fill(`/move ${move}`);
			await bar.press('Enter');
			const dialog = page.locator('.moves-dialog');
			await expect(dialog).toBeVisible({ timeout: 5_000 });
			// A strong hit: progress 8 beats challenge dice 1 and 1.
			await queueDice(page, [1, 1]);
			await dialog.locator('.md-roll-btn').click();
			const top = page.locator('.log-entry').first();
			await expect(top).toContainText('Strong Hit', { timeout: 8_000 });
			// By its id: vanquishing the foe logs an entry above it.
			const entry = page.locator(
				`.log-entry[data-entry-id="${await top.getAttribute('data-entry-id')}"]`,
			);
			const link = entry.locator('a.cmd-link[data-cmd="/foe.vanquished++"]');
			await expect(link).toHaveText('Vanquish Foe');
			await link.click();
			await expect(page.locator('.cb-status')).toHaveText('Raider: Vanquished: No → Yes');
			await expect(entry.locator('s.resource-spent')).toHaveText('Vanquish Foe');
			await expect
				.poll(async () => {
					const res = await page.evaluate(async () =>
						(await fetch('/api/session', { credentials: 'include' })).json(),
					);
					const encs = (res.encounters ?? []) as Array<{ id: string; vanquished: boolean }>;
					return encs.find((e) => e.id === foeId)?.vanquished;
				})
				.toBe(true);
			// The only foe vanquished: the fight is over, and Bjorn's initiative with it.
			await expect(page.locator('.log-entry', { hasText: 'Bjorn — Initiative' })).toContainText(
				'Initiative: Me → None (the fight is over)',
			);
			await expect.poll(() => storedInitiative(page)).toEqual({ Bjorn: 0 });
		});
});

// ── The fight is over: initiative ends ──────────────────────────────────────

/** Each character's stored initiative, by name. */
async function storedInitiative(page: Page): Promise<Record<string, number>> {
	const list = (await page.evaluate(async () =>
		(await fetch('/api/characters', { credentials: 'include' })).json(),
	)) as Array<{ name: string; data: { initiative?: number } }>;
	return Object.fromEntries(list.map((c) => [c.name, c.data.initiative ?? 0]));
}

test.describe('The end of a fight', () => {
	const API = 'http://127.0.0.1:3000/api/v1';
	const foe = (customName: string) => ({
		id: crypto.randomUUID(),
		foeId: 'ironsworn/raider',
		quantity: 'solo',
		effectiveRank: 2,
		ticks: 0,
		notes: '',
		customName,
		vanquished: false,
	});

	test.beforeEach(async () => {
		const tok = await getTestToken();
		await resetAll(tok);
		await seedCharacter('Astrid', tok, { initiative: 1 });
		await seedCharacter('Bjorn', tok, { initiative: 2 });
		const res = await fetch(`${API}/session/encounters`, {
			method: 'PATCH',
			headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
			body: JSON.stringify({ encounters: [foe('Raider One'), foe('Raider Two')] }),
		});
		expect(res.ok, 'seed foes').toBeTruthy();
	});
	test.afterAll(async () => {
		await resetAll(await getTestToken());
	});

	async function open(page: Page) {
		await page.goto('/home');
		await waitForArea(page, 'foes', { settle: true });
		await settleHome(page);
	}
	async function pick(page: Page, name: string) {
		await page.locator(FOE_COMBOBOX).click();
		await page.locator('.cb-popover .cb-item', { hasText: name }).click();
		await expect(page.locator('.cb-popover')).toBeHidden({ timeout: 3_000 });
	}
	const vanquishButton = (page: Page) =>
		page.locator(`${FOE_AREA} [role="radio"][aria-label="Mark vanquished"]`);
	async function vanquish(page: Page) {
		await vanquishButton(page).click();
		await expect(vanquishButton(page)).toHaveAttribute('aria-checked', 'true');
	}
	const initiativeEntries = (page: Page) =>
		page.locator('.log-entry', { hasText: '(the fight is over)' });

	test('initiative ends when the last foe in the fight is vanquished, not before', async ({
		page,
	}) => {
		await open(page);
		await pick(page, 'Raider One');
		await vanquish(page);
		// Raider Two is still in the fight: no one's initiative changes.
		await expect(initiativeEntries(page)).toHaveCount(0);
		expect(await storedInitiative(page)).toEqual({ Astrid: 1, Bjorn: 2 });

		await pick(page, 'Raider Two');
		await vanquish(page);
		// Every foe vanquished: the fight is over, for every character.
		await expect(page.locator('.log-entry', { hasText: 'Astrid — Initiative' })).toContainText(
			'Initiative: Me → None (the fight is over)',
		);
		await expect(page.locator('.log-entry', { hasText: 'Bjorn — Initiative' })).toContainText(
			'Initiative: Foe → None (the fight is over)',
		);
		await expect.poll(() => storedInitiative(page)).toEqual({ Astrid: 0, Bjorn: 0 });
		// The sheet shows it.
		await expect(
			page.locator('[data-tour="char-initiative"] [role="radio"][aria-label="No initiative"]'),
		).toHaveAttribute('aria-checked', 'true');
	});

	test('deleting a foe while another is still in the fight leaves initiative alone', async ({
		page,
	}) => {
		await open(page);
		await pick(page, 'Raider Two');
		await deleteActiveFoe(page);
		await expect(page.locator(`${FOE_AREA} .fa-area`)).toHaveAttribute('data-foe-count', '1');
		await expect(initiativeEntries(page)).toHaveCount(0);
		expect(await storedInitiative(page)).toEqual({ Astrid: 1, Bjorn: 2 });
	});

	test('deleting the last foe in the fight ends it, as vanquishing it would', async ({ page }) => {
		await open(page);
		await pick(page, 'Raider One');
		await vanquish(page);
		await expect(initiativeEntries(page)).toHaveCount(0);
		await pick(page, 'Raider Two');
		await deleteActiveFoe(page);
		await expect(page.locator('.log-entry', { hasText: 'Astrid — Initiative' })).toContainText(
			'Initiative: Me → None (the fight is over)',
		);
		await expect(page.locator('.log-entry', { hasText: 'Bjorn — Initiative' })).toContainText(
			'Initiative: Foe → None (the fight is over)',
		);
		await expect.poll(() => storedInitiative(page)).toEqual({ Astrid: 0, Bjorn: 0 });
	});

	test('deleting a foe already vanquished: the fight it left changes nothing', async ({ page }) => {
		await open(page);
		await pick(page, 'Raider One');
		await vanquish(page);
		await deleteActiveFoe(page);
		await expect(page.locator(`${FOE_AREA} .fa-area`)).toHaveAttribute('data-foe-count', '1');
		await expect(initiativeEntries(page)).toHaveCount(0);
		expect(await storedInitiative(page)).toEqual({ Astrid: 1, Bjorn: 2 });
	});

	test('/foe.vanquished++ on the last foe ends the fight too', async ({ page }) => {
		await open(page);
		await pick(page, 'Raider One');
		const bar = page.locator('.cb-input');
		await bar.fill('/foe.vanquished++');
		await bar.press('Enter');
		await expect(page.locator('.cb-status')).toHaveText('Raider One: Vanquished: No → Yes');
		await expect(initiativeEntries(page)).toHaveCount(0);

		await pick(page, 'Raider Two');
		await bar.fill('/foe.vanquished++');
		await bar.press('Enter');
		await expect(page.locator('.cb-status')).toHaveText('Raider Two: Vanquished: No → Yes');
		await expect(initiativeEntries(page)).toHaveCount(2);
		await expect.poll(() => storedInitiative(page)).toEqual({ Astrid: 0, Bjorn: 0 });
	});
});

// ── A ± on a foe is logged ──────────────────────────────────────────────────

test.describe('A foe’s ±', () => {
	test.beforeEach(async () => {
		const tok = await getTestToken();
		await resetAll(tok);
		await setExpansions({ yrt: true });
		await seedCharacter('Bjorn', tok);
		await seedFoeEncounter({ name: 'Raider', foeId: 'ironsworn/raider' }, tok);
	});
	test.afterAll(async () => {
		await resetFoes();
		await resetExpansions();
	});

	async function open(page: Page) {
		await page.goto('/home');
		await waitForArea(page, 'foes', { settle: true });
		await settleHome(page);
	}
	const entry = (page: Page, title: string) =>
		page.locator('.log-entry', { hasText: title }).first();

	test('marking progress is logged as /foe.progress++ would be', async ({ page }) => {
		await open(page);
		await page.locator(`${FOE_AREA} button[aria-label="Mark progress (+8 ticks)"]`).click();
		await expect(entry(page, 'Raider — Progress')).toContainText(
			'Progress: 0 boxes → 2 boxes (+1 mark)',
		);
		await page.locator(`${FOE_AREA} button[aria-label="Unmark progress (−8 ticks)"]`).click();
		await expect(entry(page, 'Raider — Progress')).toContainText(
			'Progress: 2 boxes → 0 boxes (−1 mark)',
		);
	});

	test('the Status is logged as /foe.vanquished++ would be', async ({ page }) => {
		await open(page);
		await page.locator(`${FOE_AREA} [role="radio"][aria-label="Mark vanquished"]`).click();
		await expect(entry(page, 'Raider — Vanquished')).toContainText('Vanquished: Yes');
	});

	test('a YRT foe’s escalating harm is logged', async ({ page }) => {
		const tok = await getTestToken();
		await resetFoes();
		await seedFoeEncounter({ name: 'Sea Hare', foeId: 'yrt/necrotic-sea-hare' }, tok);
		await open(page);
		await page.locator(`${FOE_AREA} button[aria-label="Increase harm"]`).click();
		await expect(entry(page, 'Sea Hare — Harm')).toContainText('Harm: 1 → 2 (+1)');
		await expect(page.locator(`${FOE_AREA} .fa-harm-val`)).toHaveText('2');
	});
});
