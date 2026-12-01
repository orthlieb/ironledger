/**
 * pack-rules.spec.ts — a content pack's rules (docs/extensions.md → Rules),
 * end to end: from extension.json through the manifest and the API to the
 * change pipeline and the rolls.
 *
 *   - Roll rules that do: YRT's escalating harm and defense, on every miss
 *     against a foe that escalates, raise it by themselves, up to its cap.
 *   - A roll rule that offers: YRT's, a strong hit on Endure Harm against
 *     such a foe offers −1 harm (shake one loose), while harm is above 1.
 *   - A roll rule that offers: the sample pack's, a strong hit with a match
 *     offers Ask the Oracle.
 *   - A change rule that does: the sample pack's, momentum reaching 10
 *     raises Resolve, logged with the rule's title as its reason.
 */
import { test, expect, type Page } from '@playwright/test';
import {
	getTestToken,
	resetAll,
	resetExpansions,
	seedCharacter,
	seedFoeEncounter,
	setExpansions,
} from './helpers/reset';
import { settleHome } from './helpers/home';
import { loadDice, queueDice } from './helpers/dice';

const CHAR_AREA = '.home-area--characters';
const DIALOG = '.moves-dialog';

async function openHome(page: Page) {
	await page.goto('/home');
	await expect(page.locator(`${CHAR_AREA} .ca-tabs`)).toBeVisible({ timeout: 12_000 });
	await settleHome(page);
}

test.describe('A content pack’s rules', () => {
	test.afterAll(async () => {
		await resetExpansions();
	});

	test('YRT’s escalating harm: a miss against an Amber-touched foe raises its harm', async ({
		page,
	}) => {
		const tok = await getTestToken();
		await resetAll(tok);
		await setExpansions({ yrt: true }, tok);
		await seedCharacter('Bjorn', tok, { supply: 3 });
		await seedFoeEncounter({ name: 'Sea Hare', foeId: 'yrt/necrotic-sea-hare' }, tok);
		await loadDice(page);
		await openHome(page);

		// Its card says it escalates, the rule in a tooltip; it has no defense to.
		const foes = page.locator('.home-area--foes');
		// Its Harm badge is the cue ("↑"), the rule its tooltip: no pill of its own.
		const badge = foes.locator('[data-escalation="harm"]');
		await expect(badge).toHaveText('Harm: 1 ↑');
		await badge.hover();
		await expect(page.locator('.js-tooltip')).toContainText('rises by 1 on every miss, by itself');
		await expect(foes.locator('[data-defense-mark]')).toHaveCount(0);

		const bar = page.locator('.cb-input');
		await bar.fill('/move make-camp');
		await bar.press('Enter');
		await expect(page.locator(DIALOG)).toBeVisible({ timeout: 5_000 });
		// A miss: action die 1 + supply 3 = 4 against 9 and 9.
		await queueDice(page, [1, 9, 9]);
		await page.locator(`${DIALOG} [data-tour="move-roll"]`).click();

		// Every miss raises it, by itself: the rule's title as the reason.
		await expect(page.locator('.log-entry', { hasText: 'Sea Hare — Harm' }).first()).toContainText(
			'Harm: 1 → 2 (Escalating Harm)',
			{ timeout: 8_000 },
		);
		await expect(
			foes.locator('.fa-escalate-row', { hasText: 'Harm' }).locator('.fa-harm-val'),
		).toHaveText('2');
		// The Sea Hare's defense doesn't escalate.
		await expect(page.locator('.log-entry', { hasText: 'Sea Hare — Defense' })).toHaveCount(0);

		// Endure Harm against it now deals its harm as it stands (2), not its
		// rank's (Troublesome: 1).
		await page.keyboard.press('Escape');
		await bar.fill('/move endure-harm');
		await bar.press('Enter');
		await expect(page.locator(`${DIALOG} .md-harm-val`)).toHaveText('2', { timeout: 5_000 });

		/** Endure Harm, rolled with iron: a strong hit (6 against 1 and 1). */
		const endureStrong = async () => {
			await page
				.locator(`${DIALOG} .md-stat-row-btn`, {
					has: page.locator('.md-sname', { hasText: /^iron$/ }),
				})
				.click();
			await queueDice(page, [6, 1, 1]);
			await page.locator(`${DIALOG} [data-tour="move-roll"]`).click();
		};
		const endured = page.locator('.log-entry', { hasText: 'Bjorn endures harm using Iron' });
		const loose = page.locator('.log-entry', { hasText: 'you shake one loose' });

		// A strong hit as you Endure Harm: you may shake one loose (one of the
		// swarm removed), −1 harm offered.
		await endureStrong();
		await expect(loose).toHaveCount(1, { timeout: 8_000 });
		await loose.first().locator('a.cmd-link[data-cmd="/foe.harm--"]').click();
		await expect(page.locator('.cb-status')).toHaveText('Sea Hare: Harm 2 → 1');

		// At 1, its least, a strong hit offers nothing more.
		await page.keyboard.press('Escape');
		await bar.fill('/move endure-harm');
		await bar.press('Enter');
		await endureStrong();
		await expect(endured).toHaveCount(2, { timeout: 8_000 });
		await expect(loose).toHaveCount(1);
	});

	test('YRT’s escalating defense: a miss raises its defense, and a mark is a tick less', async ({
		page,
	}) => {
		const tok = await getTestToken();
		await resetAll(tok);
		await setExpansions({ yrt: true }, tok);
		await seedCharacter('Bjorn', tok, { supply: 3 });
		// Seeded Dangerous: 8 ticks a mark, its defense up to 7.
		await seedFoeEncounter({ name: 'Tomb Walker', foeId: 'yrt/tomb-walker' }, tok);
		await loadDice(page);
		await openHome(page);

		const bar = page.locator('.cb-input');
		/** Make Camp rolled with these dice: supply 3 + the action die. */
		async function makeCamp(dice: number[]) {
			await page.keyboard.press('Escape');
			await bar.fill('/move make-camp');
			await bar.press('Enter');
			await expect(page.locator(DIALOG)).toBeVisible({ timeout: 5_000 });
			await queueDice(page, dice);
			await page.locator(`${DIALOG} [data-tour="move-roll"]`).click();
		}
		await makeCamp([1, 9, 9]);

		// Its Progress badge says it escalates (the shield), the rule its tooltip;
		// it has no harm to.
		const foes = page.locator('.home-area--foes');
		const shield = foes.locator('[data-defense-mark]');
		await expect(shield).toHaveCount(1);
		await shield.hover();
		await expect(page.locator('.js-tooltip')).toContainText('Its defense starts at 0');
		await expect(foes.locator('[data-escalation="harm"]')).toHaveCount(0);

		// Every miss raises it, by itself: no link to click, the rule's title
		// as the reason.
		const raised = page.locator('.log-entry', { hasText: 'Tomb Walker — Defense' }).first();
		await expect(raised).toContainText('Defense: 0 → 1 (Escalating Defense)', { timeout: 8_000 });
		// Its harm doesn't escalate: no offer for it.
		await expect(page.locator('.log-entry', { hasText: 'Escalating Harm' })).toHaveCount(0);
		await expect(
			foes.locator('.fa-escalate-row', { hasText: 'Defense' }).locator('.fa-harm-val'),
		).toHaveText('1');

		// A second miss: 2.
		await makeCamp([1, 9, 9]);
		await expect(
			page.locator('.log-entry', { hasText: 'Tomb Walker — Defense' }).first(),
		).toContainText('Defense: 1 → 2 (Escalating Defense)', { timeout: 8_000 });
		// A hit leaves it.
		await makeCamp([6, 1, 1]);
		await expect(page.locator('.log-entry', { hasText: 'Strong Hit' }).first()).toBeVisible({
			timeout: 8_000,
		});
		await expect(page.locator('.log-entry', { hasText: 'Tomb Walker — Defense' })).toHaveCount(2);

		// At its cap (Dangerous: 7) a miss leaves it, and logs nothing.
		await page.keyboard.press('Escape');
		await bar.fill('/foe.defense=7');
		await bar.press('Enter');
		await expect(page.locator('.cb-status')).toHaveText('Tomb Walker: Defense 2 → 7');
		await expect(page.locator('.log-entry', { hasText: 'Tomb Walker — Defense' })).toHaveCount(3);
		const entries = await page.locator('.log-entry').count();
		await makeCamp([1, 9, 9]);
		// The roll's entry, and no other.
		await expect(page.locator('.log-entry')).toHaveCount(entries + 1, { timeout: 8_000 });
		await expect(page.locator('.log-entry', { hasText: 'Tomb Walker — Defense' })).toHaveCount(3);
		await expect(
			foes.locator('.fa-escalate-row', { hasText: 'Defense' }).locator('.fa-harm-val'),
		).toHaveText('7');
		await bar.fill('/foe.defense=2');
		await bar.press('Enter');
		await page.keyboard.press('Escape');

		// A mark of progress is now 6 ticks, not 8: typed, and on the card.
		await bar.fill('/foe.progress++');
		await bar.press('Enter');
		await expect(page.locator('.cb-status')).toHaveText(
			'Tomb Walker: Progress 0 boxes → 1 box, 2 ticks',
		);
		await expect(foes.locator('.fa-badge--defense-progress')).toHaveText('Progress: 6 ↓');
	});

	test('the sample pack’s: a strong hit with a match offers Ask the Oracle', async ({ page }) => {
		const tok = await getTestToken();
		await resetAll(tok);
		await setExpansions({ sample: true }, tok);
		await seedCharacter('Kael', tok, { supply: 3 });
		await loadDice(page);
		await openHome(page);

		const bar = page.locator('.cb-input');
		await bar.fill('/move make-camp');
		await bar.press('Enter');
		await expect(page.locator(DIALOG)).toBeVisible({ timeout: 5_000 });
		// A strong hit with a match: 6 + supply 3 = 9 against 2 and 2.
		await queueDice(page, [6, 2, 2]);
		await page.locator(`${DIALOG} [data-tour="move-roll"]`).click();
		const offer = page.locator('.log-entry', { hasText: 'A positive twist' }).first();
		await expect(offer).toContainText('Something unexpected and good', { timeout: 8_000 });
		await expect(offer.locator('a.cmd-link[data-cmd="/move ask-the-oracle"]')).toBeVisible();
	});

	test('the sample pack’s: momentum reaching 10 raises Resolve, logged with the rule’s title', async ({
		page,
	}) => {
		const tok = await getTestToken();
		await resetAll(tok);
		await setExpansions({ sample: true }, tok);
		await seedCharacter('Kael', tok, { momentum: 9, fields: { sampleResolve: '2' } });
		await openHome(page);

		await page.locator(`${CHAR_AREA} button[aria-label="Increase Momentum"]`).click();
		await expect(page.locator('.log-entry', { hasText: 'Kael — Momentum' }).first()).toContainText(
			'Momentum: 9 → 10 (+1)',
		);
		await expect(page.locator('.log-entry', { hasText: 'Kael — Resolve' }).first()).toContainText(
			'Resolve: 2 → 3 (Full momentum)',
		);
		// Its `if` was already true: up again from 9, no second raise.
	});
});
