// =============================================================================
// Iron Ledger — the end of a fight, on the stores (see fightCore.ts)
// =============================================================================

import { getEncounters } from '#lib/encounterStore.svelte.js';
import { flushCharacterToApi, getCharacters } from '#lib/characterStore.svelte.js';
import { appendLog } from '#lib/log.svelte.js';
import { endFight, initiativeEndedHtml } from '#lib/fightCore.js';

/** Call when a foe is vanquished (the Foes area's Status, `/foe.vanquished++`):
 *  if that was the last foe in the fight, every character's initiative ends,
 *  saved and logged as "Kael — Initiative / Character → None". Deleting a foe
 *  doesn't end the fight, so swapping one mid-fight keeps initiative. */
export function endFightIfOver(): void {
	const characters = getCharacters().map((c) => ({
		id: c.id,
		name: ((c.data as { name?: string }).name ?? '').trim() || c.name || 'Unnamed',
		data: c.data as { initiative?: number },
	}));
	for (const { character, was } of endFight(getEncounters(), characters)) {
		flushCharacterToApi(character.id);
		appendLog(`${character.name} — Initiative`, initiativeEndedHtml(was));
	}
}
