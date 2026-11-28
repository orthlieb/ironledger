/**
 * The Moves dialog's roll formula pieces (the footer's "d6 + edge[2] vs d10 &
 * d10"): inline die icons, tinted with the text (currentColor), and the adds
 * term.
 */
import diceD6RawSvg from '#icons/dice-d6-light.svg?raw';
import diceD10RawSvg from '#icons/dice-d10-light.svg?raw';

export const D6 = diceD6RawSvg.replace('<svg ', '<svg fill="currentColor" class="rs-die" ');
export const D10 = diceD10RawSvg.replace('<svg ', '<svg fill="currentColor" class="rs-die" ');

/** " + adds[+2]", or nothing for no adds. */
export function addsTerm(n: number): string {
	return n !== 0 ? ` + adds[${n >= 0 ? '+' : ''}${n}]` : '';
}
