// =============================================================================
// Iron Ledger — the markdown DSL for moves, assets and oracles
//
// Authors write markdown. A link's target is a command
// (docs/command-language.md → Log links): `[take +1 momentum](/momentum++)`
// renders as a command link, which the log binds to its entry and runs on a
// click (#lib/commands/links.ts). `[text]{.class}` tags a span (e.g.
// `.log-only`), and `[text]{if="health > 0"}` makes one a condition: checked
// against the character when a move is rolled (markUnmetConditions), it's
// dimmed, its links inert, when it isn't met. Oracle values also take
// `[label](roll:…)` blanks, filled by rolling another oracle (below); those
// aren't links.
//
// The old link schemes (`resource:`, `progress:`, `move:`, …) are gone: the
// content linter rejects them, and an old one renders as its plain text.
// =============================================================================

import { escHtml, renderNote, renderInline } from './markdown.js';
import { commandLinkHtml } from './commands/links.js';

export interface DslRef {
	scheme: string;
	path: string;
	args: Record<string, string>;
}

/** Parse a `roll:` href `roll:path?a=1&b=+2` → `{ scheme, path, args }`.
 *  Lenient: no percent-decoding, `+` kept literal. */
export function parseDslHref(href: string): DslRef {
	const colon = href.indexOf(':');
	const scheme = colon < 0 ? href : href.slice(0, colon);
	let rest = colon < 0 ? '' : href.slice(colon + 1);
	let query = '';
	const q = rest.indexOf('?');
	if (q >= 0) {
		query = rest.slice(q + 1);
		rest = rest.slice(0, q);
	}
	const args: Record<string, string> = {};
	if (query) {
		for (const pair of query.split('&')) {
			const eq = pair.indexOf('=');
			if (eq < 0) args[pair] = '';
			else args[pair.slice(0, eq)] = pair.slice(eq + 1); // no decode — `+` literal
		}
	}
	return { scheme, path: rest, args };
}

const esc = (s: string): string =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A link's HTML: a command link for a `/command` target; null for anything
 *  else (a `roll:` blank, an old scheme), which stays as written. */
export function dslLink(label: string, href: string): string | null {
	return href.startsWith('/') ? commandLinkHtml(esc(label), href.trim()) : null;
}

// Placeholder sentinels (private-use chars) survive renderNote's escaping +
// inline pass untouched — so we protect resolved HTML, format, then restore.
const P0 = '';
const P1 = '';
// Label forbids `[` too, so an OUTER `[…]{.class}` span's bracket can't be
// swallowed into a link label when the span wraps a `[label](href)` link.
const LINK = /\[([^[\]]+)\]\(([^)]+)\)/g; // [label](href)
// [text]{.class}, [text]{if="cond"}. Innermost first: a span's text holds no
// bracket, so one inside another (a condition in a log-only list, a debility
// link's condition in a conditional sentence) is resolved before the one
// round it, pass by pass.
const SPAN = /\[([^[\]]+)\]\{(?:\.([\w-]+)|if="([^"]+)")\}/g;
/** Display-context spans an author may tag: `log-only` (log entries only),
 *  `dialog-only` (the move/asset dialog only). Keep in sync with lint-dsl.mjs. */
const SPAN_CLASSES = new Set(['log-only', 'dialog-only']);

/** Shared core for the rich renderers: resolve DSL action links + `{.class}`
 *  spans behind sentinels, apply the given leaf formatter (block or inline),
 *  then restore the protected HTML. */
function renderRichWith(md: string | undefined, format: (s: string) => string): string {
	if (!md) return '';
	const stash: string[] = [];
	const protect = (html: string): string => `${P0}${stash.push(html) - 1}${P1}`;
	let s = md.replace(LINK, (m, label: string, href: string) => {
		const html = dslLink(label, href);
		return html == null ? m : protect(html);
	});
	// A span's text gets its own markdown: **bold** within a line; across
	// lines (a list of choices, Make Camp's on a weak hit), a block of its
	// own, set apart from the paragraph it was written in below.
	const blocks: string[] = [];
	const span = (
		m: string,
		text: string,
		cls: string | undefined,
		cond: string | undefined,
		at: number,
		all: string,
	): string => {
		if (cls && !SPAN_CLASSES.has(cls)) return m;
		// A condition span that's a whole line (a list item's text, or a line
		// of its own) is an option: its reason shows after it when unmet. One
		// within a sentence is only dimmed (app.css).
		const line =
			/(^|\n)[ \t]*(?:[-*][ \t]+)?$/.test(all.slice(0, at)) &&
			/^[ \t]*(\n|$)/.test(all.slice(at + m.length));
		const attrs = cond
			? `class="${line ? 'if if-line' : 'if'}" data-if="${escHtml(cond)}"`
			: `class="${cls}"`;
		if (!text.includes('\n')) return protect(`<span ${attrs}>${renderInline(text)}</span>`);
		const mark = protect(`<div ${attrs}>${renderNote(text.trim())}</div>`);
		blocks.push(mark);
		return mark;
	};
	for (let i = 0; i < 20; i++) {
		const next = s.replace(SPAN, span);
		if (next === s) break;
		s = next;
	}
	let out = format(s);
	// A block can't sit in a <p> (the browser would close the paragraph at
	// it, leaving an empty one after): split the paragraph round it, and drop
	// the empty ones that leaves.
	for (const mark of blocks) {
		out = out.replace(
			new RegExp(`<p>((?:(?!</p>)[\\s\\S])*?)${mark}((?:(?!</p>)[\\s\\S])*?)</p>`),
			(_m, before: string, after: string) => `<p>${before}</p>${mark}<p>${after}</p>`,
		);
	}
	if (blocks.length) out = out.replace(/<p><\/p>/g, '');
	// Restore protected HTML. Loop until stable: a `{.class}` span can wrap a
	// `[label](href)` link, so its stashed HTML embeds inner sentinels that only
	// surface once the outer span sentinel is replaced (String.replace is 1-pass).
	const restore = new RegExp(`${P0}(\\d+)${P1}`, 'g');
	for (let i = 0; i < 100 && out.includes(P0); i++) {
		out = out.replace(restore, (_m, n: string) => stash[Number(n)]);
	}
	return out;
}

/** Render markdown+DSL text (moves, oracles, assets) to HTML: resolve DSL action
 *  links + `{.class}` spans, then apply renderNote formatting (bold, lists,
 *  paragraphs). Interactive link HTML is protected behind sentinels so
 *  renderNote never escapes it. Use for block contexts (log entries, dialogs). */
export function renderRich(md: string | undefined): string {
	return renderRichWith(md, renderNote);
}

/** Inline variant of `renderRich`: same DSL action links + `{.class}` spans,
 *  but only inline formatting (bold/italic) with NO block wrapping — for
 *  single-line contexts like oracle table cells and roll results. */
export function renderRichInline(md: string | undefined): string {
	return renderRichWith(md, renderInline);
}

// =============================================================================
// Oracle `roll:` templates — a value blank filled by rolling another oracle.
//
// `[label](roll:key?rollFrom=1&rollTo=3)` / `roll:self?times=2`. `self` = the
// current oracle (the Roll Twice mechanic). Kept here with the rest of the DSL
// and injected with a `rollFn`, so it stays pure/testable out of the runes-based
// oracle store.
// =============================================================================

/** Roll one oracle by key at a recursion depth → its d100 roll + text value. */
export type RollFn = (key: string, depth: number) => { roll: number; value: string };

/** Global matcher for `[label](roll:spec)` — use with `.replace` only (stateful). */
export const ROLL_DSL = /\[([^\]]+)\]\(roll:([^)]+)\)/g;

/** True when a value carries a `[label](roll:…)` blank. */
export const hasRollTemplate = (s: string): boolean => /\]\(roll:/.test(s);

/** Parse a scheme-stripped `roll:` spec (`key?rollFrom=1&rollTo=3`) into a
 *  concrete roll: target oracle, count, the dossier line style, and an optional
 *  count-note for a rolled range. `times=n` = fixed; `rollFrom`/`rollTo` = range. */
export function parseRollSpec(
	spec: string,
	currentKey: string,
): { refKey: string; count: number; dash: boolean; isSelf: boolean; note: string } {
	const { path: key, args } = parseDslHref('roll:' + spec);
	const isSelf = key === 'self';
	const refKey = isSelf ? currentKey : key;
	let count = 1;
	let isRange = false;
	let note = '';
	if (args.times != null) {
		count = parseInt(args.times, 10) || 1;
	} else if (args.rollFrom != null || args.rollTo != null) {
		const lo = parseInt(String(args.rollFrom ?? args.rollTo), 10);
		const hi = parseInt(String(args.rollTo ?? args.rollFrom), 10);
		count = lo + Math.floor(Math.random() * (hi - lo + 1));
		if (lo !== hi) {
			isRange = true;
			note = `${lo === 1 ? `d${hi}` : `${lo}–${hi}`} → ${count}`;
		}
	}
	return { refKey, count, dash: isSelf || count > 1 || isRange, isSelf, note };
}

/** The "×n" badge for a roll: DSL pill, from its query args (empty for count 1). */
export function pillBadge(spec: string): string {
	const { args } = parseDslHref('roll:' + spec);
	if (args.times != null && Number(args.times) > 1) return args.times;
	if (args.rollFrom != null || args.rollTo != null) {
		const lo = args.rollFrom ?? args.rollTo;
		const hi = args.rollTo ?? args.rollFrom;
		return lo === hi ? String(lo) : `${lo}–${hi}`;
	}
	return '';
}

/** Render `[label](roll:…)` blanks as styled pills for the reference table — the
 *  authored label plus an optional "×n" badge. */
export function linkifyTemplate(s: string): string {
	return s.replace(ROLL_DSL, (_m, label: string, spec: string) => {
		const pill = `<span class="oracle-ref">${label}</span>`;
		const badge = pillBadge(spec);
		return badge ? `${pill}<span class="oracle-ref-rep">×${badge}</span>` : pill;
	});
}

/** Fill `[label](roll:…)` blanks by rolling the referenced oracle(s) via `rollFn`.
 *  `self` resolves to `currentKey` (both results occur — no dedupe, the Roll Twice
 *  mechanic); named refs dedupe repeats (distinct picks). Recursion is
 *  depth-guarded (≥5 stops). Returns the composed string + per-roll log lines. */
export function fillTemplate(
	template: string,
	currentKey: string,
	rollFn: RollFn,
	depth: number,
): { filled: string; lines: string[] } {
	const lines: string[] = [];
	const rollRef = (
		refKey: string,
		label: string,
		count: number,
		dash: boolean,
		isSelf: boolean,
	) => {
		const vals: string[] = [];
		for (let i = 0; i < count && depth < 5; i++) {
			const sub = rollFn(refKey, depth + 1);
			const v = sub.value || `[${refKey}]`;
			if (!isSelf && vals.includes(v)) continue; // dedupe named refs only
			vals.push(v);
			lines.push(
				dash
					? `<div class="roll-line">— <strong>${v}</strong> (d100 → ${sub.roll})</div>`
					: `<div class="roll-line">${label}: <strong>${v}</strong> (d100 → ${sub.roll})</div>`,
			);
		}
		return vals.join(', ');
	};

	const filled = template.replace(ROLL_DSL, (_m, label: string, spec: string) => {
		const { refKey, count, dash, isSelf, note } = parseRollSpec(spec, currentKey);
		if (note) lines.push(`<div class="roll-line">${label}: (${note})</div>`);
		return rollRef(refKey, label, count, dash, isSelf);
	});
	return { filled, lines };
}

/** A condition span's opening tag as renderRich writes it. */
const IF_OPEN = /<(span|div) class="(if(?: if-line)?)" data-if="([^"]*)">/g;

/** An attribute's text, its escapes undone. */
function unescAttr(s: string): string {
	return s
		.replace(/&quot;/g, '"')
		.replace(/&gt;/g, '>')
		.replace(/&lt;/g, '<')
		.replace(/&amp;/g, '&');
}

/**
 * Each condition span (`[text]{if="health > 0"}`) whose condition fails,
 * marked: `unmet(condition)` says why it fails (a requirement's message,
 * "Requires Health > 0 (current: 0)"), or null when it holds. A failing span
 * gets `if-unmet` and the reason in `data-unmet`: dimmed, its links inert,
 * the reason shown after it when it's a whole line (`if-line`; app.css; the
 * log ignores a click in one). Nested spans are each checked.
 */
export function markUnmetConditions(
	html: string,
	unmet: (condition: string) => string | null,
): string {
	return html.replace(IF_OPEN, (m, tag: string, cls: string, cond: string) => {
		const why = unmet(unescAttr(cond));
		return why
			? `<${tag} class="${cls} if-unmet" data-if="${cond}" data-unmet="${escHtml(why)}">`
			: m;
	});
}
