/**
 * move-choice.spec.ts — moves that act on a vow or a companion ask which in
 * the Moves dialog (docs/command-language.md → Moves that act on a vow or a
 * companion), and the choice binds `vow` / `companion` in their links.
 *
 * Covers: Fulfill Your Vow rolls against the chosen vow's progress (not 0);
 * Reach a Milestone marks progress on it; Advance a Threat's "mark menace"
 * marks the chosen vow's menace (not a foe's progress); Companion Endure
 * Harm's "+1 health" heals the companion, not the character; Make Camp's
 * "any companions" heals every one; Take a Hiatus restores each to its
 * maximum. And the stat chosen for an action roll is saved with the roll
 * (Face Danger, Heal, Endure Harm), so a burn can build its outcome on it.
 */
import { test, expect, type Page } from '@playwright/test';
import {
	getTestToken,
	resetAll,
	resetExpansions,
	seedCharacter,
	setExpansions,
} from './helpers/reset';
import { settleHome } from './helpers/home';
import { pickBitsUiOption } from './helpers/bits-ui';
import { loadDice, queueDice } from './helpers/dice';

const CHAR_AREA = '.home-area--characters';
const DIALOG = '.moves-dialog';

async function openHome(page: Page) {
	await page.goto('/home');
	await expect(page.locator(`${CHAR_AREA} .ca-tabs`)).toBeVisible({ timeout: 12_000 });
	await settleHome(page);
}

/** Open a move by its id, through the command bar. */
async function openMove(page: Page, id: string) {
	const bar = page.locator('.cb-input');
	await bar.fill(`/move ${id}`);
	await bar.press('Enter');
	await expect(page.locator(DIALOG)).toBeVisible({ timeout: 5_000 });
}

/** Bjorn as the server has him. */
async function bjorn(page: Page): Promise<Record<string, unknown>> {
	return await page.evaluate(async () => {
		const list = (await fetch('/api/characters', { credentials: 'include' }).then((r) =>
			r.json(),
		)) as Array<{ name: string; data: Record<string, unknown> }>;
		return list.find((c) => c.name === 'Bjorn')!.data;
	});
}

type SavedVow = { name: string; ticks: number; menace: number };

test.describe('Moves that act on a vow or a companion', () => {
	test.beforeEach(async () => {
		const tok = await getTestToken();
		await resetAll(tok);
		await seedCharacter('Bjorn', tok, {
			health: 3,
			supply: 3,
			momentum: 2,
			vows: [
				{ id: 'v1', name: 'Avenge Edda', difficulty: 'dangerous', ticks: 8, menace: 1, threat: '' },
				{
					id: 'v2',
					name: 'Find the Bell',
					difficulty: 'formidable',
					ticks: 20,
					menace: 0,
					threat: '',
				},
				{
					id: 'v3',
					name: 'Old Oath',
					difficulty: 'troublesome',
					ticks: 40,
					menace: 0,
					threat: '',
					status: 'fulfilled',
				},
			],
			assets: [
				{
					assetId: 'companion/hawk',
					abilities: [true, false, false],
					customValues: { 'companion-name': 'Ash', health: '1' },
				},
				{
					assetId: 'companion/horse',
					abilities: [true, false, false],
					customValues: { 'companion-name': 'Bran', health: '2' },
				},
			],
		});
	});

	test('Fulfill Your Vow rolls against the progress of the vow chosen', async ({ page }) => {
		await openHome(page);
		await openMove(page, 'fulfill-your-vow');
		const row = page.locator(`${DIALOG} [data-tour="move-choose"]`);
		await expect(row).toContainText('Vow');
		// The first active vow to start with: Avenge Edda, 8 ticks = 2 boxes.
		await expect(page.locator(`${DIALOG} .md-roll-status`)).toContainText('progress[2]');
		// Find the Bell, the second active vow.
		await pickBitsUiOption(page, `${DIALOG} .md-choose-select`, { index: 1 });
		await expect(page.locator(`${DIALOG} .md-roll-status`)).toContainText('progress[5]');
		// A fulfilled vow isn't offered.
		await page.locator(`${DIALOG} .md-choose-select`).click();
		await expect(page.locator('.bui-select-content .bui-select-item')).toHaveText([
			'Avenge Edda (Dangerous)',
			'Find the Bell (Formidable)',
		]);
		await page.keyboard.press('Escape');
	});

	test('Reach a Milestone marks progress on the vow chosen', async ({ page }) => {
		await openHome(page);
		await openMove(page, 'reach-a-milestone');
		// Find the Bell, the second active vow.
		await pickBitsUiOption(page, `${DIALOG} .md-choose-select`, { index: 1 });
		await page.locator(`${DIALOG} .md-trigger a.cmd-link[data-cmd="/vow.progress++"]`).click();
		// Formidable: 4 ticks a mark, 20 → 24.
		await expect(page.locator('.cb-status')).toHaveText(
			'Find the Bell: Progress 5 boxes → 6 boxes',
		);
		await expect(page.locator(`${DIALOG} .md-trigger s.resource-spent`)).toHaveText('progress');
		await expect
			.poll(async () => ((await bjorn(page)).vows as SavedVow[]).map((v) => v.ticks))
			.toEqual([8, 24, 40]);
	});

	test('Advance a Threat marks the chosen vow’s menace', async ({ page }) => {
		await setExpansions({ delve: true });
		try {
			await openHome(page);
			await openMove(page, 'advance-a-threat');
			// Find the Bell, the second active vow.
			await pickBitsUiOption(page, `${DIALOG} .md-choose-select`, { index: 1 });
			await page.locator(`${DIALOG} .md-roll-btn`).click();
			const entry = page.locator('.log-entry').first();
			const menace = entry.locator('a.cmd-link[data-cmd^="/vow.menace"]');
			await expect(menace).toBeVisible({ timeout: 8_000 });
			const twice = (await menace.getAttribute('data-cmd')) === '/vow.menace+=2';
			await menace.click();
			await expect(page.locator('.cb-status')).toHaveText(
				`Find the Bell: Menace 0 → ${twice ? 2 : 1}`,
			);
			await expect
				.poll(async () => ((await bjorn(page)).vows as SavedVow[]).map((v) => v.menace))
				.toEqual([1, twice ? 2 : 1, 0]);
		} finally {
			await resetExpansions();
		}
	});

	/** Each companion's health and Bjorn's, as the server has them. */
	async function healths(page: Page): Promise<[string[], number]> {
		const d = await bjorn(page);
		const assets = d.assets as Array<{ customValues: Record<string, string> }>;
		return [assets.map((a) => a.customValues.health!), d.health as number];
	}

	test('Make Camp’s “any companions” heals every companion at once', async ({ page }) => {
		await loadDice(page);
		await openHome(page);
		await openMove(page, 'make-camp');
		// A strong hit: action die 6 (+3 supply), challenge dice 1 and 1.
		await queueDice(page, [6, 1, 1]);
		await page.locator(`${DIALOG} [data-tour="move-roll"]`).click();
		// The Make Camp entry, by its id: the heals log entries above it.
		const top = page.locator('.log-entry').first();
		await expect(top).toContainText('makes camp', { timeout: 8_000 });
		const id = await top.getAttribute('data-entry-id');
		const camp = page.locator(`.log-entry[data-entry-id="${id}"]`);
		const all = camp.locator('a.cmd-link[data-cmd="/companions.health++"]');
		// Recuperate and Partake.
		await expect(all).toHaveCount(2);
		await expect(all.first()).toHaveText('any companions');
		await all.first().click();
		await expect(page.locator('.cb-status')).toHaveText('Ash: Health 1 → 2; Bran: Health 2 → 3');
		await expect(camp.locator('s.resource-spent')).toHaveText('any companions');
		// Each companion's change is its own entry.
		await expect(page.locator('.log-entry').nth(0)).toContainText('Bran');
		await expect(page.locator('.log-entry').nth(1)).toContainText('Ash');
		await expect.poll(() => healths(page)).toEqual([['2', '3'], 3]);
	});

	test('Take a Hiatus restores each companion to its maximum', async ({ page }) => {
		await setExpansions({ delve: true });
		try {
			await openHome(page);
			await openMove(page, 'take-a-hiatus');
			await page.locator(`${DIALOG} .md-roll-btn`).click();
			const top = page.locator('.log-entry').first();
			await expect(top).toContainText('takes a hiatus', { timeout: 8_000 });
			const entry = page.locator(
				`.log-entry[data-entry-id="${await top.getAttribute('data-entry-id')}"]`,
			);
			// The hawk tops out at 3, the horse at 5.
			const links = entry.locator('a.cmd-link[data-cmd^="/companion.health="]');
			await expect(links).toHaveText(['Ash +2 health', 'Bran +3 health']);
			await links.nth(1).click();
			await expect(page.locator('.cb-status')).toHaveText('Bran: Health 2 → 5');
			await expect(entry.locator('s.resource-spent')).toHaveText('Bran +3 health');
			await expect.poll(() => healths(page)).toEqual([['1', '5'], 3]);
		} finally {
			await resetExpansions();
		}
	});

	test('Companion Endure Harm takes the harm off the companion chosen, the rest off momentum', async ({
		page,
	}) => {
		await openHome(page);
		// Opened with an amount: 2 harm.
		await openMove(page, 'companion-endure-harm 2');
		await expect(page.locator(`${DIALOG} [data-tour="move-choose"]`)).toContainText('Ash');
		// Ash has 1 health: 1 harm, and the leftover 1 off momentum.
		await expect(page.locator(`${DIALOG} .md-trigger`)).toContainText(
			'they suffer 1 harm and -1 momentum (overflow)',
		);
		await page.locator(`${DIALOG} .md-harm-apply`).click();
		await expect(page.locator('.cb-status')).toHaveText('Ash: Health 1 → 0 (min 0)');
		await expect(page.locator(`${DIALOG} .md-harm-apply`)).toHaveText('Applied ✓');
		// The leftover, as a link to click.
		const zero = page.locator('.log-entry', { hasText: 'Companion Health: Zero' }).first();
		await expect(zero).toContainText('Ash’s health is zero. You lose -1 momentum instead.');
		await page.keyboard.press('Escape');
		await zero.locator('a.cmd-link[data-cmd="/momentum-=1"]').click();
		await expect(page.locator('.cb-status')).toHaveText('Momentum 2 → 1');
		await expect
			.poll(async () => {
				const d = await bjorn(page);
				const assets = d.assets as Array<{ customValues: Record<string, string> }>;
				return [assets.map((a) => a.customValues.health), d.momentum];
			})
			.toEqual([['0', '2'], 1]);
	});

	test('Companion Endure Harm heals the companion, not the character', async ({ page }) => {
		await loadDice(page);
		await openHome(page);
		await openMove(page, 'companion-endure-harm');
		await expect(page.locator(`${DIALOG} [data-tour="move-choose"]`)).toContainText('Ash');
		// A strong hit: action die 6, challenge dice 1 and 1.
		await queueDice(page, [6, 1, 1]);
		await page.locator(`${DIALOG} [data-tour="move-roll"]`).click();
		const heal = page
			.locator('.log-entry')
			.first()
			.locator('a.cmd-link[data-cmd="/companion.health++"]');
		await expect(heal).toBeVisible({ timeout: 8_000 });
		await heal.click();
		await expect(page.locator('.cb-status')).toHaveText('Ash: Health 1 → 2');
		// The first companion, Ash, is chosen: Bran is untouched.
		await expect.poll(() => healths(page)).toEqual([['2', '2'], 3]);
	});

	test('Endure Harm at 0 health dims Shake it off, its links inert; Embrace the pain stays', async ({
		page,
	}) => {
		await loadDice(page);
		await openHome(page);
		const bar = page.locator('.cb-input');
		await bar.fill('/health=0');
		await bar.press('Enter');
		await expect(page.locator('.cb-status')).toHaveText('Health 3 → 0');

		await openMove(page, 'endure-harm');
		// The dialog's preview dims it for the character as they are.
		await expect(page.locator(`${DIALOG} .md-outcome-text .if-unmet`)).toContainText(
			'Shake it off',
		);
		await page
			.locator(`${DIALOG} .md-stat-row-btn`, {
				has: page.locator('.md-sname', { hasText: /^iron$/ }),
			})
			.click();
		// A strong hit: 6 + iron against 1 and 1.
		await queueDice(page, [6, 1, 1]);
		await page.locator(`${DIALOG} [data-tour="move-roll"]`).click();
		const entry = page.locator('.log-entry', { hasText: 'Bjorn endures harm using Iron' });
		await expect(entry).toHaveCount(1, { timeout: 8_000 });

		// In the log, checked at the roll: dimmed, the reason with it.
		const unmet = entry.locator('.if-unmet');
		await expect(unmet).toHaveCount(1);
		await expect(unmet).toContainText('Shake it off');
		await expect(unmet).toHaveAttribute('data-unmet', /Health/);
		// Its +1 health does nothing, even clicked straight on.
		await page.keyboard.press('Escape');
		await unmet.locator('a.cmd-link[data-cmd="/health++"]').dispatchEvent('click');
		await expect(page.locator('.log-entry', { hasText: 'Health: 0 → 1' })).toHaveCount(0);
		await expect.poll(async () => (await bjorn(page)).health, { timeout: 8_000 }).toBe(0);
		// Embrace the pain isn't conditional: its link works.
		const embrace = entry.locator('a.cmd-link[data-cmd="/momentum++"]').last();
		await expect(embrace.locator('xpath=ancestor::*[contains(@class,"if-unmet")]')).toHaveCount(0);
		await embrace.click();
		await expect(page.locator('.cb-status')).toHaveText('Momentum 2 → 3');
	});

	test('Endure Harm on a miss: the 0-health sentence dims above 0; at 0, a marked debility’s link dims', async ({
		page,
	}) => {
		await loadDice(page);
		await openHome(page);
		const bar = page.locator('.cb-input');
		const missEntries = page.locator('.log-entry', { hasText: 'Bjorn endures harm using Iron' });
		/** Endure Harm, rolled with iron: a miss (1 against 9 and 9). */
		const endureMiss = async () => {
			await openMove(page, 'endure-harm');
			await page
				.locator(`${DIALOG} .md-stat-row-btn`, {
					has: page.locator('.md-sname', { hasText: /^iron$/ }),
				})
				.click();
			await queueDice(page, [1, 9, 9]);
			await page.locator(`${DIALOG} [data-tour="move-roll"]`).click();
			await page.keyboard.press('Escape');
		};

		// Health 3: "If you are at 0 health, …" doesn't apply. Dimmed, its
		// links inert; within a sentence, so no reason after it.
		await endureMiss();
		await expect(missEntries).toHaveCount(1, { timeout: 8_000 });
		const first = missEntries.first().locator('.if-unmet');
		await expect(first).toHaveCount(1);
		await expect(first).toContainText('If you are at 0 health');
		await expect(first).not.toHaveClass(/if-line/);

		// Health 0 and wounded: the sentence applies; wounded's link is dimmed
		// (already marked), maimed's isn't.
		for (const cmd of ['/health=0', '/wounded++']) {
			await bar.fill(cmd);
			await bar.press('Enter');
		}
		await expect(page.locator('.cb-status')).toHaveText('Wounded: Cleared → Marked');
		await endureMiss();
		await expect(missEntries).toHaveCount(2, { timeout: 8_000 });
		const second = missEntries.first();
		await expect(second.locator('.if-unmet')).toHaveCount(1);
		await expect(second.locator('.if-unmet a.cmd-link[data-cmd="/wounded++"]')).toHaveCount(1);
		await expect(second.locator('.if-unmet a.cmd-link[data-cmd="/maimed++"]')).toHaveCount(0);
		await expect(second.locator('a.cmd-link[data-cmd="/maimed++"]')).toHaveCount(1);
	});

	test('Sojourn: a Clear a … debility link dims when the debility isn’t marked', async ({
		page,
	}) => {
		await loadDice(page);
		await openHome(page);
		const bar = page.locator('.cb-input');
		await bar.fill('/shaken++');
		await bar.press('Enter');
		await expect(page.locator('.cb-status')).toHaveText('Shaken: Cleared → Marked');
		await openMove(page, 'sojourn');
		await queueDice(page, [6, 1, 2]);
		await page.locator(`${DIALOG} [data-tour="move-roll"]`).click();
		const entry = page
			.locator('.log-entry', { hasText: 'Bjorn spends time in community seeking assistance' })
			.first();
		await expect(entry.locator('.move-outcome')).toBeVisible({ timeout: 8_000 });
		// Not wounded or unprepared: those two dimmed; shaken, marked, live.
		await expect(entry.locator('.if-unmet a.cmd-link[data-cmd="/wounded--"]')).toHaveCount(1);
		await expect(entry.locator('.if-unmet a.cmd-link[data-cmd="/unprepared--"]')).toHaveCount(1);
		await expect(entry.locator('.if-unmet a.cmd-link[data-cmd="/shaken--"]')).toHaveCount(0);
		// Each option's other link still works.
		await expect(entry.locator('.if-unmet a.cmd-link[data-cmd="/health++"]')).toHaveCount(0);
	});

	// One move from each of three categories, each rolled with a stat other
	// than the first one offered.
	for (const [move, stat, title] of [
		['face-danger', 'shadow', 'Bjorn faces danger using Shadow'],
		['heal', 'iron', 'Bjorn heals using Iron'],
		['endure-harm', 'iron', 'Bjorn endures harm using Iron'],
	] as const) {
		test(`${move} saves the stat chosen with the roll`, async ({ page }) => {
			await loadDice(page);
			await openHome(page);
			await openMove(page, move);
			await page
				.locator(`${DIALOG} .md-stat-row-btn`, {
					has: page.locator('.md-sname', { hasText: new RegExp(`^${stat}$`) }),
				})
				.click();
			// A strong hit (action die 6, challenge dice 1 and 1): no burn offer.
			await queueDice(page, [6, 1, 1]);
			await page.locator(`${DIALOG} [data-tour="move-roll"]`).click();
			const entry = page.locator('.log-entry', { hasText: title });
			await expect(entry).toHaveCount(1, { timeout: 8_000 });
			await expect(entry.locator('.roll-line')).toContainText(`${stat}[`);
			const id = await entry.getAttribute('data-entry-id');
			// As the server saved it, so a burn later builds its outcome the same.
			await expect
				.poll(() =>
					page.evaluate(async (id) => {
						const list = (await fetch('/api/session/log?limit=20', {
							credentials: 'include',
						}).then((r) => r.json())) as Array<{ id: string; roll?: { stat?: string } }>;
						return list.find((e) => e.id === id)?.roll?.stat;
					}, id),
				)
				.toBe(stat);
			// The 1s are a match: a positive twist, its Ask the Oracle a link
			// that opens the oracles.
			// Health 3: no option is dimmed.
			await expect(entry.locator('.if-unmet')).toHaveCount(0);
			const ask = entry.locator('.roll-match-note a.cmd-link[data-cmd="/move ask-the-oracle"]');
			await expect(ask).toHaveText('Ask the Oracle');
			await page.keyboard.press('Escape');
			await ask.click();
			await expect(page.locator('.oracles-dialog')).toBeVisible({ timeout: 5_000 });
		});
	}
});
