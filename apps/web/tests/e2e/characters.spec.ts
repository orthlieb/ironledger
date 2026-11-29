/**
 * characters.spec.ts — Characters area (v2): add character, assets, vows.
 *
 * v2 layout has no tabs. The Characters area is always visible in the
 * top-left of the deck-of-cards layout. Stats / Vitals / Vows / Assets /
 * Status are sub-tabs INSIDE the area's stage (.ca-tab buttons).
 */
import { test, expect } from '@playwright/test';
import {
	getTestToken,
	resetAll,
	resetCharacters,
	resetExpansions,
	seedCharacter,
	setExpansions,
} from './helpers/reset';
import { selectCharacterByName, settleHome, waitForArea } from './helpers/home';
import { waitForSave } from './helpers/saves';

const CHAR_AREA = '.home-area--characters';
const CHAR_HEADER = `${CHAR_AREA} .ca-header`;
const CHAR_STAGE = `${CHAR_AREA} .ca-stage`;
// v2 header: the character list is a Popover+Command combobox switcher
// (.ca-hdr-combobox), not a spine list. Creating goes combobox → "+ New
// character…" → a name ConfirmDialog. A character is "active" iff its
// sub-tabs (.ca-tab) have rendered.
const CHAR_COMBOBOX = `${CHAR_HEADER} .ca-hdr-combobox`;

/** Create a character through the header combobox + name-first dialog.
 *  Fills the name AND clicks the stat-Roll button — Create is now gated on
 *  a name plus at least one non-zero stat, so a fresh dialog with all-zero
 *  stats cannot commit until the user acts on the allocator. */
async function createCharacter(page: import('@playwright/test').Page, name = 'E2E Character') {
	await page.locator(CHAR_COMBOBOX).click();
	await page.locator('.cb-item--action', { hasText: /New character/i }).click();
	await expect(page.locator('.confirm-modal')).toBeVisible({ timeout: 5_000 });
	await page.locator('.confirm-modal .co-input').fill(name);
	// Roll starting stats — the StatAllocator's Roll button is the only
	// dice button inside `.sa-field`. Clicking it fills the five StatControls.
	await page.locator('.confirm-modal .sa-field .dice-btn').click();
	await page.locator('.confirm-modal .btn-primary').click();
	await expect(page.locator('.confirm-modal')).not.toBeVisible({ timeout: 5_000 });
}

/**
 * Switch to a specific Characters sub-tab (Core / Details / Background / Vows / Assets).
 */
async function switchCharTab(page: import('@playwright/test').Page, label: string) {
	await page.locator(`${CHAR_AREA} .ca-tab`, { hasText: new RegExp(`^${label}$`, 'i') }).click();
}

/**
 * Ensure a character exists. Creates one if none exist; the v2 area
 * auto-selects the first character on load. Returns the stage locator.
 */
async function ensureCharacterSelected(page: import('@playwright/test').Page) {
	await waitForArea(page, 'characters', { settle: true });
	// A character is active iff its sub-tabs render. Create one if none.
	if (
		!(await page
			.locator(`${CHAR_AREA} .ca-tab`)
			.first()
			.isVisible()
			.catch(() => false))
	) {
		await createCharacter(page);
	}
	// Wait for the active character's tabs to render — proves activeChar AND
	// activeData are both populated (the {#if activeChar && activeData} branch
	// has fired). An empty .ca-stage div renders even before activeData is
	// hydrated, so checking visibility of .ca-stage alone is insufficient.
	await expect(page.locator(`${CHAR_AREA} .ca-tab`).first()).toBeVisible({ timeout: 8_000 });
	return page.locator(CHAR_STAGE);
}

/**
 * Create a vow through the "+ Vow" button + New Vow dialog (name + rank are
 * chosen at creation; rank is immutable afterward). Waits for the new card.
 */
async function addVow(page: import('@playwright/test').Page, name = 'E2E Vow') {
	const vowCards = page.locator(`${CHAR_AREA} .vow-card`);
	const before = await vowCards.count();
	await page.locator(`${CHAR_HEADER} button[aria-label="Add Vow"]`).click();
	await expect(page.locator('.confirm-modal')).toBeVisible({ timeout: 5_000 });
	await page.locator('.confirm-modal .co-input').fill(name);
	await page.locator('.confirm-modal .btn-primary').click(); // "Swear Vow"
	await expect(page.locator('.confirm-modal')).not.toBeVisible({ timeout: 5_000 });
	await expect(vowCards).toHaveCount(before + 1, { timeout: 5_000 });
}

/**
 * Create a fresh vow and return its card. Always creates a new one (rather than
 * reusing an existing card) so each test starts from a clean, Active vow —
 * vows accumulate across this file's tests (reset only runs in beforeAll), and
 * a prior test may have left the first card Fulfilled/Forsaken (→ inert body).
 */
async function ensureVow(page: import('@playwright/test').Page) {
	await switchCharTab(page, 'Vows');
	await addVow(page);
	return page.locator(`${CHAR_AREA} .vow-card`).last();
}

test.describe('Characters area (v2)', () => {
	test.beforeAll(async () => {
		await resetCharacters();
	});

	test.beforeEach(async ({ page }) => {
		await page.goto('/home');
		await waitForArea(page, 'characters', { settle: true });
	});

	// ── Area loads ────────────────────────────────────────────────────────────

	test('shows header with character switcher combobox', async ({ page }) => {
		await expect(page.locator(CHAR_COMBOBOX)).toBeVisible();
	});

	test('shows character stage or empty state', async ({ page }) => {
		const hasChar = await page
			.locator(`${CHAR_AREA} .ca-tab`)
			.first()
			.isVisible()
			.catch(() => false);
		if (!hasChar) {
			await expect(page.locator(`${CHAR_AREA} .ca-empty`)).toBeVisible();
		} else {
			await expect(page.locator(CHAR_STAGE)).toBeVisible();
		}
	});

	// ── Add character ─────────────────────────────────────────────────────────

	test('creating a character via the switcher makes it active', async ({ page }) => {
		await createCharacter(page);
		// The new character becomes active — its sub-tabs and stage render.
		await expect(page.locator(`${CHAR_AREA} .ca-tab`).first()).toBeVisible({ timeout: 8_000 });
		await expect(page.locator(CHAR_STAGE)).toBeVisible({ timeout: 5_000 });
	});

	test('New Character dialog shows the shared randomize checklist', async ({ page }) => {
		// The dialog embeds <RandomizeBlock>, so the six default-checked concept
		// oracles (First Look, Activity, Disposition, Role, Goal, Revealed
		// Details) must all render as their own checkbox. Guards a regression
		// where the block goes missing (e.g. an import gets pruned by mistake).
		await page.locator(CHAR_COMBOBOX).click();
		await page.locator('.cb-item--action', { hasText: /New character/i }).click();
		const dialog = page.locator('.confirm-modal');
		await expect(dialog).toBeVisible({ timeout: 5_000 });
		for (const label of [
			'First Look',
			'Activity',
			'Disposition',
			'Role',
			'Goal',
			'Revealed Details',
		]) {
			await expect(
				dialog.locator('.nn-check-label', { hasText: new RegExp(`^${label}$`) }),
				`Expected the ${label} checkbox to render in the New Character dialog`,
			).toHaveCount(1);
		}
		await page.keyboard.press('Escape');
		await expect(dialog).not.toBeVisible({ timeout: 3_000 });
	});

	test('New Character opens with the caret in the name field', async ({ page }) => {
		await page.locator(CHAR_COMBOBOX).click();
		await page.locator('.cb-item--action', { hasText: /New character/i }).click();
		const name = page.locator('[data-tour="new-char-name"] input');
		await expect(name).toBeFocused();
		// Typing goes straight into it.
		await page.keyboard.type('Focusa');
		await expect(name).toHaveValue('Focusa');
		await page.keyboard.press('Escape');
		await expect(page.locator('.confirm-modal')).not.toBeVisible({ timeout: 3_000 });
	});

	test('New Character with default checkboxes folds rolls into the Background prose', async ({
		page,
	}) => {
		// With the six concept boxes checked (defaults), Create must open the
		// character on the Background tab with a markdown block that names each
		// concept — proves _commitNewCharacter routes the RandomizeResult
		// through randomizationsAsMarkdown into the character's `background`
		// field and switches activeCard to 'background' when there is content
		// to show.
		await page.locator(CHAR_COMBOBOX).click();
		await page.locator('.cb-item--action', { hasText: /New character/i }).click();
		const dialog = page.locator('.confirm-modal');
		await expect(dialog).toBeVisible({ timeout: 5_000 });
		await dialog.locator('.co-input').fill('E2E Randomized');
		// Roll starting stats — Create is gated on ≥1 non-zero stat.
		await dialog.locator('.sa-field .dice-btn').click();
		await dialog.locator('.btn-primary').click();
		await expect(dialog).not.toBeVisible({ timeout: 5_000 });

		// The Background tab is active — its prose section holds the rendered
		// markdown; MarkdownNotes renders bold `**Label:**` as a <strong>.
		const bgSection = page.locator(`${CHAR_AREA} .ca-bg-section`);
		await expect(bgSection).toBeVisible({ timeout: 5_000 });
		for (const label of ['First Look:', 'Role:', 'Goal:', 'Revealed Details:']) {
			await expect(
				bgSection,
				`Expected background prose to include the "${label}" line`,
			).toContainText(label, { timeout: 5_000 });
		}
	});

	test('New Character dialog: Create is gated on ≥1 non-zero stat', async ({ page }) => {
		// A fresh dialog opens with all-zero stats: Create stays disabled even
		// with a name filled in until the user rolls or types a non-zero value.
		// Guards the gate that keeps under-hydrated characters from committing.
		await page.locator(CHAR_COMBOBOX).click();
		await page.locator('.cb-item--action', { hasText: /New character/i }).click();
		const dialog = page.locator('.confirm-modal');
		await expect(dialog).toBeVisible({ timeout: 5_000 });
		const create = dialog.locator('.btn-primary');

		// Name alone is not enough — five zero stats keep Create disabled.
		await dialog.locator('.co-input').fill('E2E Stat Gate');
		await expect(create).toBeDisabled();

		// Roll → stats flip to the array's values → Create enables.
		await dialog.locator('.sa-field .dice-btn').click();
		await expect(create).toBeEnabled({ timeout: 2_000 });

		await page.keyboard.press('Escape');
		await expect(dialog).not.toBeVisible({ timeout: 3_000 });
	});

	test('New Character dialog: stat allocator lands values in the character stats row', async ({
		page,
	}) => {
		// Rolling in the dialog must persist through _commitNewCharacter to
		// the character's Core tab — the freshly-created character's stat row
		// carries whatever the allocator produced (all five stats are numeric
		// and at least one is non-zero). Proves initialData: { edge, heart, … }
		// rides through createCharacter into the hydrated character.
		await page.locator(CHAR_COMBOBOX).click();
		await page.locator('.cb-item--action', { hasText: /New character/i }).click();
		const dialog = page.locator('.confirm-modal');
		await expect(dialog).toBeVisible({ timeout: 5_000 });
		await dialog.locator('.co-input').fill('E2E Stat Roll');
		await dialog.locator('.sa-field .dice-btn').click();
		await dialog.locator('.btn-primary').click();
		await expect(dialog).not.toBeVisible({ timeout: 5_000 });

		// Move to Core (the roll may have opened Background because concept
		// rolls filled it in), then check the stat row. The Core panel's
		// StatControl tiles render the value as a read-only <span> (not an
		// <input>), so read via textContent to cover both variants.
		await switchCharTab(page, 'Core');
		const values = page.locator(`${CHAR_AREA} .ca-stats-row .stat-value-input`);
		await expect(values).toHaveCount(5, { timeout: 5_000 });
		const nums = await values.evaluateAll((els) =>
			els.map((el) => Number((el.textContent ?? '').trim() || (el as HTMLInputElement).value)),
		);
		expect(nums.every((v) => Number.isFinite(v))).toBe(true);
		expect(nums.some((v) => v > 0)).toBe(true);
	});

	test('Core tab: a double-click on a stat warns, then opens it, 0–4; leaving it asks to apply', async ({
		page,
	}) => {
		// Stats read out only until one is double-clicked (a few path assets
		// change one by an ability), and that warns first: No leaves them be.
		// Yes makes that stat a 0–4 field; leaving it shows what changed and
		// asks to apply it (logged), discard it, or go back to it; with
		// nothing changed, it just reads out again.
		await ensureCharacterSelected(page);
		await switchCharTab(page, 'Core');
		const edge = page.locator(`${CHAR_AREA} .ca-stats-row input[aria-label="Edge stat value"]`);
		const shown = page.locator(`${CHAR_AREA} .ca-stats-row [aria-label="Edge stat value"]`);
		const tile = page.locator(`${CHAR_AREA} [data-stat="edge"] .stat-tile`);
		const fields = page.locator(`${CHAR_AREA} .ca-stats-row input`);
		const dialog = page.locator('[data-tour="stats-dialog"]');
		const warning = page.locator('[data-tour="stats-warning"]');
		/** A double-click on Edge, and Yes to its warning. */
		const edit = async () => {
			await tile.dblclick();
			await expect(warning).toContainText('an unusual event (some assets allow this)');
			await page.locator('[data-tour="stats-warning-confirm"]').click();
			await expect(edge).toBeFocused();
			// Only the stat double-clicked is a field.
			await expect(fields).toHaveCount(1);
		};
		await expect(edge).toHaveCount(0);
		const before = Number((await shown.textContent())?.trim());
		const next = before >= 4 ? 3 : before + 1;

		// A single click does nothing.
		await tile.click();
		await page.waitForTimeout(600);
		await expect(warning).toHaveCount(0);

		// No leaves them read out.
		await tile.dblclick();
		await warning.getByRole('button', { name: 'No' }).click();
		await expect(warning).toHaveCount(0);
		await expect(edge).toHaveCount(0);

		// Unchanged: leaving it reads it out without asking.
		await edit();
		await edge.press('Enter');
		await expect(dialog).toHaveCount(0);
		await expect(edge).toHaveCount(0);

		// Above the range clamps to 4; Cancel goes back to the field.
		await edit();
		await edge.fill('9');
		await edge.press('Enter');
		await expect(dialog).toContainText(`Edge: ${before} → 4`);
		await dialog.getByRole('button', { name: 'Cancel' }).click();
		await expect(edge).toBeFocused();
		await expect(edge).toHaveValue('4');

		// A change is only a draft until applied.
		await edge.fill(String(next));
		await edge.blur();
		await expect(dialog).toContainText(`Edge: ${before} → ${next}`);
		await page.locator('[data-tour="stats-dialog-confirm"]').click();
		await expect(dialog).toHaveCount(0);
		await expect(shown).toHaveText(String(next));
		await expect(page.locator('.log-entry').first()).toContainText(`Edge: ${before} → ${next}`);

		// Discard throws a draft away; so does Escape, without asking.
		await edit();
		await edge.fill(String(before));
		await edge.press('Enter');
		await dialog.getByRole('button', { name: 'Discard' }).click();
		await expect(shown).toHaveText(String(next));
		await edit();
		await edge.fill(String(before));
		await edge.press('Escape');
		await expect(dialog).toHaveCount(0);
		await expect(shown).toHaveText(String(next));

		// Back to the start, applied.
		await edit();
		await edge.fill(String(before));
		await edge.press('Enter');
		await page.locator('[data-tour="stats-dialog-confirm"]').click();
		await expect(shown).toHaveText(String(before));
	});

	// ── Character stage sections ──────────────────────────────────────────────

	test('selected character shows stats and vitals on the Core tab', async ({ page }) => {
		await ensureCharacterSelected(page);
		await switchCharTab(page, 'Core');
		// Stats row (5 stat tiles).
		await expect(page.locator(`${CHAR_AREA} .ca-stats-row .stat-tile`).first()).toBeVisible({
			timeout: 3_000,
		});
		// Vitals — MomentumTile and ResourceTile.
		await expect(
			page
				.locator(`${CHAR_AREA} .ca-vitals-row .mt-tile, ${CHAR_AREA} .ca-vitals-row .res-tile`)
				.first(),
		).toBeVisible({ timeout: 3_000 });
	});

	// Regression: the MomentumTile's ↺ Reset button was silently no-op'ing
	// because `onreset` wasn't wired from CharactersArea — clicking it did
	// nothing. Ensure a click brings momentum back to the reset value.
	test('momentum ↺ Reset button snaps momentum back to the reset value', async ({ page }) => {
		await ensureCharacterSelected(page);
		await switchCharTab(page, 'Core');
		const tile = page.locator(`${CHAR_AREA} .ca-vitals-row .mt-tile`).first();
		await expect(tile).toBeVisible({ timeout: 3_000 });

		const val = tile.locator('.mt-val');
		const resetBtn = tile.locator('.mt-reset-btn');

		// Pull the target reset value from the button label ("↺ Reset: N").
		const resetLabel = (await resetBtn.textContent()) ?? '';
		const target = Number(resetLabel.match(/(-?\d+)/)?.[1] ?? '0');
		expect(Number.isFinite(target)).toBe(true);

		// Nudge momentum away from the reset value so the reset click has
		// something to do. Two +1 clicks is plenty and stays under the cap.
		const inc = tile.locator('.mt-btn[aria-label="Increase Momentum"]');
		await inc.click();
		await inc.click();
		const bumped = Number((await val.textContent()) ?? '0');
		expect(bumped).toBeGreaterThan(target);

		await resetBtn.click();
		// Reset landed — momentum is now the value announced by the button.
		await expect(val).toHaveText(String(target), { timeout: 2_000 });
	});

	test('Core has the debilities and tracks; the Bonds note button opens its notes', async ({
		page,
	}) => {
		await ensureCharacterSelected(page);
		await switchCharTab(page, 'Core');
		await expect(page.locator(`${CHAR_AREA} [data-tour="char-debilities"]`)).toBeVisible();
		const btn = page.locator(`${CHAR_AREA} [data-tour="char-bonds-notes"]`);
		await expect(btn).not.toHaveClass(/ca-track-note-btn--has/);

		// Empty notes open straight into the textarea.
		await btn.click();
		const dialog = page.locator('[data-tour="track-notes-dialog"]');
		await expect(dialog.locator('textarea')).toBeFocused();
		await page.keyboard.type('- **Rurik**, a ferryman');
		await dialog.getByRole('button', { name: 'Save' }).click();
		await expect(dialog).toHaveCount(0);
		await expect(btn).toHaveClass(/ca-track-note-btn--has/);

		// Notes open rendered; an edit dropped with Cancel leaves them as they were.
		await btn.click();
		await expect(dialog.locator('.md-notes-display strong')).toHaveText('Rurik');
		await dialog.locator('.md-notes-display').click();
		await dialog.locator('textarea').fill('Someone else');
		await dialog.getByRole('button', { name: 'Cancel' }).click();
		await expect(dialog).toHaveCount(0);
		await btn.click();
		await expect(dialog.locator('.md-notes-display')).toContainText('Rurik, a ferryman');
		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
	});

	// ── Assets ────────────────────────────────────────────────────────────────

	test('+ Asset button opens asset picker dialog', async ({ page }) => {
		await ensureCharacterSelected(page);
		await page.locator(`${CHAR_HEADER} button[aria-label="Add Asset"]`).click();
		await expect(page.locator('.picker-dialog')).toBeVisible({ timeout: 5_000 });
		await page.keyboard.press('Escape');
	});

	test('can add an asset from the picker', async ({ page }) => {
		await ensureCharacterSelected(page);

		// Switch to the Assets sub-tab so we can count cards visibly.
		await switchCharTab(page, 'Assets');
		const assetCards = page.locator(`${CHAR_AREA} .ca-asset-card`);
		const assetsBefore = await assetCards.count();

		await page.locator(`${CHAR_HEADER} button[aria-label="Add Asset"]`).click();
		await expect(page.locator('.picker-dialog')).toBeVisible({ timeout: 5_000 });
		// Pick a tile that isn't already owned.
		const tile = page.locator('.picker-dialog .pick-tile:not(.pick-tile-owned)').first();
		await expect(tile).toBeVisible({ timeout: 5_000 });
		await tile.click();
		// Editable AssetCard opens in add mode, with the caret on "Add" in its
		// footer (not the header ✕) — click it.
		await expect(page.locator('.ca-asset-dialog')).toBeVisible({ timeout: 5_000 });
		const add = page.locator('.ca-asset-dialog .asset-footer .btn-primary');
		await expect(add).toHaveText('Add');
		await expect(add).toBeFocused();
		await add.click();
		await expect(page.locator('.ca-asset-dialog')).not.toBeVisible({ timeout: 5_000 });
		await expect(page.locator('.picker-dialog')).not.toBeVisible({ timeout: 5_000 });
		await expect(assetCards).not.toHaveCount(assetsBefore, { timeout: 5_000 });
	});

	test('can remove an asset via the asset dialog', async ({ page }) => {
		await ensureCharacterSelected(page);
		await switchCharTab(page, 'Assets');

		// Ensure at least one asset exists.
		const assetCards = page.locator(`${CHAR_AREA} .ca-asset-card`);
		if ((await assetCards.count()) === 0) {
			await page.locator(`${CHAR_HEADER} button[aria-label="Add Asset"]`).click();
			await expect(page.locator('.picker-dialog')).toBeVisible({ timeout: 5_000 });
			await page.locator('.picker-dialog .pick-tile:not(.pick-tile-owned)').first().click();
			// AssetCard opens in add mode — click Add to commit.
			await expect(page.locator('.ca-asset-dialog')).toBeVisible({ timeout: 5_000 });
			await page.locator('.ca-asset-dialog .asset-footer .btn-primary').click();
			// Wait for BOTH overlays to finish closing before proceeding — the
			// next step immediately opens the same `.ca-asset-dialog` again in
			// edit mode, and Playwright's actionability check will otherwise
			// race against the still-fading add-mode overlay.
			await expect(page.locator('.ca-asset-dialog')).not.toBeVisible({ timeout: 5_000 });
			await expect(page.locator('.picker-dialog')).not.toBeVisible({ timeout: 5_000 });
			await expect(assetCards).not.toHaveCount(0, { timeout: 5_000 });
		}
		const countBefore = await assetCards.count();

		// Click the asset chit's main button → opens the asset dialog → click
		// Delete. The confirm dialog is a bits-ui AlertDialog nested inside
		// the outer asset dialog; both portal to body so `.confirm-modal`
		// (the AlertDialog.Content class) resolves via `.last()` in case the
		// asset dialog's own `.confirm-modal`-adjacent scoped class ever
		// tangles the query.
		await assetCards.first().locator('.ca-asset-card-main').click();
		const assetDialog = page.locator('.ca-asset-dialog').last();
		await expect(assetDialog).toBeVisible({ timeout: 5_000 });
		// An owned asset opens with the caret on OK, not the header ✕.
		await expect(assetDialog.getByRole('button', { name: 'OK' })).toBeFocused();
		await assetDialog.getByRole('button', { name: /^Delete/ }).click();
		const confirm = page.locator('.confirm-modal').last();
		await expect(confirm).toBeVisible({ timeout: 5_000 });
		await confirm.locator('button.btn-danger').click();
		await expect(assetCards).toHaveCount(countBefore - 1, { timeout: 5_000 });
	});

	// ── Vows ──────────────────────────────────────────────────────────────────

	test('+ Vow button opens the New Vow dialog and adds a card', async ({ page }) => {
		await ensureCharacterSelected(page);
		await switchCharTab(page, 'Vows');
		await addVow(page, 'Avenge the fallen');
		await expect(
			page.locator(`${CHAR_AREA} .vow-card .vow-name`, { hasText: 'Avenge the fallen' }),
		).toBeVisible({ timeout: 5_000 });
	});

	test('can delete a vow via the settings (gear) dialog', async ({ page }) => {
		await ensureCharacterSelected(page);
		const vow = await ensureVow(page);
		const vowCards = page.locator(`${CHAR_AREA} .vow-card`);
		const before = await vowCards.count();
		// Gear → Vow options dialog → DELETE → confirm.
		await vow.locator('.vow-settings-btn').click();
		await expect(page.locator('.co-dialog')).toBeVisible({ timeout: 3_000 });
		await page.locator('.co-dialog button.btn-danger').click();
		await expect(page.locator('.confirm-modal')).toBeVisible({ timeout: 3_000 });
		await page.locator('.confirm-modal button.btn-danger').click();
		await expect(vowCards).toHaveCount(before - 1, { timeout: 5_000 });
	});

	test('forsaking a vow keeps it (Forsaken) and logs Endure Stress', async ({ page }) => {
		await ensureCharacterSelected(page);
		const vow = await ensureVow(page);
		const vowCards = page.locator(`${CHAR_AREA} .vow-card`);
		const before = await vowCards.count();
		// Mark forsaken → warning dialog → confirm. Forsaking is a STATE now, not
		// a delete, so the card persists.
		await vow.getByRole('radio', { name: 'Mark forsaken' }).click();
		await expect(page.locator('.confirm-modal')).toBeVisible({ timeout: 3_000 });
		await page.locator('.confirm-modal button', { hasText: /Forsake Vow/i }).click();
		await expect(vowCards).toHaveCount(before, { timeout: 3_000 });
		await expect(vow.getByRole('radio', { name: 'Mark forsaken' })).toHaveAttribute(
			'aria-checked',
			'true',
		);
		// The forsake is logged, then its entry with an Endure Stress link.
		await expect(
			page.locator('.log-entry', { hasText: 'Status: Active → Forsaken' }).first(),
		).toBeVisible({ timeout: 3_000 });
		await expect(
			page.locator('.entry-body a.cmd-link[data-cmd^="/move endure-stress"]').first(),
		).toBeVisible({ timeout: 3_000 });
	});

	// ── Vow notes (markdown) ──────────────────────────────────────────────────

	test('vow notes: typed text shows rendered HTML on blur', async ({ page }) => {
		await ensureCharacterSelected(page);
		const vow = await ensureVow(page);

		const display = vow.locator('.md-notes-display');
		const textarea = vow.locator('.md-notes-input');
		await expect(display).toBeVisible();
		await display.click();
		await expect(textarea).toBeVisible({ timeout: 3_000 });

		const noteText = 'Track the smith into the Deep.';
		await textarea.fill(noteText);
		await textarea.blur();

		await expect(display).toBeVisible({ timeout: 3_000 });
		await expect(display.locator('p')).toHaveText(noteText);
	});

	// ── Vow status radio: enable / disable ────────────────────────────────────

	test('vow status: Fulfilled disables the body (inert) without collapsing', async ({ page }) => {
		await ensureCharacterSelected(page);
		const vow = await ensureVow(page);

		const statusRow = vow.locator('.vow-status-section');
		const dimmable = vow.locator('.vow-dimmable');

		// Active default: status radio visible, body editable (not inert), no pill.
		await expect(statusRow).toBeVisible();
		await expect(vow.locator('.vow-status-pill')).toHaveCount(0);
		await expect(dimmable).not.toHaveClass(/vow-dimmable--locked/);
		expect(await dimmable.getAttribute('inert')).toBeNull();

		// Fulfill: the fields below the status row dim AND go inert (disabled, not
		// just dimmed); the status radio STAYS live; the card does NOT collapse.
		await vow.getByRole('radio', { name: 'Mark fulfilled' }).click();
		await expect(statusRow).toBeVisible();
		await expect(dimmable).toHaveClass(/vow-dimmable--locked/);
		await expect(dimmable).toHaveAttribute('inert', '');

		// Reactivate via the still-live radio → body re-enabled.
		await vow.getByRole('radio', { name: 'Mark active' }).click();
		await expect(dimmable).not.toHaveClass(/vow-dimmable--locked/);
		expect(await dimmable.getAttribute('inert')).toBeNull();
	});

	test('vow status: collapsed card shows a display-only status pill', async ({ page }) => {
		await ensureCharacterSelected(page);
		const vow = await ensureVow(page);

		// Collapse → body hidden, header shows the status pill (Active by default).
		await vow.locator('.collapse-btn').click();
		const pill = vow.locator('.vow-status-pill');
		await expect(pill).toBeVisible();
		await expect(pill).toHaveText(/^Active$/i);
		await expect(pill).toHaveClass(/vow-status-pill--active/);
		// It's a plain span, not a control (rename/reactivate live elsewhere).
		await expect(vow.locator('button.vow-status-pill')).toHaveCount(0);
	});

	test('vow notes: persist across a page reload', async ({ page }) => {
		const marker = `note-persist-${Date.now()}`;
		const noteText = `Persisted: ${marker}`;
		// A character of its own, uniquely named, so it can be re-selected
		// after the reload (see below).
		const charName = `Note Keeper ${marker}`;

		await waitForArea(page, 'characters', { settle: true });
		await createCharacter(page, charName);
		await expect(page.locator(`${CHAR_COMBOBOX} .cb-value`)).toHaveText(charName);
		const vow = await ensureVow(page);

		const display = vow.locator('.md-notes-display');
		const textarea = vow.locator('.md-notes-input');

		// Reload only once the server has acknowledged the save carrying the
		// note. A fixed wait for the 1.5 s autosave debounce flaked on slow CI
		// runs, reloading before the save landed.
		const saved = waitForSave(page, '/api/characters/', noteText);
		await display.click();
		await expect(textarea).toBeVisible({ timeout: 3_000 });
		await textarea.fill(noteText);
		await textarea.blur();
		await expect(display.locator('p')).toHaveText(noteText, { timeout: 3_000 });
		await saved;

		// After a reload the area selects its FIRST character, and characters
		// sort by updatedAt (every autosave bumps it), so the one just edited
		// is usually not first. Select it by name before looking for the note.
		await page.reload();
		await waitForArea(page, 'characters', { settle: true });
		await selectCharacterByName(page, charName);
		await switchCharTab(page, 'Vows');

		const restoredVow = page
			.locator(`${CHAR_AREA} .vow-card`, {
				has: page.locator(`.md-notes-display p:has-text("${marker}")`),
			})
			.first();
		await expect(restoredVow).toBeVisible({ timeout: 8_000 });
	});

	test('a note typed just before a reload is still saved', async ({ page }) => {
		// No waiting for the 1.5 s autosave: the page flushes pending edits as
		// it unloads (pageExit.ts), with keepalive requests that outlive it.
		const marker = `note-unload-${Date.now()}`;
		const charName = `Quick Reloader ${marker}`;
		await waitForArea(page, 'characters', { settle: true });
		await createCharacter(page, charName);
		await expect(page.locator(`${CHAR_COMBOBOX} .cb-value`)).toHaveText(charName);
		const vow = await ensureVow(page);
		await vow.locator('.md-notes-display').click();
		await vow.locator('.md-notes-input').fill(marker);

		const restoredVow = page.locator(`${CHAR_AREA} .vow-card`, {
			has: page.locator(`.md-notes-display p:has-text("${marker}")`),
		});
		// The exit save and the reloaded page's fetch race, so look again after
		// a second reload before failing. (Without the exit flush the note is
		// never saved, and no number of reloads brings it back.)
		await expect(async () => {
			await page.reload();
			await waitForArea(page, 'characters', { settle: true });
			await selectCharacterByName(page, charName);
			await switchCharTab(page, 'Vows');
			await expect(restoredVow).toBeVisible({ timeout: 3_000 });
		}).toPass({ timeout: 30_000 });
	});

	test('a reload re-opens the character you had open, not the first one', async ({ page }) => {
		const stamp = Date.now();
		const first = `First Comer ${stamp}`;
		await waitForArea(page, 'characters', { settle: true });
		await createCharacter(page, first);
		await createCharacter(page, `Second Comer ${stamp}`);
		// Go back to the first one and edit it. It's now the most recently
		// updated character, so it sorts LAST (oldest first by updatedAt), and a
		// reload that just opened the first entry would land elsewhere.
		await selectCharacterByName(page, first);
		await switchCharTab(page, 'Vows');
		const vowName = `Kept Vow ${stamp}`;
		const saved = waitForSave(page, '/api/characters/', vowName);
		await addVow(page, vowName);
		await saved;

		await page.reload();
		await waitForArea(page, 'characters', { settle: true });
		await expect(page.locator(`${CHAR_COMBOBOX} .cb-value`)).toHaveText(first);
	});

	test('vow notes: markdown renders bold, heading, and list', async ({ page }) => {
		await ensureCharacterSelected(page);
		const vow = await ensureVow(page);
		const display = vow.locator('.md-notes-display');
		const textarea = vow.locator('.md-notes-input');

		const markdown =
			'# The Iron Heart\n' +
			'Promised to **Edda** the smith.\n' +
			'- recover the shard\n' +
			'- return alive';

		await display.click();
		await expect(textarea).toBeVisible({ timeout: 3_000 });
		await textarea.fill(markdown);
		await textarea.blur();

		await expect(display).toBeVisible({ timeout: 3_000 });
		await expect(display.locator('h3')).toHaveText('The Iron Heart');
		await expect(display.locator('p strong')).toHaveText('Edda');
		await expect(display.locator('ul > li')).toHaveCount(2);
		await expect(display.locator('ul > li').first()).toHaveText('recover the shard');
		await expect(display.locator('ul > li').nth(1)).toHaveText('return alive');
	});

	// ── Portrait ──────────────────────────────────────────────────────────────

	test('clicking the portrait in the Background tab opens a file picker and displays the selected image', async ({
		page,
	}) => {
		await ensureCharacterSelected(page);
		await switchCharTab(page, 'Background');

		const portraitLabel = page.locator(`${CHAR_AREA} .pu-label`);
		await expect(portraitLabel).toBeVisible({ timeout: 3_000 });

		// Supply a tiny synthetic PNG so the FileReader → Image → canvas pipeline runs.
		// Using setInputFiles bypasses the system file-picker dialog.
		const pngBuffer = Buffer.from(
			'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI6QAAAABJRU5ErkJggg==',
			'base64',
		);
		const input = page.locator(`${CHAR_AREA} .pu-input`);
		await input.setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: pngBuffer });

		// After the FileReader → Image → canvas pipeline the portrait <img> should appear
		// (replaces the .pu-img--placeholder div).
		await expect(page.locator(`${CHAR_AREA} img.pu-img`)).toBeVisible({ timeout: 5_000 });

		// The src must be a JPEG data URL produced by canvas.toDataURL('image/jpeg', 0.85).
		const src = await page.locator(`${CHAR_AREA} img.pu-img`).getAttribute('src');
		expect(src).toMatch(/^data:image\/(jpeg|png);base64,/);
	});

	// ── Cleanup ───────────────────────────────────────────────────────────────

	test('cleanup: delete all characters', async ({ page }) => {
		// Delete the active character via the header gear → options dialog →
		// "Delete this character" → confirm, looping until the empty state shows.
		// (The app auto-selects the next character after each delete.)
		const activeTab = page.locator(`${CHAR_AREA} .ca-tab`).first();
		for (let guard = 0; guard < 20; guard++) {
			if (!(await activeTab.isVisible().catch(() => false))) break;
			await page.locator(`${CHAR_HEADER} .ca-hdr-settings-btn`).click();
			await page.locator('.co-dialog button.btn-danger').click();
			await expect(page.locator('.confirm-modal')).toBeVisible({ timeout: 3_000 });
			await page.locator('.confirm-modal button.btn-danger').click();
			await expect(page.locator('.confirm-modal')).not.toBeVisible({ timeout: 5_000 });
		}
		await expect(page.locator(`${CHAR_AREA} .ca-empty`)).toBeVisible({ timeout: 5_000 });
	});
});

// ── The sheet's changes and their rules ─────────────────────────────────────
// The sheet's debilities, resources, tracks, vows and asset counters change
// through the change pipeline (docs/change-rules.md), so the rules a command
// runs run on the sheet too, and each ± is logged as the command logs it.

test.describe('The sheet’s changes go through their rules', () => {
	test.beforeEach(async ({ page }) => {
		const tok = await getTestToken();
		await resetAll(tok);
		await seedCharacter('Kael', tok, {
			momentum: 10,
			health: 5,
			supply: 1,
			xp: 9,
			bonds: 0,
			vows: [
				{
					id: 'v1',
					name: 'Avenge Bjorn',
					difficulty: 'dangerous',
					ticks: 0,
					menace: 0,
					threat: '',
				},
			],
			assets: [
				{
					assetId: 'companion/hawk',
					abilities: [true, false, false],
					customValues: { 'companion-name': 'Ash', health: '3' },
				},
			],
		});
		await page.goto('/home');
		await waitForArea(page, 'characters', { settle: true });
		await settleHome(page);
	});
	test.afterAll(async () => {
		await resetAll(await getTestToken());
	});

	const stored = async (page: import('@playwright/test').Page) => {
		const list = (await page.evaluate(async () =>
			(await fetch('/api/characters', { credentials: 'include' })).json(),
		)) as Array<{ data: { momentum: number; wounded: boolean; supply: number } }>;
		return list[0]!.data;
	};

	test('marking a debility logs it, and momentum comes down to its new top', async ({ page }) => {
		const core = page.locator(`${CHAR_AREA} [data-tour="char-debilities"]`);
		await core.locator('.debility-btn', { hasText: /^Wounded$/ }).click();
		await expect(page.locator('.log-entry', { hasText: 'Kael — Wounded' })).toContainText(
			'Wounded: Marked',
		);
		await expect(page.locator('.log-entry', { hasText: 'Kael — Momentum' })).toContainText(
			'Momentum: 10 → 9 (max 9)',
		);
		await expect(page.locator(`${CHAR_AREA} .mt-val`)).toHaveText('9');
		await expect
			.poll(async () => {
				const d = await stored(page);
				return [d.wounded, d.momentum];
			})
			.toEqual([true, 9]);
	});

	test('supply taken to 0 on the sheet is logged, and offers what comes next', async ({ page }) => {
		await page.locator(`${CHAR_AREA} button[aria-label="Decrease Supply"]`).click();
		await expect(page.locator('.log-entry', { hasText: 'Kael — Supply' })).toContainText(
			'Supply: 1 → 0 (−1)',
		);
		await expect(page.locator('.log-entry', { hasText: 'Supply: Exhausted' })).toBeVisible();
		await expect.poll(async () => (await stored(page)).supply).toBe(0);
	});

	test('every ± on the Core tab is logged as its command would be', async ({ page }) => {
		const entry = (title: string) => page.locator('.log-entry', { hasText: title }).first();
		await page.locator(`${CHAR_AREA} button[aria-label="Decrease Health"]`).click();
		await expect(entry('Kael — Health')).toContainText('Health: 5 → 4 (−1)');
		await page.locator(`${CHAR_AREA} button[aria-label="Decrease Momentum"]`).click();
		await expect(entry('Kael — Momentum')).toContainText('Momentum: 10 → 9 (−1)');
		await page.locator(`${CHAR_AREA} button[aria-label="Increase Experience"]`).click();
		await expect(entry('Kael — Experience')).toContainText('Experience: 9 → 10 (+1)');
		const bonds = page.locator(`${CHAR_AREA} [data-tour="char-tracks"] .ptp-group`).first();
		await bonds.locator('button[aria-label="Increase"]').click();
		await expect(entry('Kael — Bonds')).toContainText('Bonds: 0 boxes → 1 tick (+1 tick)');
	});

	test('initiative is logged', async ({ page }) => {
		await page.locator(`${CHAR_AREA} [role="radio"][aria-label="You have initiative"]`).click();
		await expect(
			page.locator('.log-entry', { hasText: 'Kael — Initiative' }).first(),
		).toContainText('Initiative: None → Me');
	});

	test('the asset dialog’s pips: logged on OK, not on ✕', async ({ page }) => {
		const ashEntries = page.locator('.log-entry', { hasText: 'Kael — Ash' });
		await switchCharTab(page, 'Assets');
		const open = async () => {
			await page.locator(`${CHAR_AREA} .ca-asset-card .ca-asset-card-main`).first().click();
			const dialog = page.locator('.ca-asset-dialog').last();
			await expect(dialog).toBeVisible({ timeout: 5_000 });
			return dialog;
		};
		// ✕ discards the draft: nothing logged, nothing saved.
		let dialog = await open();
		await dialog.locator('button[aria-label="Health pip 2"]').click();
		await dialog.locator('button.asset-close').click();
		await expect(ashEntries).toHaveCount(0);
		// OK sets it, logged as /hawk.health=1 would be.
		dialog = await open();
		await dialog.locator('button[aria-label="Health pip 2"]').click();
		await dialog.getByRole('button', { name: 'OK' }).click();
		await expect(ashEntries.first()).toContainText('Health: 3 → 1');
		await expect(page.locator(`${CHAR_AREA} .ca-asset-card-tile-val`)).toHaveText('1/3');
	});

	test('unmarking Awakening’s 6 health ability brings its health down to 3, logged', async ({
		page,
	}) => {
		const tok = await getTestToken();
		await resetAll(tok);
		await seedCharacter('Kael', tok, {
			assets: [
				{
					assetId: 'ritual/awakening',
					abilities: [true, true, false],
					customValues: { health: '6' },
				},
			],
		});
		await page.reload();
		await waitForArea(page, 'characters', { settle: true });
		await switchCharTab(page, 'Assets');
		const chit = page.locator(`${CHAR_AREA} .ca-asset-card`, { hasText: 'Awakening' });
		await expect(chit.locator('.ca-asset-card-tile-val')).toHaveText('6/6');
		await chit.locator('.ca-asset-card-main').click();
		const dialog = page.locator('.ca-asset-dialog').last();
		await dialog.locator('.ability-row').nth(1).locator('.ability-check').click();
		await dialog.getByRole('button', { name: 'OK' }).click();
		await expect(page.locator('.log-entry', { hasText: 'Kael — Awakening' }).first()).toContainText(
			'Health: 6 → 3 (max 3)',
		);
		await expect(chit.locator('.ca-asset-card-tile-val')).toHaveText('3/3');
	});

	test('unmarking a Cantrip ability drops the picks past its slots, the last first, logged', async ({
		page,
	}) => {
		const tok = await getTestToken();
		await resetAll(tok);
		await setExpansions({ yrt: true }, tok);
		await seedCharacter('Kael', tok, {
			assets: [
				{
					assetId: 'ritual/yrt-cantrip',
					abilities: [true, true, false],
					selections: ['tidy-clean', 'mark-unmark', 'mute-amplify', 'freshen-spoil'],
				},
			],
		});
		try {
			await page.reload();
			await waitForArea(page, 'characters', { settle: true });
			await switchCharTab(page, 'Assets');
			const open = async () => {
				await page
					.locator(`${CHAR_AREA} .ca-asset-card`, { hasText: 'Cantrip' })
					.locator('.ca-asset-card-main')
					.click();
				const dialog = page.locator('.ca-asset-dialog').last();
				await expect(dialog).toBeVisible({ timeout: 5_000 });
				return dialog;
			};
			let dialog = await open();
			await expect(dialog.locator('.selections-tally')).toHaveText('4/4');
			await dialog.locator('.ability-row').nth(1).locator('.ability-check').click();
			await dialog.getByRole('button', { name: 'OK' }).click();
			await expect(page.locator('.log-entry', { hasText: 'Kael — Assets' }).first()).toContainText(
				'Dropped Mute/Amplify and Freshen/Spoil: 2 cantrips left.',
			);
			dialog = await open();
			await expect(dialog.locator('.selections-tally')).toHaveText('2/2');
		} finally {
			await resetExpansions(tok);
		}
	});

	test('a vow’s status is logged', async ({ page }) => {
		const entry = page.locator('.log-entry', { hasText: 'Kael — Avenge Bjorn' }).first();
		await switchCharTab(page, 'Vows');
		const vow = page.locator(`${CHAR_AREA} .vow-card`).first();
		await vow.getByRole('radio', { name: 'Mark fulfilled' }).click();
		await expect(entry).toContainText('Status: Active → Fulfilled');
		await vow.getByRole('radio', { name: 'Mark active' }).click();
		await expect(entry).toContainText('Status: Fulfilled → Active');
	});

	test('a vow’s progress and an asset’s counter: logged too', async ({ page }) => {
		const entry = (title: string) => page.locator('.log-entry', { hasText: title }).first();
		await switchCharTab(page, 'Vows');
		await page
			.locator(`${CHAR_AREA} .vow-card button[aria-label="Mark progress (+8 ticks)"]`)
			.click();
		await expect(entry('Kael — Avenge Bjorn')).toContainText(
			'Progress: 0 boxes → 2 boxes (+1 mark)',
		);
		await switchCharTab(page, 'Assets');
		await page.locator(`${CHAR_AREA} button[aria-label="Decrease Health"]`).click();
		await expect(entry('Kael — Ash')).toContainText('Health: 3 → 2 (−1)');
	});
});
