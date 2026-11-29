/**
 * character-fields.spec.ts — fields an extension adds to a character
 * (docs/character-fields.md), with YRT on: Region of origin, Religion,
 * Touched and Animal.
 *
 * New Character shows each with a d6 and rolls the empty ones on Create,
 * keeping them out of the background. On the sheet (Details tab) Animal hides
 * for a Pure character and is cleared (clearWhenHidden: on the sheet, in New
 * Character and by a command), a change is logged, lowering Touched unmarks a
 * Touched asset's extra abilities, and the Touched assets need Prime or
 * higher. Older characters get their values from the Touched asset and the
 * background New Character wrote. Import tidies the values and moves an older
 * export's into them, on Replace too, and the Markdown export lists them.
 * Switching YRT off hides its fields and clears none of them: Region of
 * origin still reads its YRT region, and they come back as they were.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import {
	resetCharacters,
	resetExpansions,
	resetLog,
	seedCharacter,
	setExpansions,
} from './helpers/reset';
import { settleHome, selectCharacterByName, createCharacter } from './helpers/home';
import { openSettings } from './helpers/settings';

const CHAR_AREA = '.home-area--characters';
const field = (page: Page, id: string) => page.locator(`[data-tour="char-field-${id}"]`);

/** Pick `label` in the field's dropdown on the sheet. */
async function pick(page: Page, id: string, label: string) {
	await field(page, id).locator('.bui-select-trigger').click();
	await page.getByRole('option', { name: label, exact: true }).click();
}

async function openSheet(page: Page, name: string) {
	await page.goto('/home');
	await settleHome(page);
	await selectCharacterByName(page, name);
	await page.locator(`${CHAR_AREA} [data-tour="char-tab-details"]`).click();
	await expect(page.locator('[data-tour="char-fields"]')).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
	await setExpansions({ yrt: true });
	await resetCharacters();
	await resetLog();
});

test.afterAll(async () => {
	await resetExpansions();
});

test('The asset field types: a dropdown, a radio, a counter, a switch, text and notes (the sample extension)', async ({
	page,
}) => {
	await setExpansions({ yrt: true, sample: true });
	await seedCharacter('Sampla', undefined, { fields: { touched: 'prime' } });
	await openSheet(page, 'Sampla');
	await expect(page.locator('.cf-side', { hasText: 'Sample' })).toBeVisible();
	// A dropdown whose options are an oracle's rows.
	await pick(page, 'sampleTrinket', 'A glowing sprocket');
	await expect(page.locator('.log-entry').first()).toContainText('Trinket: — → A glowing sprocket');

	await expect(field(page, 'sampleRank').getByRole('radio', { name: 'Novice' })).toHaveAttribute(
		'aria-checked',
		'true',
	);
	await field(page, 'sampleRank').getByRole('radio', { name: 'Master' }).click();
	await expect(page.locator('.log-entry').first()).toContainText('Rank: Novice → Master');

	await expect(field(page, 'sampleResolve').locator('.cf-count')).toHaveText('2/5');
	await field(page, 'sampleResolve').getByRole('button', { name: 'Resolve 4' }).click();
	await expect(field(page, 'sampleResolve').locator('.cf-count')).toHaveText('4/5');
	await expect(page.locator('.log-entry').first()).toContainText('Resolve: 2 → 4');

	// Notes waits for Sworn.
	await expect(field(page, 'sampleNotes')).toHaveCount(0);
	await field(page, 'sampleSworn').getByRole('checkbox').click();
	// As `/sampleSworn++` logs it (a switch, like a debility: its new state),
	// then the sample pack's `sworn-offer` rule logs its offer after it.
	await expect(page.locator('.log-entry').first()).toContainText('Sampla is sworn');
	await expect(page.locator('.log-entry').nth(1)).toContainText('Sworn: On');
	await expect(field(page, 'sampleNotes')).toBeVisible();

	await field(page, 'sampleEpithet').locator('input').fill('Iron');
	await field(page, 'sampleEpithet').locator('input').blur();
	await expect(page.locator('.log-entry').first()).toContainText('Epithet: — → Iron');

	// Notes: typed in place, and not logged.
	await field(page, 'sampleNotes').locator('.md-notes-display').click();
	await field(page, 'sampleNotes').locator('textarea').fill('Owes the ferryman.');
	await field(page, 'sampleNotes').locator('textarea').blur();
	await expect(field(page, 'sampleNotes')).toContainText('Owes the ferryman.');
	await expect(page.locator('.log-entry').first()).toContainText('Epithet: — → Iron');
	await setExpansions({ yrt: true, sample: null });
});

test('A custom dropdown takes typed text, and a party field is every character’s (the sample extension)', async ({
	page,
}) => {
	await setExpansions({ yrt: true, sample: true });
	await seedCharacter('Partya', undefined, { fields: { touched: 'prime' } });
	await seedCharacter('Partyb', undefined, { fields: { touched: 'prime' } });
	await openSheet(page, 'Partya');

	// Home: one of its options, or anywhere typed in.
	const home = (p: Page) => field(p, 'sampleHome').locator('.cb-trigger');
	await home(page).click();
	await page.locator('.cb-search').fill('Timbuktu');
	await page.locator('.cb-item--action', { hasText: 'Use “Timbuktu”' }).click();
	await expect(home(page)).toContainText('Timbuktu');
	// Typing an option's name offers no "Use" row: it's in the list already.
	await home(page).click();
	await page.locator('.cb-search').fill('road');
	await expect(page.locator('.cb-item--action')).toHaveCount(0);
	await page.locator('.cb-item', { hasText: 'Road' }).click();
	await expect(home(page)).toContainText('Road');
	await home(page).click();
	await page.locator('.cb-search').fill('Timbuktu');
	await page.locator('.cb-item--action', { hasText: 'Use “Timbuktu”' }).click();

	// Banner: set on one character, every character has it.
	const banner = (p: Page) => field(p, 'sampleBanner').locator('input');
	await banner(page).fill('Red Wolf');
	await banner(page).blur();
	await expect(page.locator('.log-entry').first()).toContainText('Banner: — → Red Wolf');

	await openSheet(page, 'Partyb');
	await expect(banner(page)).toHaveValue('Red Wolf');
	// Home is each character's own.
	await expect(home(page)).not.toContainText('Timbuktu');

	// A new character takes the party's banner.
	await createCharacter(page);
	await page.locator(`${CHAR_AREA} [data-tour="char-tab-details"]`).click();
	await expect(banner(page)).toHaveValue('Red Wolf');

	// Saved: Partya's typed Home is there after a reload.
	await openSheet(page, 'Partya');
	await expect(home(page)).toContainText('Timbuktu');
	await setExpansions({ yrt: true, sample: null });
	// The party's banner would go to every character made after this one:
	// leave no party behind for the tests that follow.
	await resetCharacters();
});

test('The sample in New Character: Trinket and Epithet roll, and Notes waits for Sworn', async ({
	page,
}) => {
	await setExpansions({ yrt: true, sample: true });
	await page.goto('/home');
	await settleHome(page);
	await page.locator('[data-tour="char-switcher"]').first().click();
	await page.locator('[data-tour="new-char-action"]').first().click();
	await expect(page.locator('[data-tour="new-char-fields"]')).toBeVisible();
	const create = (id: string) => page.locator(`[data-tour="randomize-${id}"]`);

	// Only the fields with an oracle get a die.
	await expect(page.locator('[data-tour="roll-sampleRank"]')).toHaveCount(0);
	await page.locator('[data-tour="roll-sampleTrinket"]').click();
	await expect(create('sampleTrinket').locator('.bui-select-trigger')).toHaveText(
		/A humming widget|A glowing sprocket|A suspicious cog/,
	);
	await page.locator('[data-tour="roll-sampleEpithet"]').click();
	await expect(create('sampleEpithet').locator('input')).toHaveValue(/^(Bright|Iron|Storm|Rusk)$/);

	await expect(create('sampleNotes')).toHaveCount(0);
	await create('sampleSworn').getByRole('checkbox').click();
	await expect(create('sampleNotes')).toBeVisible();

	await page.keyboard.press('Escape');
	await expect(page.locator('[data-tour="new-char-dialog"]')).toHaveCount(0);
	await setExpansions({ yrt: true, sample: null });
});

test('New Character: each field has a die, and Create rolls the ones left empty', async ({
	page,
}) => {
	await page.goto('/home');
	await settleHome(page);
	await page.locator('[data-tour="char-switcher"]').first().click();
	await page.locator('[data-tour="new-char-action"]').first().click();
	const block = page.locator('[data-tour="new-char-fields"]');
	await expect(block).toBeVisible();
	await expect(block.locator('.cf-label')).toHaveText(['Region of origin', 'Religion', 'Touched']);
	// Religion waits for an origin; Animal waits for a touched level.
	await expect(page.locator('[data-tour="roll-religion"]')).toBeDisabled();
	await page.locator('[data-tour="roll-origin"]').click();
	await expect(page.locator('[data-tour="roll-religion"]')).toBeEnabled();
	await expect(page.locator('[data-tour="randomize-origin"] .bui-select-trigger')).not.toHaveText(
		'—',
	);

	await page.locator('[data-tour="new-char-name"] input').fill('Fieldia');
	await page.locator('[data-tour="roll-stats"]').click();
	await page.locator('[data-tour="new-char-dialog-confirm"]').click();
	// Create saves, then selects the new character on its Background tab:
	// wait for that, or the Details click lands on the previous character.
	await expect(page.locator(`${CHAR_AREA} .ca-hdr-combobox .cb-value`)).toHaveText('Fieldia');

	await page.locator(`${CHAR_AREA} [data-tour="char-tab-details"]`).click();
	for (const id of ['origin', 'religion', 'touched'])
		await expect(field(page, id).locator('.bui-select-trigger')).not.toHaveText('—');
	await page.locator(`${CHAR_AREA} [data-tour="char-tab-background"]`).click();
	const bio = page.locator('[data-tour="char-bio"]');
	await expect(bio).toBeVisible();
	await expect(bio).not.toContainText('Region of origin');
	await expect(bio).not.toContainText('Religion');
	await expect(
		page.locator('.log-entry').filter({ hasText: 'New Character — Fieldia' }),
	).toContainText('Region of origin:');
});

test('Sheet: Animal hides for a Pure character, and a change is logged', async ({ page }) => {
	await seedCharacter('Pura', undefined, { fields: { touched: 'pure' } });
	await openSheet(page, 'Pura');
	await expect(field(page, 'touched').locator('.bui-select-trigger')).toHaveText('Pure');
	await expect(field(page, 'touchedAnimal')).toHaveCount(0);

	await pick(page, 'touched', 'Prime');
	await expect(field(page, 'touchedAnimal')).toBeVisible();
	await expect(page.locator('.log-entry').first()).toContainText('Touched: Pure → Prime');
	await field(page, 'touchedAnimal').locator('input').fill('Lynx');
	await field(page, 'touchedAnimal').locator('input').blur();
	await expect(page.locator('.log-entry').first()).toContainText('Animal: — → Lynx');

	// Back to Pure: Animal hides and is cleared (clearWhenHidden), the log
	// keeping what it held, and comes back empty.
	await pick(page, 'touched', 'Pure');
	await expect(field(page, 'touchedAnimal')).toHaveCount(0);
	await expect(page.locator('.log-entry').first()).toContainText(
		'Touched: Prime → Pure; cleared Animal (was Lynx)',
	);
	await pick(page, 'touched', 'Second');
	await expect(field(page, 'touchedAnimal').locator('input')).toHaveValue('');
	// Saved so: still empty after a reload.
	await openSheet(page, 'Pura');
	await expect(field(page, 'touchedAnimal').locator('input')).toHaveValue('');
});

test('Switching YRT off hides its fields and clears nothing: they come back as they were', async ({
	page,
}) => {
	await seedCharacter('Vexa', undefined, {
		fields: { origin: 'oray-hills', religion: 'puritan', touched: 'prime', touchedAnimal: 'Lynx' },
	});
	await openSheet(page, 'Vexa');
	await expect(field(page, 'religion').locator('.bui-select-trigger')).toHaveText('Puritan');

	/** YRT on or off in Settings → Expansions, saved to the account. */
	const yrt = async (state: 'On' | 'Off') => {
		await openSettings(page, 'Expansions');
		await Promise.all([
			page.waitForResponse(
				(r) => r.url().includes('/api/session/extensions') && r.request().method() === 'PATCH',
			),
			page
				.locator('.sd-row', { has: page.locator('.sd-label', { hasText: /^YRT$/i }) })
				.locator('.sd-seg-btn', { hasText: new RegExp(`^${state}$`, 'i') })
				.click(),
		]);
		await page.keyboard.press('Escape');
	};

	// Off: Religion, Touched and Animal hide. Region of origin is the core
	// rules', but its value is one of YRT's regions: it still reads so.
	await yrt('Off');
	for (const id of ['religion', 'touched', 'touchedAnimal'])
		await expect(field(page, id)).toHaveCount(0);
	await expect(field(page, 'origin').locator('.bui-select-trigger')).toHaveText('Oray Hills');
	// And on a fresh load with YRT off.
	await openSheet(page, 'Vexa');
	await expect(field(page, 'origin').locator('.bui-select-trigger')).toHaveText('Oray Hills');
	await expect(field(page, 'religion')).toHaveCount(0);

	// On again: every value as it was.
	await yrt('On');
	await expect(field(page, 'religion').locator('.bui-select-trigger')).toHaveText('Puritan');
	await expect(field(page, 'touched').locator('.bui-select-trigger')).toHaveText('Prime');
	await expect(field(page, 'touchedAnimal').locator('input')).toHaveValue('Lynx');
	await expect(field(page, 'origin').locator('.bui-select-trigger')).toHaveText('Oray Hills');
});

test('Sheet: an Animal kept while Pure is cleared as Touched comes back', async ({ page }) => {
	// Saved before Animal cleared itself: Pure, with an animal from before.
	await seedCharacter('Boaria', undefined, { fields: { touched: 'pure', touchedAnimal: 'Boar' } });
	await openSheet(page, 'Boaria');
	await expect(field(page, 'touchedAnimal')).toHaveCount(0);
	await pick(page, 'touched', 'Prime');
	await expect(field(page, 'touchedAnimal').locator('input')).toHaveValue('');
	await expect(page.locator('.log-entry').first()).toContainText(
		'Touched: Pure → Prime; cleared Animal (was Boar)',
	);
});

test('New Character: Touched back to Pure clears the Animal typed', async ({ page }) => {
	await page.goto('/home');
	await settleHome(page);
	await page.locator('[data-tour="char-switcher"]').first().click();
	await page.locator('[data-tour="new-char-action"]').first().click();
	const create = (id: string) => page.locator(`[data-tour="randomize-${id}"]`);
	const touched = async (label: string) => {
		await create('touched').locator('.bui-select-trigger').click();
		await page.getByRole('option', { name: label, exact: true }).click();
	};
	await touched('Prime');
	await create('touchedAnimal').locator('input').fill('Boar');
	await touched('Pure');
	await expect(create('touchedAnimal')).toHaveCount(0);
	await touched('Prime');
	await expect(create('touchedAnimal').locator('input')).toHaveValue('');
	await page.keyboard.press('Escape');
	await expect(page.locator('[data-tour="new-char-dialog"]')).toHaveCount(0);
});

test('A command that hides a field clears it, and leaves one without clearWhenHidden (the sample extension)', async ({
	page,
}) => {
	await setExpansions({ yrt: true, sample: true });
	await seedCharacter('Oathia', undefined, {
		fields: {
			touched: 'prime',
			sampleSworn: '1',
			sampleNotes: 'Owes the ferryman.',
			sampleOath: 'Free him',
		},
	});
	await openSheet(page, 'Oathia');
	await expect(field(page, 'sampleOath').locator('input')).toHaveValue('Free him');

	const bar = page.locator('.cb-input');
	await bar.fill('/sampleSworn--');
	await bar.press('Enter');
	await expect(page.locator('.log-entry').first()).toContainText('cleared Oath (was Free him)');
	await expect(field(page, 'sampleOath')).toHaveCount(0);
	await expect(field(page, 'sampleNotes')).toHaveCount(0);

	// Sworn again: Oath comes back empty; Notes kept theirs.
	await field(page, 'sampleSworn').getByRole('checkbox').click();
	await expect(field(page, 'sampleOath').locator('input')).toHaveValue('');
	await expect(field(page, 'sampleNotes')).toContainText('Owes the ferryman.');
	// Saved so.
	await openSheet(page, 'Oathia');
	await expect(field(page, 'sampleOath').locator('input')).toHaveValue('');
	await setExpansions({ yrt: true, sample: null });
});

test('Touched assets need Touched: Prime or higher', async ({ page }) => {
	await seedCharacter('Purist', undefined, { fields: { touched: 'pure' } });
	await openSheet(page, 'Purist');
	await page.locator(`${CHAR_AREA} [data-tour="char-add-asset"]`).click();
	const tile = page.locator('.pick-tile', { hasText: 'Touched, Feline' });
	await expect(tile).toHaveClass(/pick-tile-blocked/);
	await page.keyboard.press('Escape');

	// The picker opened the Assets tab; the level is set on Details.
	await page.locator(`${CHAR_AREA} [data-tour="char-tab-details"]`).click();
	await pick(page, 'touched', 'Prime');
	await page.locator(`${CHAR_AREA} [data-tour="char-add-asset"]`).click();
	await expect(page.locator('.pick-tile', { hasText: 'Touched, Feline' })).not.toHaveClass(
		/pick-tile-blocked/,
	);
});

test('Lowering Touched unmarks the abilities above the new limit', async ({ page }) => {
	await seedCharacter('Thirda', undefined, {
		fields: { touched: 'third', touchedAnimal: 'Lynx' },
		assets: [{ assetId: 'path/yrt-touched-feline', abilities: [true, true, true] }],
	});
	await openSheet(page, 'Thirda');
	// The chit is named for the animal.
	await page.locator(`${CHAR_AREA} [data-tour="char-tab-assets"]`).click();
	await expect(page.locator('.ca-asset-card').first()).toContainText('Lynx');
	await page.locator(`${CHAR_AREA} [data-tour="char-tab-details"]`).click();

	await pick(page, 'touched', 'Prime');
	await expect(page.locator('.log-entry').first()).toContainText(
		'Touched: Third → Prime; unmarked 2 abilities on Touched, Feline',
	);
});

test('A Pure character keeps a Touched asset faded, and can still delete it', async ({ page }) => {
	await seedCharacter('Purged', undefined, {
		fields: { touched: 'pure' },
		assets: [{ assetId: 'path/yrt-touched-feline', abilities: [false, false, false] }],
	});
	await openSheet(page, 'Purged');
	await page.locator(`${CHAR_AREA} [data-tour="char-tab-assets"]`).click();
	const chit = page.locator('.ca-asset-card', { hasText: 'Touched, Feline' });
	await expect(chit).toHaveClass(/ca-asset-card--blocked/);
	await chit.locator('.ca-asset-card-main').click();
	await expect(page.locator('.asset-blocked')).toContainText(
		"Can't be used: Requires Touched: Prime or higher",
	);
	await page.getByRole('button', { name: 'Delete Touched, Feline' }).click();
	await page.locator('.confirm-modal').getByRole('button', { name: 'DELETE' }).click();
	await expect(page.locator('.ca-asset-card', { hasText: 'Touched, Feline' })).toHaveCount(0);
});

test("An older character's level, animal and origin move into its fields", async ({ page }) => {
	await seedCharacter('Oldie', undefined, {
		background: '**Region of origin:** Oray Hills\n\nGrew up near the hills.',
		assets: [
			{
				assetId: 'path/yrt-touched-lupine',
				abilities: [true, false, false],
				customValues: { touchedLevel: 'second', animalName: 'Wolf' },
			},
		],
	});
	await openSheet(page, 'Oldie');
	await expect(field(page, 'origin').locator('.bui-select-trigger')).toHaveText('Oray Hills');
	await expect(field(page, 'touched').locator('.bui-select-trigger')).toHaveText('Second');
	await expect(field(page, 'touchedAnimal').locator('input')).toHaveValue('Wolf');
	await expect(field(page, 'religion').locator('.bui-select-trigger')).toHaveText('—');
	// The region moved into the field, so the background no longer repeats it.
	await page.locator(`${CHAR_AREA} [data-tour="char-tab-background"]`).click();
	await expect(page.locator('[data-tour="char-bio"]')).toContainText('Grew up near the hills.');
	await expect(page.locator('[data-tour="char-bio"]')).not.toContainText('Region of origin');
});

/** Import one character through the home page's file input, as a .zip. */
async function importCharacter(page: Page, name: string, data: Record<string, unknown>) {
	const manifest = {
		app: 'Iron Ledger',
		version: '1.0.0',
		exportedAt: new Date().toISOString(),
		type: 'character',
		count: 1,
	};
	await page.locator('input[type="file"][data-import-root="home"]').setInputFiles({
		name: 'character.zip',
		mimeType: 'application/zip',
		buffer: Buffer.from(
			zipSync({
				'manifest.json': strToU8(JSON.stringify(manifest)),
				'character.json': strToU8(JSON.stringify({ name, data })),
			}),
		),
	});
}

/** The fields the server holds for the character named `name`. */
async function storedFields(page: Page, name: string) {
	return page.evaluate(async (n) => {
		const res = await fetch('/api/characters', { credentials: 'include' });
		const chars = (await res.json()) as Array<{
			name: string;
			data?: { fields?: Record<string, string> };
		}>;
		return chars.find((c) => c.name === n)?.data?.fields;
	}, name);
}

test("Import tidies the fields and moves an older export's values into them, on Replace too", async ({
	page,
}) => {
	await page.goto('/home');
	await settleHome(page);
	// An older or hand-written export: the level and animal outside `fields`,
	// the religion in the background, the region by its label, a field from an
	// extension this install doesn't have, and no `data.name` (the outer name
	// stands in).
	await importCharacter(page, 'Imported Ivy', {
		fields: { origin: 'Oray Hills', futureField: 'kept' },
		touched: 'Second',
		touchedAnimal: 'Heron',
		background: '**Religion:** **Puritan**, by upbringing.',
	});
	await expect(page.locator('.imd-badge--ok')).toBeVisible({ timeout: 10_000 });
	await expect
		.poll(() => storedFields(page, 'Imported Ivy'))
		.toEqual({
			origin: 'oray-hills',
			futureField: 'kept',
			religion: 'puritan',
			touched: 'second',
			touchedAnimal: 'Heron',
		});
	await page.locator('.imd-dialog .btn-primary').click();

	// The same character again, now Third: Replace writes it over the one here.
	await importCharacter(page, 'Imported Ivy', {
		fields: { origin: 'oray-hills' },
		touched: 'Third',
		touchedAnimal: 'Otter',
	});
	const collide = page.locator('.icd-dialog');
	await expect(collide).toBeVisible({ timeout: 8_000 });
	await collide.locator('[role="radio"][data-value="replace"]').click();
	await collide.locator('button.btn-primary').click();
	await expect(page.locator('.imd-badge--ok')).toBeVisible({ timeout: 10_000 });
	await expect
		.poll(() => storedFields(page, 'Imported Ivy'))
		.toEqual({ origin: 'oray-hills', touched: 'third', touchedAnimal: 'Otter' });
	await page.locator('.imd-dialog .btn-primary').click();

	// The sheet has them straight away, without a reload.
	await selectCharacterByName(page, 'Imported Ivy');
	await page.locator(`${CHAR_AREA} [data-tour="char-tab-details"]`).click();
	await expect(field(page, 'origin').locator('.bui-select-trigger')).toHaveText('Oray Hills');
	await expect(field(page, 'touched').locator('.bui-select-trigger')).toHaveText('Third');
	await expect(field(page, 'touchedAnimal').locator('input')).toHaveValue('Otter');

	// The Markdown export lists them on the character's page.
	await page.locator('.hamburger-btn').click();
	await page.locator('.hm-item', { hasText: /Export/ }).click();
	await page.locator('.exd-segbtn', { hasText: 'Markdown' }).click();
	const [download] = await Promise.all([
		page.waitForEvent('download'),
		page.locator('.exd-dialog .btn-primary').click(),
	]);
	const files = unzipSync(new Uint8Array(readFileSync(await download.path())));
	const md = strFromU8(files['characters/imported-ivy.md']!);
	expect(md).toContain(
		['## Details', '- **Region of origin:** Oray Hills', '', '### YRT'].join('\n'),
	);
	expect(md).toContain('- **Touched:** Third\n- **Animal:** Otter');
});
