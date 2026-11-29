// =============================================================================
// Iron Ledger — the end of a fight (pure; fight.svelte.ts runs it on the stores)
//
// A fight is over when every foe in it is vanquished, and initiative ends with
// it: no one holds it out of a fight, and the next one starts with Enter the
// Fray. Initiative is stored per character (`data.initiative`: 0 none,
// 1 the character, 2 the foe).
// =============================================================================

/** The sheet's words for initiative, by its stored number. */
export const INITIATIVE_LABELS = ['None', 'Character', 'Foe'] as const;

export interface FightCharacter {
	id: string;
	data: { initiative?: number };
}

export interface InitiativeEnded<C extends FightCharacter = FightCharacter> {
	character: C;
	/** What it had: 1 the character, 2 the foe. */
	was: number;
}

/** After a foe is vanquished: if no foe is left in the fight (every one
 *  vanquished), every character's initiative goes back to none. Changes
 *  `characters` in place and returns those it changed, with what they had. */
export function endFight<C extends FightCharacter>(
	foes: readonly { vanquished: boolean }[],
	characters: readonly C[],
): InitiativeEnded<C>[] {
	if (foes.some((f) => !f.vanquished)) return [];
	const ended: InitiativeEnded<C>[] = [];
	for (const character of characters) {
		const was = Number(character.data.initiative) || 0;
		if (!was) continue;
		character.data.initiative = 0;
		ended.push({ character, was });
	}
	return ended;
}

/** The log line for one character's initiative ending with the fight. */
export function initiativeEndedHtml(was: number): string {
	const label = INITIATIVE_LABELS[was] ?? String(was);
	return `<div>Initiative: ${label} → <strong>None</strong> (the fight is over)</div>`;
}
