// @ts-check
/**
 * What the change pipeline's rules look like from outside the web app
 * (docs/change-rules.md, docs/extensions.md → Rules): the built-in rules'
 * shapes, the names a roll rule reads, and the check that no chain of rules'
 * changes runs in a circle.
 *
 * Plain JavaScript with JSDoc types so the build-time content checker
 * (scripts/gen-extensions-manifest.mjs) can import it from source; the web
 * app gets it through `@ironledger/shared`.
 */

/**
 * A rule as the cycle check sees it: the changes it looks at (by value key;
 * absent, any) and the keys its own changes write.
 * @typedef {{ id: string, owners?: readonly string[], keys?: readonly string[], writes?: readonly string[] }} RuleShape
 */

/**
 * The built-in rules (apps/web/src/lib/changes/rules.ts, CORE_RULES), in the
 * order they run. A unit test keeps the two in step; the build checks a
 * content pack's rules against these for cycles, and `supersedesRules` may
 * name them.
 * @type {readonly RuleShape[]}
 */
export const CORE_RULE_SHAPES = [
  { id: 'hidden-fields', owners: ['character'] },
  {
    id: 'debility-caps-momentum',
    owners: ['character'],
    keys: [
      'wounded',
      'shaken',
      'unprepared',
      'encumbered',
      'maimed',
      'corrupted',
      'cursed',
      'tormented',
    ],
    writes: ['momentum'],
  },
  {
    id: 'resource-floors',
    owners: ['character'],
    keys: ['health', 'spirit', 'momentum', 'supply'],
  },
  { id: 'fight-ends', owners: ['foe'], keys: ['vanquished'], writes: ['initiative'] },
  { id: 'site-nature', owners: ['site'], keys: ['theme', 'domain'] },
  { id: 'forsaken-vow', owners: ['vow'], keys: ['status'] },
  { id: 'companion-health-overflow', owners: ['asset'], keys: ['health'] },
];

/**
 * The names a roll rule's `if` reads of the roll itself, each true or false:
 * its outcome, a match, which kind of roll it was.
 */
export const ROLL_NAMES = ['strong', 'weak', 'miss', 'hit', 'match', 'action', 'progress'];

/** The owners a change rule can look at. */
export const RULE_OWNERS = ['character', 'foe', 'journey', 'site', 'scene', 'vow', 'asset'];

/**
 * A cycle among rules' changes, as the rule ids around it, or null. A rule's
 * changes reach every rule that looks at a key it writes (one that looks at
 * any key, too). An offer isn't a change: a cycle through one waits on a
 * person, so it can't spin.
 * @param {readonly RuleShape[]} rules
 * @returns {string[] | null}
 */
export function ruleCycle(rules) {
  /** @param {RuleShape} r */
  const next = (r) =>
    rules.filter((s) => (r.writes ?? []).some((k) => !s.keys || s.keys.includes(k)));
  /** @type {Map<string, 'open' | 'done'>} */
  const state = new Map();
  /** @type {string[]} */
  const path = [];
  /**
   * @param {RuleShape} r
   * @returns {string[] | null}
   */
  const visit = (r) => {
    if (state.get(r.id) === 'done') return null;
    if (state.get(r.id) === 'open') return [...path.slice(path.indexOf(r.id)), r.id];
    state.set(r.id, 'open');
    path.push(r.id);
    for (const s of next(r)) {
      const found = visit(s);
      if (found) return found;
    }
    path.pop();
    state.set(r.id, 'done');
    return null;
  };
  for (const r of rules) {
    const found = visit(r);
    if (found) return found;
  }
  return null;
}
