// =============================================================================
// Settlement kit — 3/4-view pieces
//
// Oblique projection: depth runs up-and-right along `depthVec(d)`. Light
// comes from the upper left, so right-facing faces (side walls, right roof
// slopes, the right flank of a cylinder or cone) are shaded: they get the
// darker role colour in renderLayered() plus hatching `lines`.
//
// A `Design` (the "culture") is shared by every piece in a settlement so a
// village, town and city of one people look related. makeDesign() rolls it
// from a seed: sizes average several draws so they cluster around the
// middle, flags are weighted coin-flips, and a few rules tie them together.
// =============================================================================

import {
	archOpening,
	circle,
	clipSegment,
	crenellated,
	ell,
	lancet,
	polyBounds,
	rect,
	rng,
	seg,
} from './geom.js';
import { RING_TEXTURES } from './ringTextures.js';
import { place } from './render.js';

/** @typedef {import('./render.js').Part} Part */
/** @typedef {import('./render.js').Line} Line */
/** @typedef {import('./geom.js').Poly} Poly */
/** @typedef {import('./geom.js').Pt} Pt */
/** What a settlement or building stands on — set by the recipe, not the
 *  culture: nothing, a plane of a ground type (groundPlane()), or water (a
 *  lagoon). @typedef {'none' | 'dirt' | 'grass' | 'farmland' | 'sand' | 'rock' | 'snow' | 'ice' | 'marsh' | 'lava' | 'water'} Ground */
/** A wall's material — set by the recipe (or the settlement's size), not
 *  the culture. @typedef {'none' | 'stone' | 'palisade' | 'hedge' | 'bone' | 'earth' | 'reef' | 'fence'} WallType */

/** Bow of a line, -1 … 1: positive swoops inward (concave), negative bulges
 *  outward (convex), 0 is straight. @typedef {number} Bow */

/**
 * A culture's drawing style, shared by every piece in a settlement.
 * @typedef {object} Design
 * @property {number} pitch roof height ÷ house width
 * @property {number} depth house depth ÷ width
 * @property {number} gable share of houses with the gable to the front (0..1)
 * @property {number} concave how far roof edges sag inward (0 = straight)
 * @property {number} storeys chance a house has a second storey (0..1)
 * @property {'square' | 'arched' | 'slit' | 'round' | 'lancet'} window
 * @property {'arched' | 'square' | 'lancet'} door house / vernacular door
 *   shape — arched (default, round-headed Romanesque), square (plain
 *   lintel), lancet (pointed Gothic arch). Specialty structures (keep,
 *   cathedral, pavilion) keep their own thematic door style.
 * @property {boolean} manyDoors
 * @property {'none' | 'cone' | 'onion' | 'dome' | 'lancet' | 'crenel'} towerRoof the
 *   cap on a tower. `none` leaves the crenellated top bare (a roofless tower
 *   always gets one); `dome` culture replaces every pitched roof — gable
 *   houses and tower caps alike — with a stone half-sphere; `lancet` caps
 *   towers with a pointed (ogival) dome. `crenel` is the legacy spelling of
 *   `none` + `towerCrenel` (see upgradeDesign()).
 * @property {'square' | 'round'} steeple the shape of the landmark towers —
 *   church and cathedral towers, the clock tower, a village bell tower. Either
 *   takes the culture's cap and crenellated top.
 * @property {boolean} towerCrenel a crenellated top on towers: a short
 *   parapet ring corbelled out on its own 45° slope, with the cap (if any)
 *   sitting on it and the flag on whichever is uppermost.
 * @property {number} spire spire / cone height ÷ tower width
 * @property {number} taper tower walls lean in by this share of the radius
 * @property {number} perspective how strongly the receding faces of box-like
 *   buildings (houses, square towers, keep, cathedral, gates, stalls, tents)
 *   converge: 0 = parallel oblique, 0.5 default, 1 strong. Round pieces,
 *   walls and the pier stay parallel.
 * @property {number} towerCorbel 0..1: share of the tower's height occupied
 *   by the corbelled parapet, measured down from the top. 0 = no corbel
 *   (default, straight walls), 0.25 = upper quarter corbels out (Watabou
 *   look), 1 = the whole tower is the 45° slope. Orthogonal to towerRoof:
 *   any cap can sit on a corbelled body.
 * @property {boolean} flags
 * @property {number} flagLen
 * @property {number} flagFolds
 * @property {'banner' | 'pennant' | 'swallowtail'} [flagShape] rectangular
 *   banner, a tapered pennant that comes to a single point (default), or a
 *   split pennant with a swallowtail notch at the trailing end
 * @property {number} hatch hatch spacing (smaller = darker shade)
 * @property {number} wallH wall height factor
 * @property {boolean} merlons crenellated parapet on stone walls
 * @property {number} wallTowers towers around a city ring (towns get half)
 * @property {'tower' | 'twin' | 'jawbone'} gate gate tower, arch between two towers, or
 *   whale-jaw arch
 * @property {'timber' | 'round' | 'mound' | 'stilt'} houseForm framed houses, round huts,
 *   turf mounds, or huts on stilts
 * @property {number} stature building height factor (small folk < 1 < giants)
 * @property {number} scale building size factor; bigger means fewer of them
 * @property {number} variety 0..1: a mixed culture (a freeport) — the chance
 *   each house, free-standing tower and landmark rolls its own roof and tower
 *   styles instead of the culture's (see mixDesign() in layouts3d.js). 0 by
 *   default: every building in the culture's own style.
 * @property {number} flourish ornament: finials, eave knobs, ridge cresting, extra flags
 *   (0..1)
 * @property {boolean} masonry stone-built: stone courses on house walls, stone
 *   barns, no timber framing on a townhouse's ground floor
 * @property {boolean} texture draw textures — wall patterns, the line-work
 *   round ring walls, masonry courses, barn planks; off draws every wall in
 *   its flat material colour. On by default.
 * @property {number} longhouse share of timber dwellings that are Norse longhouses (0..1)
 * @property {number} huts share of timber dwellings that are round huts (0..1)
 * @property {number} industry share of town/city buildings that are warehouses or
 *   workshops
 * @property {boolean} church a full church (nave + bell tower) rather than a lone bell
 *   tower
 * @property {'none' | 'orb' | 'sun' | 'spike' | 'cross' | 'horns' | 'wheel' | 'claw' | 'trident' | 'skull' | 'flame' | 'droplet' | 'diamond' | 'hurricane' | 'oakleaf' | 'shuriken'} symbol
 *   finial atop temple towers
 * @property {'none' | 'city' | 'town' | 'all'} keep smallest settlement with a castle keep
 * @property {'none' | 'town' | 'all'} market smallest settlement with a market square
 * @property {'sharp' | 'round' | 'soft'} join line joins: mitred, rounded, or rounded +
 *   softened corners
 * @property {Bow} towerBow tower sides, -1 … 1: concave (> 0) swoops inward, flaring at
 *   the foot and narrowing as they rise (elven); convex (< 0) bulges outward
 * @property {Bow} wallBow walls, -1 … 1: concave (> 0) dips the tops between towers and
 *   flares the foot (elven); convex (< 0) crests the tops
 */

/** Default culture (Shift-click equivalent). @type {Design} */
export const DEFAULT_DESIGN = {
	pitch: 0.75,
	depth: 0.8,
	gable: 0.5,
	concave: 0,
	storeys: 0.3,
	window: 'square',
	door: 'arched',
	manyDoors: false,
	towerRoof: 'cone',
	spire: 2.2,
	taper: 0.04,
	towerCorbel: 0,
	towerCrenel: false,
	steeple: 'square',
	perspective: 0.5,
	flags: true,
	flagLen: 11,
	flagFolds: 3,
	flagShape: 'pennant',
	hatch: 1.4,
	wallH: 1,
	merlons: true,
	wallTowers: 4,
	gate: 'tower',
	industry: 0.2,
	church: true,
	symbol: 'orb',
	keep: 'city',
	market: 'town',
	houseForm: 'timber',
	stature: 1,
	scale: 1,
	variety: 0,
	flourish: 0,
	masonry: false,
	texture: true,
	longhouse: 0,
	huts: 0,
	join: 'soft',
	towerBow: 0,
	wallBow: 0,
};

/** Roll a culture. @param {number} seed @returns {Design} */
export function makeDesign(seed) {
	const r = rng(seed);
	const avg = () => (r() + r() + r()) / 3; // bell-ish: extremes are rare
	const pick = (/** @type {any[]} */ xs) => xs[Math.floor(r() * xs.length)];
	/** @type {Design} */
	const D = {
		pitch: 0.45 + avg() * 0.7,
		depth: 0.55 + avg() * 0.5,
		gable: r(),
		concave: r() < 0.45 ? 0 : 0.06 + avg() * 0.16,
		storeys: avg() * 0.8,
		window: pick(['square', 'arched', 'slit', 'round', 'lancet']),
		// Arched is the medieval baseline; square and lancet are the oddities.
		door: pick(['arched', 'arched', 'arched', 'square', 'lancet']),
		manyDoors: r() < 0.3,
		towerRoof: pick([
			'cone',
			'cone',
			'cone',
			'onion',
			'onion',
			'none',
			'none',
			'dome',
			'dome',
			'lancet',
			'lancet',
		]),
		spire: 1.3 + avg() * 1.7,
		taper: avg() * 0.14,
		// Most cultures (~70%) build straight walls (towerCorbel = 0). The
		// rest get a corbel occupying 10-35% of the tower's upper height.
		towerCorbel: r() < 0.7 ? 0 : 0.1 + avg() * 0.25,
		towerCrenel: false, // rolled below, after the draws they must not shift
		steeple: 'square',
		perspective: 0.5,
		flags: r() < 0.75,
		flagLen: 8 + avg() * 9,
		flagFolds: 2 + Math.floor(r() * 3),
		flagShape: pick(['pennant', 'pennant', 'pennant', 'banner', 'banner', 'swallowtail']),
		hatch: 1.25 + avg() * 0.45,
		wallH: 0.75 + avg() * 0.6,
		merlons: r() < 0.75,
		wallTowers: 2 + Math.floor(avg() * 5),
		gate: pick(['tower', 'tower', 'twin', 'twin', 'jawbone']),
		// The retired wall-shape roll, still drawn so older seeds keep their looks.
		industry: (r(), avg() * 0.45),
		church: r() < 0.85,
		symbol: pick([
			'none',
			'orb',
			'orb',
			'sun',
			'sun',
			'spike',
			'horns',
			'wheel',
			'claw',
			'trident',
			'skull',
			'flame',
			'droplet',
			'diamond',
			'hurricane',
			'oakleaf',
			'shuriken',
			'cross',
		]),
		keep: pick(['none', 'city', 'city', 'town', 'all']),
		market: pick(['none', 'town', 'town', 'all']),
		houseForm: pick(['timber', 'timber', 'timber', 'timber', 'round', 'round', 'mound', 'stilt']),
		stature: 0.8 + avg() * 0.4,
		scale: 0.85 + avg() * 0.35,
		flourish: avg(),
		variety: 0, // rolled below, after the draws it must not shift
		masonry: r() < 0.3,
		texture: true,
		longhouse: r() < 0.3 ? avg() : 0,
		huts: r() < 0.25 ? avg() * 0.6 : 0,
		join: r() < 0.15 ? 'sharp' : r() < 0.7 ? 'round' : 'soft',
		towerBow: r() < 0.6 ? 0 : (r() - 0.35) * 1.4,
		wallBow: 0,
	};
	// Linked rules, so a culture hangs together:
	// low-pitched builders fortify their towers rather than roofing them,
	if (D.pitch < 0.6 && D.towerRoof === 'cone') D.towerRoof = 'none';
	// onion domes come with concave (swept) roofs on the houses too,
	if (D.towerRoof === 'onion' && D.concave === 0) D.concave = 0.12;
	// and tall steep roofs go with tall spires.
	if (D.pitch > 0.95) D.spire = Math.max(D.spire, 2.4);
	// Towers and the walls between them usually bow alike.
	if (r() < 0.7) D.wallBow = D.towerBow;
	// Roofless towers are crenellated; about a third of capped ones are too.
	D.towerCrenel = D.towerRoof === 'none' || r() < 0.35;
	// Fortifying builders always crenellate their walls.
	if (D.towerCrenel) D.merlons = true;
	// About a quarter of cultures raise round steeples,
	D.steeple = r() < 0.25 ? 'round' : 'square';
	// and one in ten is a mixed, freeport-like patchwork of builders.
	D.variety = r() < 0.1 ? 0.3 + r() * 0.5 : 0;
	return D;
}

/**
 * Bring a stored design (a culture plugin, an imported playground export)
 * up to date: the legacy `towerRoof: 'crenel'` becomes a bare crenellated
 * top (`towerRoof: 'none'`, `towerCrenel: true`), and an older file's
 * `ground`, `wall` and `wallShape` are dropped — what it stands on and its
 * wall's material and shape are the recipe's now, not the culture's.
 * @template {Partial<Design>} T
 * @param {T} D
 * @returns {T}
 */
export function upgradeDesign(D) {
	const {
		ground: _ground,
		wall: _wall,
		wallShape: _wallShape,
		...rest
	} = /** @type {Record<string, unknown>} */ (D);
	const out = /** @type {T} */ (rest);
	return out.towerRoof === 'crenel' ? { ...out, towerRoof: 'none', towerCrenel: true } : out;
}

/**
 * A tower's top, factored into a crenellated top (on / off) and the cap on
 * it. No cap means a bare crenellated top, so a tower never ends flat.
 * @param {Design} D
 * @param {Design['towerRoof']} [cap] this tower's cap, if not the culture's
 */
function towerTop(D, cap) {
	const want = cap ?? D.towerRoof;
	const roof = want === 'crenel' ? 'none' : want;
	return {
		roof,
		crenel: roof === 'none' || want === 'crenel' || (D.towerCrenel ?? false),
	};
}

/** Palisade stake width (world units) — the wall-wood plank pattern's tile
 *  is this at the generator's 2× scale, so stakes and planks line up. */
const STAKE = 1.6;

/** Hatch/detail stroke weight (world units). */
const THIN = 0.6;

/** The role of line-work texture drawn in ink — masonry courses, barn
 *  planks, wall seams — so the Texture switch and small map icons can leave
 *  it out (TEXTURE_ROLES in patterns.js). */
const TEXTURE = /** @type {const} */ ('ink-texture');

/** Depth axis in screen space — tightened cab-oblique (~34° above
 *  horizontal, length ≈ 0.90). Previously `[0.62, 0.42]` (length ≈ 0.75)
 *  which read flat at marker scale; the 20 % deeper vector exposes more of
 *  each shaded right-flank so the oblique projection actually reads 3D.
 *  A short-lived `view: 'iso'` toggle lived here (coefficients 1.4 / 0.95)
 *  but was reverted — the extra depth didn't read as a meaningfully different
 *  rendering at marker scale; the per-marker `scale` slider does the heavy
 *  lifting for "I want this icon bigger / more legible".
 *  @param {number} d @returns {Pt} */
const depthVec = (d) => [d * 0.75, d * 0.5];

/** @param {Pt} a @param {Pt} b @returns {Pt} */
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];

/**
 * Edge from a to b that sags toward `toward` by `amt` (quadratic curve).
 * @param {Pt} a
 * @param {Pt} b
 * @param {Pt} toward
 * @param {number} amt
 * @returns {Poly} points from a to b inclusive
 */
function sag(a, b, toward, amt, n = 8) {
	if (!amt) return [a, b];
	const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
	const c = [m[0] + (toward[0] - m[0]) * amt * 2, m[1] + (toward[1] - m[1]) * amt * 2];
	/** @type {Poly} */
	const out = [];
	for (let i = 0; i <= n; i++) {
		const t = i / n,
			u = 1 - t;
		out.push([
			u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
			u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
		]);
	}
	return out;
}

/**
 * Whether point p lies inside polygon poly (even-odd rule).
 * @param {Pt} p
 * @param {Poly} poly
 */
function insidePoly(p, poly) {
	let inside = false;
	for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
		const [xi, yi] = poly[i];
		const [xj, yj] = poly[j];
		if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi)
			inside = !inside;
	}
	return inside;
}

/** How far a soft join rounds a shape's corners, in piece units: render.js's
 *  softRadius (0.9) at the ×2 the icons and the playground draw at, for a
 *  piece placed at about 0.9 — a settlement's (0.85 × its builders' scale)
 *  or a lone building's (1). */
const SOFT_R = 0.5;
/** A disc of radius SOFT_R, as its centre and points round its rim. */
const SOFT_DISC = /** @type {Pt[]} */ ([
	[0, 0],
	...Array.from({ length: 24 }, (_, i) => [
		Math.cos((i * Math.PI) / 12) * SOFT_R,
		Math.sin((i * Math.PI) / 12) * SOFT_R,
	]),
]);
/** How far a flag's pole reaches into the cap it flies from, at least. */
const POLE_IN = 0.6;
/** How far above its cap's drawn tip a symbol may stand, at most. */
const STALK = 0.8;

/**
 * How far below `tip` a cap ends as drawn. A soft join rounds every shape:
 * render.js opens it by SOFT_R (shrinks it, then grows it back), so a narrow
 * tip — a tall or swept spire's — comes out short of its apex, and further
 * the narrower it is: on a culture's tallest, most swept spires (the Elves'),
 * by more than a flag's pole or a symbol's post reaches, leaving it floating
 * above the cap. The drawn tip is where a disc of that radius first fits
 * inside the cap, on the tip's vertical. 0 for a sharp or round join, which
 * keep the tip.
 * @param {Design} D
 * @param {Poly[]} cap the cap's outline: its parts' solids, together
 * @param {Pt} tip
 */
function tipRounding(D, cap, tip) {
	if (D.join !== 'soft' || !cap.length) return 0;
	const inside = (/** @type {Pt} */ p) => cap.some((poly) => insidePoly(p, poly));
	for (let d = SOFT_R; d < 40; d += 0.05) {
		const x = tip[0],
			y = tip[1] - d;
		if (SOFT_DISC.every(([dx, dy]) => inside([x + dx, y + dy]))) return d - SOFT_R;
	}
	return 0;
}

/**
 * The foot of a flag flown from a cap's `tip`: `drop` below the tip, as the
 * cap sets, or — where the cap is drawn rounded off lower than that — far
 * enough below that its pole still reaches into the cap.
 * @param {Design} D
 * @param {Poly[]} cap @param {Pt} tip @param {number} drop
 * @returns {number}
 */
function flagFoot(D, cap, tip, drop) {
	return tip[1] - Math.max(drop, tipRounding(D, cap, tip) + POLE_IN);
}

/**
 * Where the holy symbol stands on a cap's `tip`: on the tip, or — where the
 * cap is drawn rounded off well short of it — lowered to just above the drawn
 * tip, so the symbol sits on the cap and its post reaches into it.
 * @param {Design} D
 * @param {Poly[]} cap @param {Pt} tip
 * @returns {Pt}
 */
function symbolSeat(D, cap, tip) {
	return [tip[0], tip[1] - Math.max(0, tipRounding(D, cap, tip) - STALK)];
}

/** Every solid of `parts`: a cap's outline. @param {Part[]} parts */
const solidsOf = (parts) => parts.flatMap((p) => p.solid);

/**
 * How far a bow setting bends a line: positive swoops inward (concave),
 * negative bulges outward (convex), 0 is straight.
 * @param {Bow} b
 */
const bowAmt = (b) => {
	const v = Math.max(-1, Math.min(1, Number(b) || 0));
	return v > 0 ? v * 0.24 : v * 0.13;
};
/** The culture's wall-top bow (spanH, wall edges). @param {Design} D */
const bow = (D) => bowAmt(D.wallBow);

/**
 * Wall-top height across one span between two posts (towers / gate), t ∈
 * [0, 1]: concave walls dip between their towers, convex ones crest.
 * @param {Design} D @param {number} h @param {number} t
 */
const spanH = (D, h, t) => h * (1 - bow(D) * 2 * Math.sin(Math.PI * t));

/**
 * A concave flare at the foot of a wall face (elven walls, `wallBow` > 0): the face sweeps outward by `o` from height `s` down to the
 * ground, like a tower's flared base. Returned as a polygon to union with
 * the face, between base points p and q.
 * @param {Pt} p @param {Pt} q @param {Pt} o outward offset at the foot @param {number} s
 * @returns {Poly}
 */
function flareSkirt(p, q, o, s) {
	/** @type {Pt} */ const ps = [p[0], p[1] + s];
	/** @type {Pt} */ const qs = [q[0], q[1] + s];
	return [ps, ...sag(ps, add(p, o), p, 0.35).slice(1), ...sag(add(q, o), qs, q, 0.35)];
}

/**
 * One heap of an earthwork's crest: a rounded dome on an elliptical
 * footprint (its front edge curving toward the viewer), plus meridians over
 * its right flank, bunching toward the edge like a lit dome.
 * @param {number} cx @param {number} cy foot centre
 * @param {number} R footprint radius @param {number} hm height
 * @returns {{poly: Poly, lines: Line[]}}
 */
function domeHeap(cx, cy, R, hm) {
	const foot = R * 0.34;
	/** @type {Poly} */
	const poly = [
		...ell(cx, cy, R, foot, 180, 360, 16),
		...ell(cx, cy, R, hm, 0, 180, 18).slice(1, -1),
	];
	/** @type {Line[]} */
	const lines = [];
	for (let th = 40; th < 90; th += 12) {
		const k = Math.sin((th * Math.PI) / 180);
		/** @type {Poly} */
		const pts = [];
		// From the crest only half way down the flank.
		for (let i = 0; i <= 6; i++) {
			const t = ((0.5 + (0.5 * i) / 6) * Math.PI) / 2;
			pts.push([
				cx + R * k * Math.cos(t),
				cy - foot * Math.sqrt(1 - k * k) * Math.cos(t) + hm * Math.sin(t),
			]);
		}
		lines.push({ pts, w: THIN });
	}
	return { poly, lines };
}

/**
 * An earthwork bulwark: one continuous bank — `body`, its lower course —
 * crested by overlapping heaps at the given foot points ([x, y, height]).
 * Everything is one part, so the heaps fuse with the bank under a single
 * outline and read as heaped earth rather than separate mounds.
 * @param {Design} D
 * @param {[number, number, number][]} feet
 * @param {Poly} body
 * @param {Partial<Part>} look role / shading for the whole bank
 * @returns {Part[]}
 */
function bulwark(D, feet, body, look) {
	const jit = (/** @type {number} */ x, /** @type {number} */ y) =>
		Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
	const heaps = feet.map(([x, y, h]) => {
		const j = jit(x, y);
		return domeHeap(x, y, 4.8 + j * 1.2, h * (0.85 + 0.3 * j));
	});
	// Same winding for every outline, so overlaps union rather than cancel.
	const ccw = (/** @type {Poly} */ poly) => {
		let area = 0;
		for (let i = 0; i < poly.length; i++) {
			const [x0, y0] = poly[i],
				[x1, y1] = poly[(i + 1) % poly.length];
			area += x0 * y1 - x1 * y0;
		}
		return area < 0 ? [...poly].reverse() : poly;
	};
	return [
		{
			...look,
			solid: [body, ...heaps.map((m) => m.poly)].map(ccw),
			lines: [...(look.lines ?? []), ...heaps.flatMap((m) => m.lines)],
		},
	];
}

/**
 * The part of segment ab inside the box [x0, x1] × [y0, y1], or null —
 * Liang–Barsky, so the piece stays on the original line.
 * @param {Poly} ab
 * @param {number} x0
 * @param {number} y0
 * @param {number} x1
 * @param {number} y1
 * @returns {Poly | null}
 */
function clipToBox(ab, x0, y0, x1, y1) {
	const [a, b] = ab;
	const t = clipSegment(a, b, x0, y0, x1, y1);
	if (!t) return null;
	const [t0, t1] = t,
		dx = b[0] - a[0],
		dy = b[1] - a[1];
	return [
		[a[0] + t0 * dx, a[1] + t0 * dy],
		[a[0] + t1 * dx, a[1] + t1 * dy],
	];
}

/**
 * Parallel hatch lines covering a polygon's bounding box; the renderer
 * clips them to the face. They're drawn at the shading weight by default,
 * so every shaded face — house and gate walls, roofs, keeps, the ring's
 * back — reads as dark as the towers. Flagged `shade`, so a drawing
 * without hatching (IronLedger's) leaves them out.
 * @param {Poly} poly
 * @param {number} angle degrees
 * @param {number} spacing
 * @returns {Line[]}
 */
function hatch(poly, angle, spacing, w = SHADE_W) {
	const xs = poly.map((p) => p[0]),
		ys = poly.map((p) => p[1]);
	const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
		cy = (Math.min(...ys) + Math.max(...ys)) / 2;
	const R = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
	const a = (angle * Math.PI) / 180;
	const [dx, dy] = [Math.cos(a), Math.sin(a)];
	const [nx, ny] = [-dy, dx];
	/** @type {Line[]} */
	const out = [];
	for (let t = -R; t <= R; t += spacing)
		out.push({
			pts: [
				[cx + nx * t - dx * R, cy + ny * t - dy * R],
				[cx + nx * t + dx * R, cy + ny * t + dy * R],
			],
			w,
			shade: true,
		});
	return out;
}

/** Weight of the shading hatch on round bodies, cones and domes — about half
 *  the outline, so it still reads once an icon is fitted to a marker. */
const SHADE_W = 1.1;

/**
 * Diagonal hatching for a round body's shaded flank (tower, well, mill).
 * Pass it as the part's `shadeLines` so its `shadeArea` clips it to the flank.
 * A slim body (a well, a chimney) is hatched closer and finer than the
 * culture's spacing, or its narrow flank would catch only a line.
 * @param {number} r body radius
 * @param {number} y0
 * @param {number} y1
 * @param {number} spacing
 * @param {number} [cx] the body's axis
 * @returns {Line[]}
 */
function cylinderHatch(r, y0, y1, spacing, cx = 0) {
	const s = Math.min(spacing, r * 0.4);
	const w = s < spacing ? Math.min(SHADE_W, s * 0.8) : SHADE_W;
	return hatch(rect(cx - r, y0, 2 * r, y1 - y0), 55, s, w);
}

/**
 * Horizontal hatching for the shaded flank of a cone or dome (as `shadeLines`).
 * @param {number} cx
 * @param {number} r
 * @param {number} y0
 * @param {number} y1
 * @param {number} spacing
 * @returns {Line[]}
 */
function capHatch(cx, r, y0, y1, spacing) {
	return hatch(rect(cx - r, y0, 2 * r, y1 - y0), 0, spacing * 0.8, SHADE_W);
}

/**
 * Shift a window's base y so it sits WHOLLY below (preferred) or wholly
 * above a tower's corbel bend, never straddling the 45° slope. Returns
 * `wantY` unchanged when the tower has no corbel or when the natural
 * placement already clears the slope.
 * @param {number} wantY ideal bottom-y of the window
 * @param {number} winH window's full height in world units
 * @param {number} belt y of the slope's bottom (corbelBelt)
 * @param {number} ov slope's height = outward projection (corbelOv)
 */
function clearCorbel(wantY, winH, belt, ov, margin = 1) {
	if (ov <= 0.01) return wantY;
	if (wantY + winH + margin <= belt) return wantY; // already wholly below
	if (wantY >= belt + ov + margin) return wantY; // already wholly above
	// Prefer the lower wall if there's room between the window and the ground.
	const yBelow = belt - winH - margin;
	if (yBelow >= 2) return yBelow;
	// Otherwise push onto the corbelled upper section.
	return belt + ov + margin;
}

/** Window opening in the culture's style. */
function opening(
	/** @type {Design} */ D,
	/** @type {number} */ cx,
	/** @type {number} */ y,
	s = 3.2,
) {
	switch (D.window) {
		case 'arched':
			return archOpening(cx, y, s * 0.85, s * 1.5);
		case 'lancet':
			return lancet(cx, y, s * 0.85, s * 1.6);
		case 'slit':
			return rect(cx - s * 0.2, y, s * 0.4, s * 1.4);
		case 'round':
			return circle(cx, y + s / 2, s * 0.45);
		default:
			return rect(cx - s / 2, y, s, s);
	}
}

/** Door opening in the culture's style — same signature as archOpening so
 * it drops into facade / vernacular callers. 'lancet' is a pointed Gothic
 * arch; 'square' is a plain lintel. */
function doorway(
	/** @type {Design} */ D,
	/** @type {number} */ cx,
	/** @type {number} */ y,
	/** @type {number} */ w,
	/** @type {number} */ h,
) {
	switch (D.door) {
		case 'square':
			return rect(cx - w / 2, y, w, h);
		case 'lancet':
			return lancet(cx, y, w, h);
		default:
			return archOpening(cx, y, w, h);
	}
}

/**
 * Lay out a front wall's openings in evenly spaced slots so doors and
 * windows can never overlap: one door (or every other slot for
 * `manyDoors` cultures) on the ground floor, windows elsewhere, and a
 * window per slot on an upper storey.
 * @param {Design} D
 * @param {number} x0
 * @param {number} x1
 * @param {number} h total wall height
 * @param {boolean} two has an upper storey
 * @param {() => number} r
 * @returns {Poly[]}
 */
function facade(D, x0, x1, h, two, r) {
	const n = Math.max(2, Math.round((x1 - x0) / 6.5));
	const slot = (x1 - x0) / n;
	const xs = Array.from({ length: n }, (_, i) => x0 + slot * (i + 0.5));
	const fh = two ? h / 1.65 : h;
	const doorW = Math.min(4, slot * 0.62),
		doorH = Math.min(7, fh * 0.75),
		win = Math.min(3.2, slot * 0.5);
	const doors = D.manyDoors
		? new Set(xs.map((_, i) => i).filter((i) => n === 2 || i % 2 === 0))
		: new Set([Math.floor(r() * n)]);
	/** @type {Poly[]} */
	const out = xs.map((x, i) =>
		doors.has(i) ? doorway(D, x, 0, doorW, doorH) : opening(D, x, fh * 0.36, win),
	);
	if (two) for (const x of xs) out.push(opening(D, x, fh + (h - fh) * 0.28, win));
	return out;
}

/** Onion-dome profile: [height fraction, radius ÷ base radius]. */
const ONION = [
	[0, 0.8],
	[0.12, 1.12],
	[0.3, 1.32],
	[0.5, 1.18],
	[0.68, 0.78],
	[0.84, 0.3],
	[0.94, 0.09],
	[1, 0],
];

/** Catmull-Rom through ONION. @param {number} t 0..1 */
function onionRadius(t) {
	let i = 1;
	while (i < ONION.length - 1 && t > ONION[i][0]) i++;
	const p0 = ONION[Math.max(0, i - 2)][1],
		p1 = ONION[i - 1][1],
		p2 = ONION[i][1],
		p3 = ONION[Math.min(ONION.length - 1, i + 1)][1];
	const u = (t - ONION[i - 1][0]) / (ONION[i][0] - ONION[i - 1][0]);
	return Math.max(
		0,
		0.5 *
			(2 * p1 +
				(p2 - p0) * u +
				(2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u +
				(3 * p1 - p0 - 3 * p2 + p3) * u * u * u),
	);
}

/**
 * Onion dome on a neck, hatched horizontally on its shaded right flank,
 * with a ball-and-spike finial.
 * @param {Design} D
 * @param {number} cx
 * @param {number} y base of the neck
 * @param {number} r base radius (the bulge is ~1.3×)
 * @returns {{parts: Part[], tip: Pt}}
 */
function onionDome(D, cx, y, r) {
	const rh = r * (2 + D.spire * 0.3),
		ry = 0.34,
		N = 28;
	/** @type {Poly} */
	const right = [];
	for (let i = 0; i <= N; i++) {
		const t = i / N;
		right.push([cx + r * onionRadius(t), y + rh * t]);
	}
	const neck = r * ONION[0][1];
	/** @type {Poly} */
	const outline = [
		...ell(cx, y, neck, neck * ry, 180, 360),
		...right.slice(1),
		...right
			.slice(1, -1)
			.reverse()
			.map(([x, yy]) => /** @type {Pt} */ ([2 * cx - x, yy])),
	];
	const top = y + rh;
	return {
		parts: [
			{
				solid: [outline],
				role: 'roof',
				shadeArea: rect(cx + r * 0.3, y - r, r * 2, rh + r * 2),
				shadeLines: capHatch(cx, r * 1.4, y - r, top + 1, D.hatch),
			},
			{ solid: [circle(cx, top + 1.4, 0.9)], role: 'roof' },
			{
				solid: [],
				free: [seg([cx, top - 0.5], [cx, top + 4.5], 1)],
			},
		],
		tip: [cx, top + 4.5],
	};
}

/**
 * Hemispherical stone dome cap sitting on a flat platform at height y, with
 * its base rim visible in oblique projection (the near half of an ellipse)
 * and the half-sphere arcing up to y + r. The right flank is shaded and
 * hatched horizontally.
 * @param {number} cx
 * @param {number} y base plane of the dome
 * @param {number} r dome base radius (also its height)
 * @param {number} spacing hatch spacing (the culture's D.hatch)
 * @returns {{part: Part, tip: Pt}}
 */
function hemiDome(cx, y, r, spacing) {
	const ry = r * 0.34;
	/** @type {Poly} */
	const outline = [...ell(cx, y, r, ry, 180, 360), ...ell(cx, y, r, r, 0, 180, 28).slice(1, -1)];
	return {
		part: {
			solid: [outline],
			role: 'roof',
			shadeArea: rect(cx + r * 0.3, y - ry - 2, r * 2, r + ry + 4),
			shadeLines: capHatch(cx, r, y - ry - 2, y + r + 2, spacing),
		},
		tip: [cx, y + r],
	};
}

/**
 * Lancet cap: a pointed (ogival) dome — a lancet arch spun about the
 * tower's axis. It sits flush on the tower top; each side is an arc centred
 * on the springing line, so it rises vertically before curving to a point.
 * Height follows the culture's spire knob. The right flank is shaded and
 * hatched horizontally.
 * @param {Design} D
 * @param {number} cx
 * @param {number} y base plane of the cap
 * @param {number} R base radius
 * @returns {{part: Part, tip: Pt}}
 */
function lancetCap(D, cx, y, R) {
	const ry = R * 0.34,
		H = R * (1.4 + 0.4 * D.spire);
	// Right-side arc centre (c, y): equidistant from the springing (R, y)
	// and the apex (0, y + H).
	const c = (R * R - H * H) / (2 * R),
		rr = R - c,
		end = Math.atan2(H, -c),
		N = 14;
	/** @type {Poly} */
	const right = [];
	for (let i = 0; i <= N; i++) {
		const t = (end * i) / N;
		right.push([cx + c + rr * Math.cos(t), y + rr * Math.sin(t)]);
	}
	/** @type {Poly} */
	const outline = [
		...ell(cx, y, R, ry, 180, 360),
		...right.slice(1),
		...right
			.slice(1, -1)
			.reverse()
			.map(([x, yy]) => /** @type {Pt} */ ([2 * cx - x, yy])),
	];
	return {
		part: {
			solid: [outline],
			role: 'roof',
			shadeArea: rect(cx + R * 0.3, y - ry - 2, R * 2, H + ry + 4),
			shadeLines: capHatch(cx, R, y - ry - 2, y + H + 2, D.hatch),
		},
		tip: [cx, y + H],
	};
}

/**
 * The culture's round cap — onion, dome or lancet — drawn level, as on a
 * round tower, at a flat top's centre `c`, of base radius `r` on screen.
 * On a round top (the octagonal tower's) its rim lies on the top's own. On
 * a box's square top, which slants, the piece draws it BEHIND its walls
 * (after the top): their top edges trim its base to the top, so it rises
 * from behind the parapet and never hangs out over the edge. Null for a
 * cone or none: the piece draws its own pyramid or parapet. `socket` is
 * how deep a finial seats in the tip (see seat()).
 * @param {Design} D
 * @param {Design['towerRoof']} roof
 * @param {Pt} c
 * @param {number} r
 * @returns {{parts: Part[], tip: Pt, socket: number} | null}
 */
function roundCap(D, roof, c, r) {
	/** @type {Part[]} */
	const parts = [];
	if (roof === 'onion') {
		const dome = onionDome(D, c[0], c[1] - 0.6, r);
		parts.push(...dome.parts);
		return { parts, tip: dome.tip, socket: 0 };
	}
	if (roof === 'dome') {
		const dome = hemiDome(c[0], c[1], r * 1.04, D.hatch);
		parts.push(dome.part);
		return { parts, tip: dome.tip, socket: 0 };
	}
	if (roof === 'lancet') {
		const cap = lancetCap(D, c[0], c[1], r * 1.04);
		parts.push(cap.part);
		return { parts, tip: cap.tip, socket: 3 };
	}
	return null;
}

/**
 * A box's flat top — its front-left, front-right, back-right and back-left
 * corners — to go BEHIND the walls. Seen obliquely the top's front-left and
 * back-right corners are sharp, and softening rounds a sharp corner off
 * short of the walls' own, leaving a notch at each. So the top runs on
 * `drop` down the front and the right side: blunt there, and hidden, the
 * walls' edges make the joins. Over a crenellated front, whose gaps would
 * show it, it runs down only at those two corners, for `k` along the edge
 * (its end merlon's width: softening wears away anything much narrower).
 * @param {Pt} fl
 * @param {Pt} fr
 * @param {Pt} br
 * @param {Pt} bl
 * @param {{drop?: number, k?: number}} [o]
 * @returns {Poly}
 */
function tuckedTop(fl, fr, br, bl, o = {}) {
	const drop = o.drop ?? 2,
		k = o.k;
	const down = (/** @type {Pt} */ p) => /** @type {Pt} */ ([p[0], p[1] - drop]);
	if (!k) return [down(fl), down(fr), down(br), br, bl, fl];
	/** The point `k` from p toward q. @param {Pt} p @param {Pt} q @returns {Pt} */
	const toward = (p, q) => {
		const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
		return [p[0] + ((q[0] - p[0]) * k) / l, p[1] + ((q[1] - p[1]) * k) / l];
	};
	const a = toward(fl, fr),
		d = toward(br, fr);
	return [down(fl), down(a), a, fr, d, down(d), down(br), br, bl, fl];
}

/**
 * A two-faced spire — lit front plus shaded receding side — as ONE part.
 * Drawn as two triangles, softening rounds each tip on its own and the
 * apex comes out as two offset bumps that never close; one solid rounds
 * once. The side is carved out by `shadeArea` (with its hatching on
 * `shadeLines`), and the shared ridge is stroked at outline weight so it
 * still reads as an edge.
 * @param {Poly} front
 * @param {Poly} side
 * @param {Poly} ridge the edge the faces share, eave → apex
 * @param {Part['role']} role
 * @param {number} hatchSpacing
 * @returns {Part}
 */
function pyramid(front, side, ridge, role, hatchSpacing) {
	return {
		solid: [front, side],
		role,
		shadeArea: side,
		shadeLines: hatch(side, -40, hatchSpacing),
		lines: [{ pts: ridge, outline: true }],
	};
}

/**
 * Projection for a box-like piece of depth d. In parallel oblique (k = 0) a
 * front-plane point p at depth fraction t lands at p + depthVec(t·d). With
 * perspective strength k it is also scaled toward the front's ground line
 * by s(t) = 1 / (1 + k·t·d / 20), so receding faces converge: back edges
 * come out shorter and eaves climb less than the ground. Every point of a
 * piece at the same depth must go through the same projector, or faces
 * that share an edge won't meet.
 *
 * Shrinking toward the ground drops a tall piece's back edges, and past a
 * point a flat top tips over and reads as seen from below. So the strength
 * is capped for tall pieces: a top face at height h still climbs at least
 * half as steeply as in parallel (h·(1 − s(1)) ≤ d/4), and a ridge running
 * back at height `ridge` at least a quarter as steeply (≤ 3d/8).
 * @param {number} d depth
 * @param {number} k perspective strength (0 = parallel)
 * @param {number} [h] height of the piece's flat top (0 = none)
 * @param {number} [ridge] height of a ridge that runs back (0 = none)
 */
function boxProjector(d, k, h = 0, ridge = 0) {
	let u = (k * d) / 20;
	/** Largest u that keeps an edge at height y within c of rising like parallel. */
	const cap = (/** @type {number} */ y, /** @type {number} */ c) => {
		if (y > c) u = Math.min(u, c / (y - c));
	};
	cap(h, d / 4);
	cap(ridge, (3 * d) / 8);
	const scale = (/** @type {number} */ t) => 1 / (1 + u * t);
	/** @param {Pt} p @param {number} t @returns {Pt} */
	const at = (p, t) => {
		const s = scale(t),
			v = depthVec(d * t);
		return [p[0] * s + v[0], p[1] * s + v[1]];
	};
	return {
		d,
		at,
		scale,
		/** @param {Pt} p @returns {Pt} */
		back: (p) => at(p, 1),
		/**
		 * An upright opening (bottom-centred at 0,0; x runs along the face in
		 * depth units) painted on the receding face at x = fx, its bottom at
		 * height y and depth fraction t. Its bottom and top edges follow the
		 * face's own slope, so it reads as painted on the wall rather than
		 * floating over it. Use it for any fill on a receding face.
		 * @param {Poly} poly @param {number} fx @param {number} y @param {number} t
		 * @returns {Poly}
		 */
		face: (poly, fx, y, t) => poly.map(([px, py]) => at([fx, y + py], t + px / d)),
	};
}

/**
 * House with its gable facing the viewer. `two` sets its storeys (else
 * rolled from the culture's share).
 * @param {Design} D
 * @param {{w?: number, seed?: number, two?: boolean}} [o]
 * @returns {Part[]}
 */
export function gableHouse(D, o = {}) {
	const r = rng(o.seed ?? 1);
	const two = o.two ?? r() < D.storeys;
	const w = o.w ?? 16,
		h = 10 * (two ? 1.65 : 1) * D.stature,
		rh = w * D.pitch,
		ov = 1.5;
	const dome = D.towerRoof === 'dome';
	const P = boxProjector(w * D.depth, D.perspective, h, dome ? 0 : h + rh);
	const side = /** @type {Poly} */ ([
		[w / 2, 0],
		P.back([w / 2, 0]),
		P.back([w / 2, h]),
		[w / 2, h],
	]);
	/** The side wall's shading — and its stone, run back along it, where
	 *  the front is stone. */
	const sideLines = [
		...hatch(side, 65, D.hatch),
		...(D.masonry ? faceCourses(P, w / 2, 0, h) : []),
	];
	// Dome-culture houses: a stone half-sphere cap sits on the box top in
	// place of a gable. The flat top of the box is drawn first so the
	// dome's near-rim ellipse reads as a seam, not a floating arc.
	if (dome) {
		const facadeFills = facade(D, -w / 2, w / 2, h, two, r);
		// topCap overlaps the front wall rect by a hair at y=h so softening
		// can't pull their shared top corners apart (both are 'wall' role,
		// so the overlap is invisible). The dome stays on its own part and
		// draws on top of topCap, as before.
		const topCap = /** @type {Poly} */ ([
			[-w / 2, h - 0.4],
			[w / 2, h - 0.4],
			P.back([w / 2, h]),
			P.back([-w / 2, h]),
		]);
		const [dcx, dcy] = P.at([0, h], 0.5);
		const { part } = hemiDome(dcx, dcy, w * 0.42 * P.scale(0.5), D.hatch);
		return [
			{ solid: [side], shaded: true, lines: sideLines },
			{ solid: [topCap] },
			part,
			{
				solid: [rect(-w / 2, 0, w, h)],
				fills: facadeFills,
				lines: D.masonry ? stoneCourses(-w / 2, w / 2, 0, h) : [],
			},
		];
	}
	/** @type {Pt} */ const L = [-w / 2 - ov, h];
	/** @type {Pt} */ const R = [w / 2 + ov, h];
	/** @type {Pt} */ const A = [0, h + rh];
	const mid = /** @type {Pt} */ ([0, h + rh * 0.35]);
	const la = sag(L, A, mid, D.concave);
	const ar = sag(A, R, mid, D.concave);
	const left = /** @type {Poly} */ ([...la, ...la.map(P.back).reverse()]);
	const right = /** @type {Poly} */ ([...ar, ...ar.map(P.back).reverse()]);
	const fills = facade(D, -w / 2, w / 2, h, two, r);
	fills.push(opening(D, 0, h + rh * 0.22, 2.4));
	// The left slope faces away from the viewer whenever pitch > 1/3, so the
	// shaded right slope must draw over it — on steep roofs it's correctly
	// hidden entirely.
	return [
		{ solid: [side], shaded: true, lines: sideLines },
		{ solid: [left], role: 'roof' },
		{ solid: [right], role: 'roof', shaded: true, lines: hatch(right, -28, D.hatch) },
		{
			solid: [rect(-w / 2, 0, w, h), [...la, ...ar.slice(1)]],
			fills,
			lines: D.masonry ? stoneCourses(-w / 2, w / 2, 0, h + rh) : [],
		},
		...(D.flourish > 0.25 ? finialOn(D, [left, right, [...la, ...ar.slice(1)]], A) : []),
		...(D.flourish > 0.6
			? [
					{
						solid: [circle(L[0], L[1], 1.1), circle(R[0], R[1], 1.1)],
						role: /** @type {const} */ ('roof'),
					},
				]
			: []),
	];
}

/**
 * House with its ridge parallel to the viewer and the gable end on the
 * shaded right side. `kind` turns it into a trade building:
 *   'warehouse' — long, always two storeys, plank loading doors and a
 *                 hoist beam with a hanging crate off the gable;
 *   'workshop'  — a manufactory with tall smoking chimneys;
 *   'church'    — a tall nave with lancet windows and a rose window;
 *   'longhouse' — Norse hall: long, low walls and a steep boat-backed
 *                 ridge;
 *   'barn'      — plank walls, big braced doors, a hayloft hatch;
 *   'tavern'    — two storeys, a chimney and a hanging sign;
 *   'barracks'  — long stone hall, a row of slit windows, a banner;
 *   'mill'      — a waterwheel at the front, standing in a mill race.
 * @param {Design} D
 * `two` sets a house's storeys (else rolled from the culture's share);
 * `lantern` puts a lookout turret on the ridge, its own little roof over it;
 * `hide` is an x span of the front hidden by something before it (an
 * L-plan's wing) — no door or window is drawn there.
 * @param {Design} D
 * @param {{w?: number, seed?: number, two?: boolean, lantern?: boolean, hide?: [number, number], kind?: 'house' | 'warehouse' | 'workshop' | 'church' | 'longhouse' | 'barn' | 'tavern' | 'barracks' | 'mill'}} [o]
 * @returns {Part[]}
 */
export function sideHouse(D, o = {}) {
	const r = rng(o.seed ?? 2);
	const kind = o.kind ?? 'house';
	const two =
		o.two ?? (kind === 'warehouse' || kind === 'tavern' || (kind === 'house' && r() < D.storeys));
	const long = kind === 'longhouse';
	const W0 = { house: 22, longhouse: 34, barn: 26, tavern: 24, barracks: 38, mill: 22 };
	const H0 = { church: 13, longhouse: 6.5, barn: 11, barracks: 8 };
	const w = o.w ?? W0[/** @type {keyof typeof W0} */ (kind)] ?? 30,
		h = (H0[/** @type {keyof typeof H0} */ (kind)] ?? 9) * (two ? 1.65 : 1) * D.stature,
		d = 12 * D.depth * (kind === 'house' ? 1 : kind === 'church' ? 1.35 : long ? 1.15 : 1.2),
		rh = d * D.pitch * (kind === 'warehouse' ? 1.1 : long ? 1.9 : 1.5),
		ov = 1.4;
	const v = depthVec(d);
	const P = boxProjector(d, D.perspective, h);
	// The ridge runs at mid-depth, so under perspective it comes out
	// narrower than the front eave and the roof plane reads as a trapezoid.
	/** @type {Pt} */ const gTop = P.at([w / 2, h + rh], 0.5);
	/** @type {Pt} */ const eL = [-w / 2 - ov, h - 0.4];
	/** @type {Pt} */ const eR = [w / 2 + ov, h - 0.4];
	/** @type {Pt} */ const rR = add(gTop, [ov * 0.6, 0]);
	/** @type {Pt} */ const rL = add(P.at([-w / 2, h + rh], 0.5), [-ov * 0.6, 0]);
	// A longhouse ridge dips in the middle like an upturned boat.
	const ridge = long ? sag(rR, rL, [(rR[0] + rL[0]) / 2, h], 0.06) : [rR, rL];
	/**
	 * One edge of the swept roof, from an eave up to the ridge: the roof's
	 * profile at width x, run back in depth and projected, so the verges,
	 * the back slope and the gable end all share one sweep and meet where
	 * they should. The profile is the front gable's (gableHouse), turned to
	 * run in depth: sagged toward a point a third of the way up under the
	 * ridge, by the culture's `concave`. `x` gives the width at a depth
	 * fraction (the roof's overhang narrows from the eave to the ridge);
	 * `back` runs it from the back eave instead of the front one; `amt` is
	 * the sweep (0 draws the straight roof).
	 * @param {(t: number) => number} x @param {number} yEave @param {boolean} back
	 * @returns {Poly} eave → ridge
	 */
	const profileEdge = (x, yEave, back, amt = D.concave) =>
		sag([-d / 2, yEave], [0, h + rh], [0, yEave + (h + rh - yEave) * 0.35], amt).map(([u, y]) => {
			const t = back ? 0.5 - u / d : 0.5 + u / d;
			return P.at([x(t), y], t);
		});
	// The roof's half-width at depth fraction t: the full overhang at the
	// eaves, the ridge's shorter one (rR / rL) at mid-depth.
	const ridgeOv = (ov * 0.6) / P.scale(0.5);
	const roofX = (/** @type {number} */ t) =>
		w / 2 + ov + (ridgeOv - ov) * (1 - Math.abs(2 * t - 1));
	// The gable end's top follows the same sweep at the wall's own width (no
	// overhang), back half and front, so the verges always cover it.
	const wallX = () => w / 2;
	const gableOf = (/** @type {number} */ amt) =>
		/** @type {Poly} */ ([
			[w / 2, 0],
			P.back([w / 2, 0]),
			...profileEdge(wallX, h, true, amt), // back eave → gTop
			...profileEdge(wallX, h, false, amt).reverse().slice(1, -1),
			[w / 2, h],
		]);
	// The front slope: its verges run from the eaves (eR, eL) up to the
	// ridge's ends (rR, rL).
	const slopeOf = (/** @type {number} */ amt) =>
		/** @type {Poly} */ ([
			eL,
			eR,
			...profileEdge(roofX, h - 0.4, false, amt).slice(1, -1),
			...ridge,
			...profileEdge((t) => -roofX(t), h - 0.4, false, amt)
				.slice(1, -1)
				.reverse(),
		]);
	const gableEnd = gableOf(D.concave);
	const slope = slopeOf(D.concave);
	// The back slope, from the ridge down to the back eave. The front slope
	// and the gable hide all of it but its verge: the sliver it overhangs the
	// gable end by, past the gable's back edge.
	const backSlope = /** @type {Poly} */ ([
		P.back([-w / 2 - ov, h - 0.4]),
		P.back([w / 2 + ov, h - 0.4]),
		...profileEdge(roofX, h - 0.4, true).slice(1, -1),
		...ridge,
		...profileEdge((t) => -roofX(t), h - 0.4, true)
			.slice(1, -1)
			.reverse(),
	]);
	/** @type {Line[]} */
	const courses = [];
	for (let f = 0.25; f < 1; f += 0.25) {
		const y = h + (gTop[1] - h) * f;
		courses.push(seg([-w, y], [w + 10, y + 0.0001], THIN));
	}
	const fills =
		kind === 'warehouse'
			? loadingBay(D, w, h)
			: kind === 'church'
				? naveWindows(w, h)
				: kind === 'barn'
					? [rect(-4.2, 0, 8.4, h * 0.82)]
					: kind === 'barracks'
						? barracksWindows(w, h)
						: facade(D, -w / 2, w / 2, h, two, r);
	// Openings behind something standing in front of the house (an
	// L-plan's wing) are left out, not drawn half-hidden.
	const hide = o.hide;
	const shown = hide
		? fills.filter((f) => {
				const xs = f.map(([x]) => x);
				return Math.max(...xs) < hide[0] || Math.min(...xs) > hide[1];
			})
		: fills;
	const barn = kind === 'barn';
	// Barns are plank-walled — unless the culture builds in masonry, when
	// they're stone barns (still with their braced doors and hayloft).
	const woodBarn = barn && !D.masonry;
	// Stone-built — a masonry culture's, and a barracks always: courses on
	// the front and, run back along it, on the gable end.
	const stone = D.masonry || kind === 'barracks';
	const wallRole = woodBarn ? /** @type {const} */ ('wood') : undefined;
	/** Vertical plank seams on a barn. @param {number} x0 @param {number} x1 */
	const planks = (x0, x1, y0 = 0, y1 = h + rh + 10) => {
		/** @type {Line[]} */
		const out = [];
		for (let x = x0 + 2.2; x < x1; x += 2.2)
			out.push(seg([x, y0 - 1], [x + v[0], y1 + v[1]], 0.45, { role: TEXTURE }));
		return out;
	};
	/**
	 * How much of an opening shows, 0–1: the share of a grid of points over
	 * it that land on the gable end and clear of the front slope.
	 * @param {Poly} poly @param {Poly} gable @param {Poly} front
	 */
	const showing = (poly, gable, front) => {
		const xs = poly.map(([x]) => x),
			ys = poly.map(([, y]) => y);
		const x0 = Math.min(...xs),
			x1 = Math.max(...xs),
			y0 = Math.min(...ys),
			y1 = Math.max(...ys);
		let n = 0,
			seen = 0;
		for (let i = 0.5; i < 8; i++)
			for (let j = 0.5; j < 8; j++) {
				/** @type {Pt} */ const p = [x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * j) / 8];
				if (!insidePoly(p, poly)) continue;
				n++;
				if (insidePoly(p, gable) && !insidePoly(p, front)) seen++;
			}
		return n ? seen / n : 0;
	};
	/**
	 * Where an opening goes on the gable end. Its place was set for the
	 * straight roof; a swept one lowers the gable's top and brings the front
	 * slope down over it, which can hide the opening there. So under a sweep,
	 * each of `at`'s candidates (most preferred first, the straight roof's
	 * own first) is tried at the depth fractions nearest `t`, and the first
	 * to show as much of itself as the straight roof's placement does wins.
	 * Null when none does: like openings behind a wing, it's left out rather
	 * than drawn more hidden. On a straight roof the placement stands as is.
	 * @param {((t: number) => Poly)[]} at the opening drawn at depth fraction t
	 * @param {number} t
	 * @returns {[number, number] | null} [candidate, depth fraction]
	 */
	const onGable = (at, t) => {
		if (!D.concave) return [0, t];
		const want = showing(at[0](t), gableOf(0), slopeOf(0)) - 1e-9;
		for (let i = 0; i < at.length; i++)
			for (let k = 0; k <= 40; k++)
				for (const tt of k ? [t + k / 100, t - k / 100] : [t])
					if (showing(at[i](tt), gableEnd, slope) >= want) return [i, tt];
		return null;
	};
	// The church's rose window: 0.3 of the way up the roof, or, if a sweep
	// hides it there, lower, though not below the eave. Round on the wall,
	// so drawn on the receding face (P.face): an ellipse leaning with it.
	/** @type {((o: Pt) => Pt) | null} */
	let rose = null;
	if (kind === 'church') {
		const ys = [0.3, 0.24, 0.18, 0.12].map((f) =>
			Math.max(h + rh * f, Math.min(h + rh * 0.3, h + 3)),
		);
		/** A point of the rose, as an offset from its centre on the wall. */
		const place = (/** @type {number} */ y, /** @type {number} */ t) => (/** @type {Pt} */ o) =>
			P.face([o], w / 2, y, t)[0];
		const at = ys.map((y) => (/** @type {number} */ t) => circle(0, 0, 2.6).map(place(y, t)));
		const fit = onGable(at, 0.5);
		if (fit) {
			// Under the apex the front slope's verge, overhanging, covers the
			// rose's front edge: step it back along the wall until it clears
			// (a ring wider by the verge's drawn edge), or as near as it gets.
			const y = ys[fit[0]];
			let best = fit[1],
				most = -1;
			for (let k = 0; k <= 20; k++) {
				const t = fit[1] + k / 100;
				const shows = showing(circle(0, 0, 3.4).map(place(y, t)), gableEnd, slope);
				if (shows > most) [best, most] = [t, shows];
				if (shows >= 0.97) break;
			}
			rose = place(y, best);
		}
	}
	const gableWindow = (/** @type {number} */ t) => P.face(opening(D, 0, 0, 2.2), w / 2, h + 1.5, t);
	const hatchDoor = (/** @type {number} */ t) => P.face(rect(-1.6, 0, 3.2, 3.2), w / 2, h + 0.8, t);
	const tWin =
		kind === 'warehouse' || barn || kind === 'church'
			? null
			: (onGable([gableWindow], 0.45)?.[1] ?? null);
	const tHatch = barn ? (onGable([hatchDoor], 0.5)?.[1] ?? null) : null;
	/** @type {Part[]} */
	const back =
		kind === 'workshop'
			? chimneys(D, w, h, rh, P)
			: kind === 'tavern'
				? chimneys(D, 20, h, rh, P)
				: [];
	/** @type {Part[]} */
	const extras = [];
	if (kind === 'tavern') {
		// Sign on a bracket off the left corner.
		const y = h * 0.74,
			x = -w / 2;
		extras.push({
			solid: [rect(x - 8, y - 8.2, 6.6, 5.6)],
			role: 'flag',
			fills: [circle(x - 4.7, y - 5.4, 1.4)],
			free: [
				seg([x + 0.5, y], [x - 8.6, y], 1.1),
				seg([x - 7.4, y], [x - 7.4, y - 2.6], 0.5),
				seg([x - 2, y], [x - 2, y - 2.6], 0.5),
			],
		});
	}
	// The banner flies from the left gable peak, streaming over the roof, so
	// it doesn't widen the building.
	if (kind === 'barracks')
		extras.push(...flag({ ...D, flagLen: Math.max(D.flagLen, 12) }, rL[0] + ov * 0.6, rL[1] - 1));
	/** @type {Part[]} */
	const race = [];
	if (kind === 'mill') {
		// Waterwheel standing in a mill race along the front, facing the
		// viewer so it reads as a true circle; given depth with a back rim
		// and paddle boards spanning the two rims.
		const R = h * 0.74;
		const C = /** @type {Pt} */ ([-w / 2 - R * 0.15, R - 1.2]);
		// Back rim at depth 3.4, through the house's projector so it shrinks
		// with the rest of the building.
		const Cb = P.at(C, 3.4 / d),
			rs = P.scale(3.4 / d);
		const ringAt = (/** @type {Pt} */ c, /** @type {number} */ r0, /** @type {number} */ r1) => {
			/** @type {Poly} */
			const outer = [];
			/** @type {Poly} */
			const inner = [];
			for (let i = 0; i < 36; i++) {
				const a = (i / 36) * Math.PI * 2;
				outer.push([c[0] + Math.cos(a) * r1, c[1] + Math.sin(a) * r1]);
				inner.unshift([c[0] + Math.cos(a) * r0, c[1] + Math.sin(a) * r0]);
			}
			return [outer, inner];
		};
		const pt = (/** @type {Pt} */ c, /** @type {number} */ a, /** @type {number} */ r) =>
			/** @type {Pt} */ ([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]);
		/** @type {Poly[]} */
		const paddles = [];
		for (let i = 0; i < 10; i++) {
			const a = (i / 10) * Math.PI * 2 + 0.12;
			paddles.push([
				pt(C, a, R * 0.9),
				pt(C, a, R * 1.1),
				pt(Cb, a, R * 1.1 * rs),
				pt(Cb, a, R * 0.9 * rs),
			]);
		}
		/** @type {Line[]} */
		const spokes = [];
		for (let i = 0; i < 6; i++) {
			const a = (i / 6) * Math.PI * 2 + 0.12;
			spokes.push({ pts: [pt(C, a, -R * 0.82), pt(C, a, R * 0.82)], w: 0.8 });
		}
		const x0 = C[0] - R * 1.5,
			x1 = C[0] + R * 1.5,
			y0 = -2.4,
			raceT = 6 / d;
		race.push({
			solid: [[[x0, y0], [x1, y0], P.at([x1, y0], raceT), P.at([x0, y0], raceT)]],
			role: 'water',
			terrain: true,
			lines: [0.3, 0.6].map((f) => ({
				pts: /** @type {Poly} */ ([P.at([x0, y0], raceT * f), P.at([x1, y0], raceT * f)]),
				w: 0.4,
			})),
		});
		extras.push(
			{ solid: ringAt(Cb, R * 0.82 * rs, R * rs), role: 'wood', shaded: true },
			{ solid: paddles, role: 'wood', shadeArea: rect(C[0], C[1] - R * 2, R * 3, R * 4) },
			{ solid: [], free: [{ pts: [C, P.at(C, 8 / d)], w: 1.2 }] },
			{ solid: ringAt(C, R * 0.82, R), role: 'wood', free: spokes },
			{ solid: [circle(C[0], C[1], 1.3)], role: 'wood' },
		);
	}
	if (o.lantern) extras.push(...ridgeTurret(D, P, d, h, rh));
	/** @type {Line[]} */
	const hoist = [];
	/** @type {Part[]} */
	const crate = [];
	if (kind === 'warehouse') {
		// Hoist beam out of the gable peak, a rope, and a crate on it.
		const top = P.at([w / 2, h + rh * 0.62], 0.5);
		hoist.push(
			{ pts: [top, add(top, [6, 0])], w: 1.4 },
			{ pts: [add(top, [5.2, 0]), add(top, [5.2, -7])], w: THIN },
		);
		const c = add(top, [5.2, -7]);
		crate.push({ solid: [rect(c[0] - 1.8, c[1] - 3.2, 3.6, 3.2)], role: 'wood' });
	}
	return [
		...race,
		{ solid: [backSlope], role: 'roof', shaded: true },
		...back,
		{
			solid: [gableEnd],
			role: wallRole,
			shaded: true,
			lines: [
				...hatch(gableEnd, 65, D.hatch),
				...(woodBarn ? planks(w / 2, w / 2 + v[0], 0, h + rh + v[1]) : []),
				...(stone ? faceCourses(P, w / 2, 0, h + rh) : []),
			],
			fills: rose
				? [circle(0, 0, 2.6).map(rose)]
				: tHatch !== null
					? [hatchDoor(tHatch)]
					: tWin !== null
						? [gableWindow(tWin)]
						: [],
			cuts: rose ? roseCuts(rose([0, 0]), rose) : [],
		},
		{
			solid: [rect(-w / 2, 0, w, h)],
			role: wallRole,
			fills: shown,
			cuts: kind === 'warehouse' ? doorCuts(w, h) : barn ? barnDoorCuts(h) : [],
			lines: stone
				? stoneCourses(-w / 2, w / 2, 0, h)
				: barn
					? planks(-w / 2, w / 2, 0, h).map((l) => ({
							...l,
							pts: [
								[l.pts[0][0], -1],
								[l.pts[0][0], h + 1],
							],
						}))
					: [],
		},
		{ solid: [slope], role: 'roof', lines: courses, free: hoist },
		...(D.flourish > 0.45 ? cresting(add(rL, [ov * 0.6, 0]), add(rR, [-ov * 0.6, 0])) : []),
		...(D.flourish > 0.25 ? finialOn(D, [slope, gableEnd], gTop) : []),
		...crate,
		...extras,
	];
}

/**
 * A lookout turret straddling a side-on roof's ridge: a small box rising
 * from the roof slopes, a window in front, under the culture's tower cap —
 * an onion, dome or lancet, else a pyramid roof of its own — a town hall's,
 * a guildhall's. In the house's own frame (its projector `P`, depth `d`,
 * eave height `h`, roof rise `rh`).
 * @param {Design} D
 * @param {ReturnType<typeof boxProjector>} P
 * @param {number} d
 * @param {number} h
 * @param {number} rh
 * @returns {Part[]}
 */
function ridgeTurret(D, P, d, h, rh) {
	const tw = 2.6,
		dt = Math.min(4, d * 0.5),
		th = 4.6 * D.stature,
		ov = 0.8;
	// Its front stands at the depth where the front slope has dropped
	// to `yf`; it rises `th` over the ridge.
	const tf = 0.5 - dt / (2 * d),
		tb = 0.5 + dt / (2 * d);
	const yf = h + rh * (1 - dt / d),
		yr = h + rh,
		yt = yr + th;
	/** @type {Poly} */
	const front = [P.at([-tw, yf], tf), P.at([tw, yf], tf), P.at([tw, yt], tf), P.at([-tw, yt], tf)];
	// Its side up from the front slope to the ridge; behind the ridge the
	// roof hides its foot, so it runs on back at the ridge's height.
	/** @type {Poly} */
	const side = [
		P.at([tw, yf], tf),
		P.at([tw, yr], 0.5),
		P.at([tw, yr], tb),
		P.at([tw, yt], tb),
		P.at([tw, yt], tf),
	];
	const wy = yf + (yt - yf) * 0.45,
		wh = (yt - yf) * 0.32;
	/** @type {Poly} */
	const win = [
		P.at([-1, wy], tf),
		P.at([1, wy], tf),
		P.at([1, wy + wh], tf),
		P.at([-1, wy + wh], tf),
	];
	/** @type {Part[]} */
	const parts = [
		{ solid: [side], shaded: true, lines: hatch(side, 65, D.hatch) },
		{ solid: [front], fills: [win] },
	];
	const cap = roundCap(D, D.towerRoof, P.at([0, yt], 0.5), tw * P.scale(0.5));
	if (cap) {
		// Its top, under the cap, tucked behind its front and side; the cap
		// level and behind them too, their top edges trimming its base.
		const top = tuckedTop(
			P.at([-tw, yt], tf),
			P.at([tw, yt], tf),
			P.at([tw, yt], tb),
			P.at([-tw, yt], tb),
		);
		return [{ solid: [top] }, ...cap.parts, ...parts];
	}
	const ef = tf - ov / d,
		eb = tb + ov / d;
	/** @type {Pt} */ const fl = P.at([-tw - ov, yt], ef);
	/** @type {Pt} */ const fr = P.at([tw + ov, yt], ef);
	/** @type {Pt} */ const br = P.at([tw + ov, yt], eb);
	/** @type {Pt} */ const apex = P.at([0, yt + (tw + ov) * 1.4 * D.pitch], 0.5);
	return [...parts, pyramid([fl, fr, apex], [fr, br, apex], [fr, apex], 'roof', D.hatch)];
}

/** Barracks front: a door in the middle, regular slit windows either side. */
function barracksWindows(/** @type {number} */ w, /** @type {number} */ h) {
	const n = Math.max(3, Math.round(w / 4.4) | 1);
	return Array.from({ length: n }, (_, i) => {
		const x = -w / 2 + (w * (i + 0.5)) / n;
		return i === (n - 1) / 2
			? archOpening(x, 0, 3.6, h * 0.72)
			: rect(x - 0.6, h * 0.38, 1.2, h * 0.4);
	});
}

/**
 * Braced double barn door: centre seam plus an X brace on each leaf.
 * @returns {Line[]}
 */
function barnDoorCuts(/** @type {number} */ h) {
	const t = h * 0.82;
	/** @type {Line[]} */
	return [
		seg([0, -1], [0, t + 1], 0.7),
		seg([-4.2, 0.4], [0, t - 0.4], 0.6),
		seg([-4.2, t - 0.4], [0, 0.4], 0.6),
		seg([0, 0.4], [4.2, t - 0.4], 0.6),
		seg([0, t - 0.4], [4.2, 0.4], 0.6),
	];
}

/** Ornamental finial: a ball on a short spike. @param {Pt} p @returns {Part[]} */
function finial(p) {
	return [
		{
			solid: [circle(p[0], p[1] + 2.2, 0.9)],
			role: 'roof',
			free: [{ pts: [p, [p[0], p[1] + 4]], w: 0.8 }],
		},
	];
}

/** How far above its cap's drawn tip a finial's spike may start: the outline
 *  drawn round the cap reaches that far past it. */
const FINIAL_SLACK = 0.3;

/**
 * An ornamental finial on a cap's `tip` — lowered, where the cap is drawn
 * rounded off short of its tip (a steep or swept hut cone), onto the drawn
 * tip, which it would otherwise float above.
 * @param {Design} D
 * @param {Poly[]} cap the cap's outline @param {Pt} tip
 * @returns {Part[]}
 */
function finialOn(D, cap, tip) {
	return finial([tip[0], tip[1] - Math.max(0, tipRounding(D, cap, tip) - FINIAL_SLACK)]);
}

/** A row of little spikes along a roof ridge. @param {Pt} a @param {Pt} b @returns {Part[]} */
function cresting(a, b) {
	const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3));
	/** @type {Poly[]} */
	const spikes = [];
	for (let i = 0; i <= n; i++) {
		const x = a[0] + ((b[0] - a[0]) * i) / n,
			y = a[1] + ((b[1] - a[1]) * i) / n;
		spikes.push([
			[x - 0.6, y - 0.2],
			[x + 0.6, y - 0.2],
			[x, y + 1.8],
		]);
	}
	return [{ solid: spikes, role: 'roof' }];
}

/** Stone courses with staggered joints, clipped to a wall by the renderer. */
function stoneCourses(
	/** @type {number} */ x0,
	/** @type {number} */ x1,
	/** @type {number} */ y0,
	/** @type {number} */ y1,
) {
	/** @type {Line[]} */
	const out = [];
	let row = 0;
	for (let y = y0 + 2.4; y < y1; y += 2.4, row++) {
		out.push(seg([x0 - 2, y], [x1 + 2, y], 0.45, { role: TEXTURE }));
		for (let x = x0 + (row % 2 ? 2.2 : 0); x < x1; x += 4.4)
			out.push(seg([x, y - 2.4], [x, y], 0.45, { role: TEXTURE }));
	}
	return out;
}

/**
 * Stone courses on a receding face at x = `fx` (a side wall, a gable end),
 * from y0 up to
 * y1, clipped to the face by the renderer: each course runs back along the
 * face through the piece's projector, as the front's run across it, its
 * joints staggered every stone's length of depth.
 * @param {ReturnType<typeof boxProjector>} P
 * @param {number} fx
 * @param {number} y0
 * @param {number} y1
 * @returns {Line[]}
 */
function faceCourses(P, fx, y0, y1) {
	/** @type {Line[]} */
	const out = [];
	// Overrun both ends, as stoneCourses() does, so the clip is clean; a
	// few points apiece, as perspective bends a run.
	const run = (/** @type {number} */ y) =>
		Array.from({ length: 9 }, (_, i) => P.at([fx, y], -0.05 + (1.1 * i) / 8));
	let row = 0;
	for (let y = y0 + 2.4; y < y1; y += 2.4, row++) {
		out.push({ pts: run(y), w: 0.45, role: TEXTURE });
		for (let z = row % 2 ? 2.2 : 0; z < P.d; z += 4.4)
			out.push(seg(P.at([fx, y - 2.4], z / P.d), P.at([fx, y], z / P.d), 0.45, { role: TEXTURE }));
	}
	return out;
}

/**
 * Stone courses wrapped round a cylinder (a round tower's masonry): each
 * course is the front half of an ellipse, and the staggered joints sit at
 * even steps round the circumference, so they bunch toward the sides the
 * way a curved wall foreshortens. A small body (a well's curb) takes
 * smaller stones: `course` high and `stone` long.
 * @param {number} r radius the courses follow (the renderer clips to the body)
 * @param {number} ry the ellipse's half-height (the tower's)
 * @param {number} y0
 * @param {number} y1
 * @param {number} [course]
 * @param {number} [stone]
 * @returns {Line[]}
 */
function roundCourses(r, ry, y0, y1, course = 2.4, stone = 4.4) {
	/** @type {Line[]} */
	const out = [];
	const step = stone / r; // radians between joints: a stone's length
	let row = 0;
	for (let y = y0 + course; y < y1 + course; y += course, row++) {
		if (y < y1) out.push({ pts: ell(0, y, r, ry, 180, 360), w: 0.45, role: TEXTURE });
		for (let a = Math.PI + (row % 2 ? step / 2 : 0); a < 2 * Math.PI; a += step) {
			const x = r * Math.cos(a),
				dy = ry * Math.sin(a);
			out.push(seg([x, y - course + dy], [x, y + dy], 0.45, { role: TEXTURE }));
		}
	}
	return out;
}

/** Tall lancet windows along a church nave. */
function naveWindows(/** @type {number} */ w, /** @type {number} */ h) {
	const n = Math.max(2, Math.round(w / 7));
	return Array.from({ length: n }, (_, i) =>
		lancet(-w / 2 + (w * (i + 0.5)) / n, h * 0.22, 2.8, h * 0.58),
	);
}

/**
 * Tracery knocked out of a rose window centred on `c`. `place` puts an
 * offset from the centre on the page: as is for a rose facing the viewer,
 * or onto a receding wall (P.face), where the tracery leans with the rose.
 * @param {Pt} c
 * @param {(o: Pt) => Pt} [place]
 * @returns {Line[]}
 */
function roseCuts(c, place = (o) => [c[0] + o[0], c[1] + o[1]]) {
	/** @type {Line[]} */
	const out = [];
	for (let a = 0; a < 180; a += 45) {
		const t = (a * Math.PI) / 180;
		out.push(
			seg(
				place([-Math.cos(t) * 3, -Math.sin(t) * 3]),
				place([Math.cos(t) * 3, Math.sin(t) * 3]),
				0.6,
			),
		);
	}
	return out;
}

/** Warehouse ground floor: wide plank doors; small windows above. */
function loadingBay(/** @type {Design} */ D, /** @type {number} */ w, /** @type {number} */ h) {
	const fh = h / 1.65;
	/** @type {Poly[]} */
	const out = [];
	for (const x of bayXs(w)) out.push(rect(x - 3, 0, 6, fh * 0.85));
	for (const x of bayXs(w)) out.push(opening(D, x, fh + (h - fh) * 0.3, 2.6));
	return out;
}
/** @param {number} w */
const bayXs = (w) => (w > 26 ? [-w / 4, w / 4] : [0]);
/**
 * Plank joint + brace knocked out of each loading door.
 * @returns {Line[]}
 */
function doorCuts(/** @type {number} */ w, /** @type {number} */ h) {
	const fh = (h / 1.65) * 0.85;
	return bayXs(w).flatMap(
		(x) =>
			/** @type {Line[]} */ ([
				seg([x, -1], [x, fh + 1], 0.7),
				seg([x - 3, 0.5], [x + 3, fh - 0.5], 0.7),
			]),
	);
}

/** Tall round stacks behind a workshop or tavern roof — a drum with a wider
 *  lip and a dark flue — each with a smoke plume. */
function chimneys(
	/** @type {Design} */ D,
	/** @type {number} */ w,
	/** @type {number} */ h,
	/** @type {number} */ rh,
	/** @type {ReturnType<typeof boxProjector>} */ P,
) {
	/** @type {Part[]} */
	const out = [];
	for (const x of w > 26 ? [-w * 0.22, w * 0.18] : [w * 0.1]) {
		// Stacks stand 30% of the way back; their tops clear the ridge.
		const cx = P.at([x, h], 0.3)[0],
			r = 1.8,
			lip = r + 0.6,
			top = P.at([0, h + rh], 0.5)[1] + 9;
		/** A drum of radius `rr` from y0 up to y1, its right flank shaded.
		 *  @param {number} rr @param {number} y0 @param {number} y1 @returns {Part} */
		const drum = (rr, y0, y1) => ({
			solid: [
				[
					...ell(cx, y0, rr, rr * 0.34, 180, 360),
					[cx + rr, y1],
					...ell(cx, y1, rr, rr * 0.34, 0, 180),
				],
			],
			shadeArea: rect(cx + rr * 0.3, y0 - rr - 2, rr * 2, y1 - y0 + rr + 4),
			shadeLines: cylinderHatch(rr, y0 - rr * 0.34 - 1, y1 + 1, D.hatch, cx),
		});
		out.push(
			drum(r, h, top - 1.6),
			drum(lip, top - 1.6, top),
			// The lip's top seen from above, the dark flue inside it.
			{
				solid: [ell(cx, top, lip, lip * 0.34, 0, 360, 28).slice(0, -1)],
				fills: [ell(cx, top, r * 0.6, r * 0.6 * 0.34, 0, 360, 20).slice(0, -1)],
			},
			{
				solid: [
					circle(cx + 1.5, top + 3.2, 2.4),
					circle(cx + 4.6, top + 5.6, 3),
					circle(cx + 8.6, top + 7.2, 2.4),
				],
				smoke: true,
			},
		);
	}
	return out;
}

/**
 * A flag on a pole whose foot is at (x, y), folded `D.flagFolds` times; the
 * cloth streams out from the pole's head to the right, or to the left with
 * `dir` −1. The pole is the flag's too (role 'flag', though only a line), so
 * a ruin strikes them together and leaves no bare rod on a tower.
 * @param {Design} D
 * @param {number} x
 * @param {number} y
 * @param {1 | -1} [dir]
 * @returns {Part[]}
 */
function flag(D, x, y, dir = 1) {
	const L = D.flagLen,
		hgt = 4.2,
		n = D.flagFolds * 4,
		shape = D.flagShape ?? 'banner';
	/** @type {Poly} */
	const top = [];
	/** @type {Poly} */
	const bot = [];
	for (let i = 0; i <= n; i++) {
		const t = i / n;
		const wave = Math.sin(t * Math.PI * D.flagFolds) * 0.9;
		// taper governs the cloth's trailing height:
		//   banner      → slight natural taper (1 - 0.45·t at the tip)
		//   pennant     → full taper to a single point (1 - t)
		//   swallowtail → no taper, full-height trailing edge (= 1) with a
		//                 deep V-notch cut between its two tips.
		const taper = shape === 'pennant' ? 1 - t : shape === 'swallowtail' ? 1 : 1 - t * 0.45;
		top.push([x + dir * (0.4 + L * t), y + 10 + wave - t * 0.8]);
		bot.push([x + dir * (0.4 + L * t), y + 10 - hgt * taper + wave - t * 0.8]);
	}
	/** @type {Poly} */
	let cloth;
	if (shape === 'swallowtail') {
		const topTip = top[top.length - 1],
			botTip = bot[bot.length - 1];
		const notchDepth = L * 0.4;
		const notch = /** @type {Pt} */ ([topTip[0] - dir * notchDepth, (topTip[1] + botTip[1]) / 2]);
		cloth = [...top, notch, ...bot.reverse()];
	} else if (shape === 'pennant') {
		// Both edges meet at the same trailing point; drop the duplicate tip.
		cloth = [...top, ...bot.slice(0, -1).reverse()];
	} else {
		cloth = [...top, ...bot.reverse()];
	}
	/** @type {Part[]} */
	const parts = [
		// Always crisp, whatever the culture's join: a soft join would round
		// a pennant's tip and a swallowtail's points into blobs.
		{ solid: [cloth], role: 'flag', sharp: true },
		{
			solid: [],
			role: 'flag',
			free: [seg([x, y], [x, y + 10.5], 1.2)],
		},
	];
	return parts;
}

/**
 * Round tower: shaded cylinder, optionally crenellated at the top, capped
 * per the culture — cone, onion, dome, lancet or nothing.
 * @param {Design} D
 * @param {{r?: number, h?: number, roof?: Design['towerRoof'], flags?: boolean, belfry?: boolean, clock?: boolean, finial?: boolean}} [o]
 *   `belfry`: a church bell tower — door, and an arched bell chamber with its
 *   bell in place of the window; `clock`: a clock face up top instead;
 *   `finial`: the culture's holy symbol on the top instead of a flag.
 * @returns {Part[]}
 */
export function roundTower(D, o = {}) {
	const r = o.r ?? 6,
		h = (o.h ?? 30) * D.stature,
		ry = r * 0.34,
		b = bowAmt(D.towerBow),
		// Concave (elven) towers flare at the foot and narrow as they rise.
		top = r * (1 - (b > 0 ? Math.max(D.taper, 0.42 * Math.min(1, D.towerBow)) : D.taper));
	const { roof, crenel } = towerTop(D, o.roof);
	/** @type {Pt} */ const mid = [0, h / 2];
	// Corbelled body: from the belt up to the parapet, the walls widen via
	// a 45° slope and then stay flared. `D.towerCorbel` is the share of the
	// tower's height occupied by the corbel, measured down from the top —
	// 0 means no corbel, 1 means the whole tower is the slope. Orthogonal
	// to roof style: any cap can sit on a corbelled or straight body.
	const corbelAmount = Math.max(0, Math.min(1, D.towerCorbel ?? 0));
	const corbelOvMax = Math.max(1.6, r * 0.26);
	const corbelBelt = (1 - corbelAmount) * h;
	// Project outward by the fixed max, clamped to the room available above
	// the belt — can't rise past the parapet.
	const corbelOv = Math.min(corbelOvMax, Math.max(0, h - corbelBelt));
	const corbel = corbelOv > 0.01;
	const topCorbel = top + corbelOv;
	const body = corbel
		? /** @type {Poly} */ ([
				...ell(0, 0, r, ry, 180, 360),
				...sag([r, 0], [top, corbelBelt], [0, corbelBelt / 2], b).slice(1),
				[topCorbel, corbelBelt + corbelOv], // 45° slope out
				[topCorbel, h], // vertical to top
				[-topCorbel, h],
				[-topCorbel, corbelBelt + corbelOv],
				[-top, corbelBelt],
				...sag([-top, corbelBelt], [-r, 0], [0, corbelBelt / 2], b).slice(1, -1),
			])
		: /** @type {Poly} */ ([
				...ell(0, 0, r, ry, 180, 360),
				...sag([r, 0], [top, h], mid, b).slice(1),
				...sag([-top, h], [-r, 0], mid, b).slice(0, -1),
			]);
	/** @type {Poly[]} */
	const bodySolids = [body];
	// A top ellipse closes the corbelled deck so the parapet reads as a disc
	// (otherwise the cone sits on a flat line without the oblique rim).
	if (corbel) {
		bodySolids.push([
			...ell(0, h, topCorbel, ry * 1.1, 180, 360),
			...ell(0, h, topCorbel, ry * 1.1, 0, 180).slice(1),
		]);
	}
	// Shade reaches to the wider radius when corbelled, so the 45° outer
	// slope and the parapet both carry the cylindrical shading.
	const shadeR = corbel ? topCorbel : r;
	// Window follows the culture's style. Height varies — compute conservatively
	// for the straddle check so no shape crosses the corbel bend.
	const winS = D.window === 'arched' || D.window === 'lancet' ? 4.4 : 4;
	const winH =
		D.window === 'arched'
			? winS * 1.5
			: D.window === 'lancet'
				? winS * 1.6
				: D.window === 'slit'
					? winS * 1.4
					: winS;
	const winY = clearCorbel(h * 0.55, winH, corbelBelt, corbelOv);
	// Bell towers and clock towers: a door at the foot, and either a bell
	// chamber or a clock face near the top — each clear of the corbel bend.
	const steeple = o.belfry || o.clock;
	const belfryY = clearCorbel(h - 9.5, 7.5, corbelBelt, corbelOv);
	const dialR = Math.min(r * 0.62, 3.6);
	// The dial sits clear below the cap's front rim (h − ry).
	const dialY = clearCorbel(h - ry - 1.4 - dialR * 2, dialR * 2, corbelBelt, corbelOv) + dialR;
	/** @type {Poly[]} */
	const openings = steeple
		? [
				archOpening(0, -ry * 0.85, 4, 7),
				o.clock
					? opening(D, 0, clearCorbel(h * 0.42, winH, corbelBelt, corbelOv), winS)
					: archOpening(0, belfryY, 4.4, 7.5),
			]
		: [opening(D, -r * 0.35, winY, winS)];
	/** @type {Part[]} */
	const parts = [
		{
			solid: bodySolids,
			shadeArea: rect(shadeR * 0.3, -ry - 2, shadeR * 2, h + ry + 4),
			shadeLines: cylinderHatch(shadeR, -ry - 1, h + 1, D.hatch),
			lines: D.masonry ? roundCourses(Math.max(r, topCorbel) + 1, ry, 0, h) : [],
			fills: openings,
			cuts: o.belfry && !o.clock ? bellCuts(0, belfryY + 1.9) : [],
		},
		...(o.clock ? clockFace(0, dialY, dialR) : []),
	];
	// Crenellated top: a short parapet ring corbelled out from the body top
	// on its own 45° slope — the same look as the body corbel — with merlons
	// round its rim. A cap sits on it (its crenels showing as dark slots under
	// the eave); with no cap the merlons stand free and the flag flies from
	// the platform. Caps sit at `capY` on radius `capR` either way.
	let capY = h,
		capR = topCorbel;
	const flies = D.flags && o.flags !== false && !o.finial;
	/**
	 * Flag or finial on the uppermost point `tip` of the top, the cap
	 * (outline `cap`) under it: placed for where the cap's tip is drawn.
	 * @param {Pt} tip @param {number} drop @param {number} [socket]
	 * @param {Poly[]} [cap]
	 */
	const crown = (tip, drop, socket = 0, cap = []) => {
		if (o.finial && socket) seat(parts, D.symbol, symbolSeat(D, cap, tip), socket);
		else if (o.finial) parts.push(...symbolAt(D.symbol, symbolSeat(D, cap, tip)));
		else if (flies) parts.unshift(...flag(D, tip[0], flagFoot(D, cap, tip, drop)));
	};
	if (crenel) {
		const ov = Math.max(0.8, r * 0.2),
			band = Math.max(3, r);
		const R = topCorbel + ov,
			y1 = h + ov,
			y2 = y1 + band;
		const capped = roof !== 'none';
		/** @type {Poly} */
		const ring = [
			...ell(0, h, topCorbel, ry, 180, 360),
			...(capped
				? [/** @type {Pt} */ ([R, y1]), /** @type {Pt} */ ([R, y2]), /** @type {Pt} */ ([-R, y2])]
				: crenellated(-R, R, y1, y2, { merlon: 2.4, notch: Math.min(2, band * 0.45) }).slice(1)),
			[-R, y1],
		];
		/** @type {Poly[]} */
		const slots = [];
		if (capped)
			// Crenels between merlons, seen as dark slots under the cap's rim.
			for (let a = 215; a <= 325; a += 22) {
				const t = (a * Math.PI) / 180;
				const x = R * Math.cos(t),
					w = 1.1 * Math.abs(Math.sin(t)),
					rim = y2 + ry * Math.sin(t);
				slots.push(rect(x - w / 2, rim - band * 0.42, w, band * 0.42 + 0.6));
			}
		parts.push({
			solid: [ring],
			fills: slots,
			// The break where the 45° slope meets the upright band.
			lines: [
				{ pts: ell(0, y1, R, ry, 180, 360), w: THIN },
				...(D.masonry ? roundCourses(R + 0.5, ry, y1, y2) : []),
			],
			shadeArea: rect(R * 0.3, h - ry - 2, R * 2, y2 - h + ry + 4),
			shadeLines: cylinderHatch(R, h - ry - 1, y2 + 1, D.hatch),
		});
		if (!capped) {
			crown([0, y2], 2);
			return parts;
		}
		capY = y2;
		capR = R;
	}
	if (roof === 'onion') {
		const dome = onionDome(D, 0, capY, capR * 0.95);
		parts.push(...dome.parts);
		crown(dome.tip, 2, 0, solidsOf(dome.parts));
		return parts;
	}
	if (roof === 'dome') {
		const dome = hemiDome(0, capY, capR + 0.4, D.hatch);
		parts.push(dome.part);
		crown(dome.tip, 2, 0, dome.part.solid);
		return parts;
	}
	if (roof === 'lancet') {
		const cap = lancetCap(D, 0, capY, capR + 0.2);
		parts.push(cap.part);
		crown(cap.tip, 2, 3, cap.part.solid);
		return parts;
	}
	// Cone base sits on whatever is below — the crenellated top, or the
	// body's own top radius (`topCorbel` absorbs a corbel's 45° slope).
	const R = capR + 1.8;
	const rh = top * 2 * D.spire * 0.75;
	/** @type {Pt} */ const apex = [0, capY + rh];
	const sweep = D.concave * 0.8;
	/** @type {Poly} */
	const outline = [
		...ell(0, capY, R, ry, 180, 360),
		...sag([R, capY], apex, [0, capY], sweep).slice(1),
		...sag(apex, [-R, capY], [0, capY], sweep).slice(1, -1),
	];
	parts.push({
		solid: [outline],
		role: 'roof',
		shadeArea: rect(R * 0.25, capY - ry - 2, R * 2, rh + ry + 4),
		shadeLines: capHatch(0, R, capY - ry - 2, capY + rh + 2, D.hatch),
	});
	crown(apex, 1, 3, [outline]);
	return parts;
}

/**
 * Square tower (church tower / donjon): optionally crenellated at the top,
 * capped per the culture — a pyramid spire for cone, or onion, dome, lancet,
 * or nothing.
 * @param {Design} D
 * @param {{w?: number, h?: number, finial?: boolean, clock?: boolean, plain?: boolean}} [o]
 *   `finial`: top it with the culture's symbol; `clock`: a clock face instead
 *   of the belfry; `plain`: a dwelling's windows up the front instead (a
 *   tower house's).
 * @returns {Part[]}
 */
export function squareTower(D, o = {}) {
	const w = o.w ?? 10,
		h = (o.h ?? 28) * D.stature;
	const { roof, crenel } = towerTop(D);
	// A crenellated top's corbel and band (see below).
	const ctOv = Math.max(0.8, w * 0.12),
		ctBand = Math.max(3, w * 0.5);
	const depth = w * 0.8;
	const P = boxProjector(depth, D.perspective, crenel ? h + ctOv + ctBand : h);
	// Corbelled body: from the belt up, the walls widen by beltOv on every
	// side via a 45° slope. `D.towerCorbel` is the share of the tower's
	// height occupied by the corbel (measured down from the top) — 0 means
	// no corbel, 1 means the whole tower is the slope. Pyramid / onion /
	// dome above rises from the wider top.
	const corbelAmount = Math.max(0, Math.min(1, D.towerCorbel ?? 0));
	const beltOvMax = Math.max(1.4, w * 0.14);
	const beltY = (1 - corbelAmount) * h;
	const beltOv = Math.min(beltOvMax, Math.max(0, h - beltY));
	const corbel = beltOv > 0.01;
	const w2 = w / 2 + beltOv; // effective half-width at the top
	// Front wall: plain rect when straight; T-shape when corbelled.
	const frontSolid = corbel
		? /** @type {Poly} */ ([
				[-w / 2, 0],
				[w / 2, 0],
				[w / 2, beltY],
				[w2, beltY + beltOv],
				[w2, h],
				[-w2, h],
				[-w2, beltY + beltOv],
				[-w / 2, beltY],
			])
		: rect(-w / 2, 0, w, h);
	// Side (right-oblique) face: plain parallelogram when straight; T-shape
	// pushed back along the depth vector when corbelled.
	const side = corbel
		? /** @type {Poly} */ ([
				[w / 2, 0],
				P.back([w / 2, 0]),
				P.back([w / 2, beltY]),
				P.back([w2, beltY + beltOv]),
				P.back([w2, h]),
				[w2, h],
				[w2, beltY + beltOv],
				[w / 2, beltY],
			])
		: /** @type {Poly} */ ([[w / 2, 0], P.back([w / 2, 0]), P.back([w / 2, h]), [w / 2, h]]);
	// Keep every opening wholly below or above the corbel bend; straddling
	// kills the 3D read on the 45° slope.
	const belfryY = clearCorbel(h - 9.5, 7.5, beltY, beltOv);
	const clockWinS = D.window === 'arched' || D.window === 'lancet' ? 4.4 : 4;
	const clockWinH =
		D.window === 'arched'
			? clockWinS * 1.5
			: D.window === 'lancet'
				? clockWinS * 1.6
				: D.window === 'slit'
					? clockWinS * 1.4
					: clockWinS;
	const clockWinY = clearCorbel(h * 0.45, clockWinH, beltY, beltOv);
	/** @type {Part[]} */
	const parts = [
		{
			solid: [side],
			shaded: true,
			lines: [
				...hatch(side, 65, D.hatch),
				// Its stone, where the front is: below the corbel, and on
				// the widened top above it.
				...(D.masonry
					? corbel
						? [...faceCourses(P, w / 2, 0, beltY), ...faceCourses(P, w2, beltY + beltOv, h)]
						: faceCourses(P, w / 2, 0, h)
					: []),
			],
		},
		{
			solid: [frontSolid],
			fills: o.plain
				? [
						archOpening(0, 0, 4, 7),
						opening(D, 0, clearCorbel(h * 0.42, 3.4, beltY, beltOv), 2.6),
						opening(D, 0, clearCorbel(h * 0.7, 3.4, beltY, beltOv), 2.6),
					]
				: o.clock
					? [archOpening(0, 0, 4, 7), opening(D, 0, clockWinY, clockWinS)]
					: [archOpening(0, 0, 4, 7), archOpening(0, belfryY, 4.4, 7.5)],
			cuts: o.clock || o.plain ? [] : bellCuts(0, belfryY + 1.9),
			lines: D.masonry ? stoneCourses(-w / 2, w / 2, 0, h) : [],
		},
		...(o.clock ? clockFace(0, h - w * 0.42, w * 0.3) : []),
	];
	// Crenellated top: a parapet band corbelled out on its own 45° slope, as
	// on round towers. A cap then sits on it, its crenels showing as dark
	// slots under the eave. Bare, it's a parapet ring round a walk set below
	// its crenels: the front and right walls' outer faces crenellated, the
	// back and left walls' inner faces (in shadow) rising from the walk with
	// merlons of their own. Caps sit at `topY` on half-width `topW`.
	let topY = h,
		topW = w2;
	if (crenel) {
		const band = ctBand;
		const w3 = w2 + ctOv,
			y1 = h + ctOv,
			y2 = y1 + band;
		const capped = roof !== 'none';
		const notch = Math.min(2, band * 0.45);
		/** @type {Poly} */
		const ctFront = [
			[-w2, h],
			[w2, h],
			...(capped
				? /** @type {Pt[]} */ ([
						[w3, y1],
						[w3, y2],
						[-w3, y2],
					])
				: crenellated(-w3, w3, y1, y2, { merlon: 2.2, notch }).slice(1)),
			[-w3, y1],
		];
		/** A side wall from `yBase` up, crenellated, at x = `fx`, front to
		 *  back (crenellated() run along the depth). @param {number} fx
		 *  @param {number} yBase */
		const sideWall = (fx, yBase) =>
			P.face(crenellated(0, depth, yBase, y2, { merlon: 1.8, notch }), fx, 0, 0);
		/** @type {Poly} */
		const ctSide = capped
			? [[w2, h], P.back([w2, h]), P.back([w3, y1]), P.back([w3, y2]), [w3, y2], [w3, y1]]
			: // The band's crenellated top runs back → front from its back corner.
				[[w2, h], P.back([w2, h]), ...sideWall(w3, y1).slice(1), [w3, y1]];
		/** @type {Part[]} */
		const walk = [];
		if (!capped) {
			// The walk, below the crenels, then the inner faces rising from it
			// (in shadow): the back wall's, and the left's. The symbol stands
			// on the walk, behind the front wall.
			const yd = y2 - notch * 1.6,
				sb = P.scale(1);
			const BL = P.back([-w3, yd]),
				BR = P.back([w3, yd]);
			const back = crenellated(BL[0], BR[0], BL[1], P.back([0, y2])[1], {
				merlon: 2.2 * sb,
				notch: notch * sb,
			});
			const left = sideWall(-w3, yd);
			parts.push(
				{ solid: [back], shaded: true, lines: hatch(back, 65, D.hatch) },
				{ solid: [[[-w3, yd], [w3, yd], BR, BL]] },
			);
			if (o.finial) parts.push(...symbolAt(D.symbol, P.at([0, yd], 0.5)));
			walk.push({ solid: [left], shaded: true, lines: hatch(left, 65, D.hatch) });
		}
		/** @type {Poly[]} */
		const slots = [];
		if (capped)
			for (let x = -w3 + 1.5; x < w3 - 0.9; x += 2.4)
				slots.push(rect(x - 0.5, y2 - band * 0.42, 1, band * 0.42 + 0.6));
		parts.push(
			...walk,
			{ solid: [ctSide], shaded: true, lines: hatch(ctSide, 65, D.hatch) },
			{
				solid: [ctFront],
				fills: slots,
				// The break where the 45° slope meets the upright band.
				lines: [seg([-w3, y1], [w3, y1], THIN)],
			},
		);
		if (!capped) return parts;
		topY = y2;
		topW = w3;
	}
	// Pyramid corners use `topW` — the tower top, or its crenellated band —
	// so the pyramid base always matches what it sits on.
	const ov = corbel || crenel ? 0 : 1;
	/** @type {Pt} */ const fl = [-topW - ov, topY];
	/** @type {Pt} */ const fr = [topW + ov, topY];
	const br = P.back(fr);
	const bl = P.back(fl);
	const apex = P.at([0, topY + w * D.spire], 0.5);
	// The spire faces sag toward a point under the top's centre, level with
	// the front eave below it.
	const c = /** @type {Pt} */ ([P.at([0, topY], 0.5)[0], topY]);
	/** @type {Poly} */
	const flatTop = tuckedTop(
		[-topW, topY],
		[topW, topY],
		P.back([topW, topY]),
		P.back([-topW, topY]),
	);
	/** @type {Poly} */
	const sideFace = [
		fr,
		br,
		...sag(br, apex, c, D.concave).slice(1),
		...sag(apex, fr, c, D.concave).slice(1, -1),
	];
	// Deck at the top — fills the oblique top so the softened corners where
	// front, side and roof meet don't leave a sliver of background showing;
	// tucked behind the walls, as a capped top is.
	if (corbel && !crenel) parts.unshift({ solid: [tuckedTop(fl, fr, br, bl)], role: 'roof' });
	const deck = !corbel || crenel;
	const cap = roundCap(D, roof, P.at([0, topY], 0.5), topW * P.scale(0.5));
	if (cap) {
		// Drawn level, as on a round tower, and BEHIND the walls: their top
		// edges trim its base to the top, so it sits on it, not over its edge.
		const capParts = [...cap.parts];
		const at = symbolSeat(D, solidsOf(cap.parts), cap.tip);
		if (o.finial && cap.socket) seat(capParts, D.symbol, at, cap.socket);
		else if (o.finial) capParts.push(...symbolAt(D.symbol, at));
		// After a corbelled top's deck (parts[0]), which it stands on.
		parts.splice(
			corbel && !crenel ? 1 : 0,
			0,
			...(deck ? [{ solid: [flatTop] }] : []),
			...capParts,
		);
		return parts;
	}
	// Pyramid (the cone cap on a square tower), one part so the apex closes.
	const ridge = sag(fr, apex, c, D.concave);
	/** @type {Poly} */
	const frontFace = [fl, ...ridge, ...sag(apex, fl, c, D.concave).slice(1, -1)];
	parts.push(pyramid(frontFace, sideFace, ridge, 'roof', D.hatch));
	if (o.finial) seat(parts, D.symbol, symbolSeat(D, [frontFace, sideFace], apex), 3);
	return parts;
}

/**
 * A landmark tower — church and cathedral towers, the clock tower, a village
 * bell tower — square or round per the culture's `steeple`, with the
 * culture's cap and crenellated top either way.
 * @param {Design} D
 * @param {{w?: number, h?: number, finial?: boolean, clock?: boolean}} [o]
 * @returns {Part[]}
 */
export function belfry(D, o = {}) {
	if (D.steeple !== 'round') return squareTower(D, o);
	return roundTower(D, {
		r: (o.w ?? 10) / 2,
		h: o.h ?? 28,
		belfry: !o.clock,
		clock: o.clock,
		finial: o.finial,
		flags: false,
	});
}

/** Gate tower width and depth (world units). */
const GATE_W = 11,
	GATE_D = 5;

/**
 * Seat a gate tower astride its wall: the front line `y0` that puts the
 * wall's ground line (`wallY(x)`) across the middle of the tower's receding
 * right face, and the `x` where it crosses — where the wall to the right
 * meets the tower. (Bisection: the face's mid-foot moves back as y0 does.)
 * @param {Design} D
 * @param {number} h the tower's height (as passed to gateTower)
 * @param {(x: number) => number} wallY
 * @returns {{y0: number, x: number}}
 */
function gateSeat(D, h, wallY) {
	const midFoot = (/** @type {number} */ y0) => {
		const P = boxProjector(GATE_D, D.perspective, y0 + h);
		const B = P.back([GATE_W / 2, y0]);
		return /** @type {Pt} */ ([(GATE_W / 2 + B[0]) / 2, (y0 + B[1]) / 2]);
	};
	let lo = wallY(GATE_W / 2) - 8,
		hi = wallY(GATE_W / 2);
	for (let i = 0; i < 30; i++) {
		const mid = (lo + hi) / 2;
		const m = midFoot(mid);
		if (m[1] > wallY(m[0])) hi = mid;
		else lo = mid;
	}
	const y0 = (lo + hi) / 2;
	return { y0, x: midFoot(y0)[0] };
}

/**
 * Square gate tower: lit front with an arch, shaded right side. Stone
 * towers get merlons; wooden ones (palisades) a row of sharpened planks.
 * @param {Design} D
 * @param {number} y0
 * @param {number} h
 * @param {boolean} wood
 * @returns {Part[]}
 */
function gateTower(D, y0, h, wood) {
	const w = GATE_W;
	const P = boxProjector(GATE_D, D.perspective, y0 + h);
	const side = /** @type {Poly} */ ([
		[w / 2, y0],
		P.back([w / 2, y0]),
		P.back([w / 2, y0 + h]),
		[w / 2, y0 + h],
	]);
	/** @type {Poly} */
	const front = wood
		? [
				[-w / 2, y0],
				[w / 2, y0],
				[w / 2, y0 + h],
				[-w / 2, y0 + h],
			]
		: crenellated(-w / 2, w / 2, y0, y0 + h, { merlon: 2.2, notch: 2 });
	// A wooden gate takes the palisade's plank pattern.
	const role = wood ? /** @type {const} */ ('wall-wood') : undefined;
	// Banner is planted on whatever caps the gate: the dome tip or the
	// pyramid apex (set in the branches below).
	/** @type {Pt} */
	let flagAt;
	/** @type {Part[]} */
	const parts = [
		{
			solid: [side],
			role,
			shaded: true,
			lines: [
				...hatch(side, 65, D.hatch),
				...(D.masonry && !wood ? faceCourses(P, w / 2, y0, y0 + h) : []),
			],
		},
		{
			solid: [front],
			role,
			fills: [archOpening(0, y0, 5.6, Math.min(8.5, h * 0.7))],
			lines: D.masonry && !wood ? stoneCourses(-w / 2, w / 2, y0, y0 + h) : [],
		},
	];
	// Every gate gets a sheltered cap: dome in dome culture, otherwise a
	// modest pyramid roof. Stone gates keep their crenellated parapet below
	// the roof as a decorative band; wooden gates already had their
	// sharpened-palisade crown replaced with a flat top. The roof's own
	// role is the palisade's plank pattern on wooden gates, 'roof' on stone gates (so the stone
	// gatehouse's cap takes the marker colour, matching every other roof).
	const yTop = y0 + h;
	parts.unshift({
		// Its front is crenellated (merlons GATE_W / 5 wide): tucked at the
		// corners only.
		solid: [
			tuckedTop([-w / 2, yTop], [w / 2, yTop], P.back([w / 2, yTop]), P.back([-w / 2, yTop]), {
				k: w / 5,
			}),
		],
	});
	if (D.towerRoof === 'dome') {
		// Level, behind the walls (after the top), their top edges trimming
		// its base.
		const [dx, dy] = P.at([0, yTop], 0.5);
		const dome = hemiDome(dx, dy, w * 0.42 * P.scale(0.5), D.hatch);
		parts.splice(1, 0, dome.part);
		flagAt = [dome.tip[0], flagFoot(D, dome.part.solid, dome.tip, 1.5)];
	} else {
		const ov = 1.2,
			rh = w * 0.55;
		const roofRole = wood ? /** @type {const} */ ('wall-wood') : /** @type {const} */ ('roof');
		/** @type {Pt} */ const fL = [-w / 2 - ov, yTop];
		/** @type {Pt} */ const fR = [w / 2 + ov, yTop];
		const bR = P.back(fR);
		const apex = P.at([0, yTop + rh], 0.5);
		const frontRoof = /** @type {Poly} */ ([fL, fR, apex]);
		const sideRoof = /** @type {Poly} */ ([fR, bR, apex]);
		parts.push(pyramid(frontRoof, sideRoof, [fR, apex], roofRole, D.hatch));
		flagAt = [apex[0], flagFoot(D, [frontRoof, sideRoof], apex, 1)];
	}
	// Banner flies in front of everything so it reads clearly against the cap.
	if (D.flags) parts.push(...flag(D, flagAt[0], flagAt[1]));
	return parts;
}

/**
 * @typedef {{piece: Part[], x?: number, y?: number, s?: number, flip?: boolean, ship?: boolean,
 *   wall?: boolean, wallShare?: number, built?: 'stone' | 'timber'}} Placed  `ship`: the
 *   harbour's caravel; `wall`: an enclosure-wall face (ruins breach it rather than crumble it),
 *   `wallShare` its share of the run; `built`: what a settlement's building is built of — in a
 *   ruin its stone outlasts its timber
 */

/**
 * Ring wall around a settlement, seen from above-front, in the culture's
 * style and of `o.type` (default stone). Returns placed pieces in two batches: `back` goes
 * BEHIND the buildings (the wall's far half and the towers on it), `front`
 * goes IN FRONT (near half, gate, near towers) — already depth-sorted.
 * @param {Design} D
 * `shape` 'square' (the recipe's `wallShape`; round by default) switches
 * to a square enclosure — see squareWall().
 * @param {Design} D
 * @param {{rx?: number, ry?: number, h?: number, type?: WallType, towers?: number, shape?: 'round' | 'square'}} [o]
 * @returns {{back: Placed[], front: Placed[]}}
 */
export function ringWall(D, o = {}) {
	// A post-and-rail fence isn't a wall at all: open, low, no towers.
	if (o.type === 'fence') return fenceWall(D, o);
	if (o.shape === 'square') return squareWall(D, o);
	const type = o.type ?? 'stone';
	const mat = material(type);
	const wood = mat.soft;
	const rx = o.rx ?? 40,
		ry = o.ry ?? 14,
		h = (o.h ?? 9) * (wood ? mat.h : D.wallH) * D.stature;
	const role = mat.role;
	const flank = rect(rx * 0.4, -ry - 2, rx, h + 2 * ry + 8);
	// Posts the wall top spans between: the gate at the front and each ring
	// tower (see below), in degrees.
	const nTowers = mat.towers ? (o.towers ?? D.wallTowers) : 0;
	const posts = [270];
	for (let i = 0; i < nTowers; i++) posts.push(270 + (360 * (i + 0.5)) / nTowers);
	posts.push(630);
	/** Wall height at angle `deg` — follows the culture's wall bow. */
	const hAt = (/** @type {number} */ deg) => {
		if (!bow(D)) return h;
		const a = ((((deg - 270) % 360) + 360) % 360) + 270;
		let i = 0;
		while (a > posts[i + 1]) i++;
		return spanH(D, h, (a - posts[i]) / (posts[i + 1] - posts[i]));
	};
	/** Top edge from angle a0 to a1 — sharpened stakes for a palisade. */
	const topEdge = (/** @type {number} */ a0, /** @type {number} */ a1) => {
		// One sharpened stake per STAKE units of arc (matching the plank pattern),
		// other crests every 4.5°.
		const n = Math.max(
			1,
			Math.round(
				mat.crest === 'stake'
					? (Math.abs(a1 - a0) * Math.PI * rx) / 180 / STAKE
					: Math.abs(a1 - a0) / 4.5,
			),
		);
		const at = (/** @type {number} */ i) => {
			const deg = a0 + ((a1 - a0) * i) / n;
			const a = (deg * Math.PI) / 180;
			return /** @type {Pt} */ ([rx * Math.cos(a), hAt(deg) + ry * Math.sin(a)]);
		};
		if (!wood) return Array.from({ length: n + 1 }, (_, i) => at(i));
		/** @type {Poly} */
		const pts = [];
		for (let i = 0; i <= n; i++) {
			pts.push(at(i));
			if (i < n) pts.push(...crest(mat, at(i), at(i + 1)));
		}
		return pts;
	};
	/** Vertical seams: stake joints on a palisade, light shading on stone. */
	const seams = (/** @type {number} */ a0, /** @type {number} */ a1) => {
		/** @type {Line[]} */
		const out = [];
		if (!mat.seams && !mat.hachure) return out;
		for (let t = a0; t <= a1; t += mat.hachure ? 3 : 4.5) {
			const a = (t * Math.PI) / 180;
			const x = rx * Math.cos(a),
				y = ry * Math.sin(a);
			// Hachures: short downhill ticks from the bank's crest.
			out.push({
				pts: mat.hachure
					? [
							[x, y + h + 1],
							[x, y + h * 0.35],
						]
					: [
							[x, y - 1],
							[x, y + h + 3],
						],
				w: THIN,
				role: TEXTURE,
			});
		}
		return out;
	};
	// A flat tile can't follow the ring as it curves away, so stone and
	// palisade rings draw their texture as lines round the ring — courses
	// with joints, or plank seams, spaced evenly round it so they bunch
	// toward the sides as the wall foreshortens (as on round towers) — over
	// a plain body tile (the -ring roles in patterns.js).
	/** @type {Record<string, Part['role']>} */
	const RING_ROLE = {
		'wall-stone': 'wall-stone-ring',
		'wall-wood': 'wall-wood-ring',
		'wall-hedge': 'wall-hedge-ring',
		'wall-reef': 'wall-reef-ring',
		'wall-earth': 'wall-earth-ring',
		'wall-bone': 'wall-bone-ring',
	};
	const faceRole = (role && RING_ROLE[role]) ?? role;
	/** Degrees round the ring per 4.4-unit stone. */
	const stoneStep = (4.4 / rx / Math.PI) * 180;
	/** The ring's own texture between angles a0 and a1 (lines; clipped to the face). */
	const texture = (/** @type {number} */ a0, /** @type {number} */ a1) => {
		/** @type {Line[]} */
		const out = [];
		const at = (/** @type {number} */ deg, /** @type {number} */ y) =>
			/** @type {Pt} */ ([rx * Math.cos(rad(deg)), ry * Math.sin(rad(deg)) + y]);
		// The wall's tallest point over the span (a bow can crest it above h).
		let top = 0;
		for (let k = 0; k <= 8; k++) top = Math.max(top, hAt(a0 + ((a1 - a0) * k) / 8));
		// Earth heaps its mounds up to ~1.2× the wall line.
		top = (faceRole === 'wall-earth-ring' ? top * 1.3 : top) + 1;
		if (faceRole === 'wall-stone-ring') {
			for (let c = 2.4, row = 0; c < top + 2.4; c += 2.4, row++) {
				if (c < top)
					out.push({
						pts: ell(0, c, rx, ry, a0, a1, Math.max(4, Math.ceil((a1 - a0) / 3))),
						w: 0.45,
						role: TEXTURE,
					});
				const off = row % 2 ? stoneStep / 2 : 0;
				for (let a = Math.ceil((a0 - off) / stoneStep) * stoneStep + off; a <= a1; a += stoneStep)
					// Near the sides, where the wall turns away, joints would crowd
					// closer than ~1.3 units on screen: leave those out.
					if (Math.abs(Math.sin(rad(a))) > 0.3)
						out.push({ pts: [at(a, c - 2.4), at(a, c)], w: 0.45, role: TEXTURE });
			}
		} else if (faceRole && faceRole in RING_TEXTURES) {
			// An irregular texture (hedge, coral): the tile's line-work laid
			// end to end round the ring by arc length, row on row up the wall.
			const tex = RING_TEXTURES[/** @type {keyof typeof RING_TEXTURES} */ (faceRole)];
			const T = tex.size;
			const u0 = rad(a0) * rx,
				u1 = rad(a1) * rx;
			for (let i = Math.floor(u0 / T); i * T < u1; i++)
				for (let j = 0; j * T < top; j++)
					for (const l of tex.lines) {
						if (i * T + l.x0 > u1 + 1 || i * T + l.x1 < u0 - 1 || j * T + l.y0 > top) continue;
						out.push({
							pts: l.pts.map(([x, y]) => {
								const a = (i * T + x) / rx;
								return /** @type {Pt} */ ([rx * Math.cos(a), ry * Math.sin(a) + j * T + y]);
							}),
							w: l.w,
							round: 'round' in l ? l.round : undefined,
							role: /** @type {Part['role']} */ (l.role),
						});
					}
		} else if (faceRole === 'wall-wood-ring') {
			// A seam at each notch between the stake tips topEdge() draws.
			const n = Math.max(1, Math.round((Math.abs(a1 - a0) * Math.PI * rx) / 180 / STAKE));
			for (let i = 1; i < n; i++) {
				const a = a0 + ((a1 - a0) * i) / n;
				out.push({ pts: [at(a, -1), at(a, hAt(a) + 3)], w: 0.45, role: TEXTURE });
			}
		}
		return out;
	};
	// The ring is cut into segments at its towers so towers and wall can be
	// depth-sorted together: a tower then sits behind the stretch of wall
	// that curves nearer the viewer than it, and in front of the stretch
	// that runs away from it — the wall comes into the tower naturally.
	const gk = gateKind(type, D);
	const twin = gk === 'twin';
	const archGate = gk === 'jawbone' || gk === 'arch' || twin;
	/** Ring towers (degrees), spaced round from the gate at the front. */
	const towerAngles = Array.from(
		{ length: nTowers },
		(_, i) => (270 + (360 * (i + 0.5)) / nTowers) % 360,
	);
	const twinAngles = twin ? [262, 278] : [];
	const rad = (/** @type {number} */ deg) => (deg * Math.PI) / 180;
	/** Outer face between angles a0 < a1, both within one half of the ring. */
	const facePoly = (/** @type {number} */ a0, /** @type {number} */ a1) =>
		/** @type {Poly} */ ([...topEdge(a0, a1), ...ell(0, 0, rx, ry, a1, a0)]);
	// Elven walls flare at the foot: a skirt from part-way up the outer face
	// out to a wider foot ring, its ends curving like a tower's flared base.
	const F = Math.max(0, D.wallBow) * 2.6,
		sh = h * 0.45;
	const flareSeg = (/** @type {number} */ a0, /** @type {number} */ a1) => {
		/** @type {Poly} */
		const poly = [...ell(0, sh, rx, ry, a0, a1)];
		if (a1 === 360) poly.push(...sag([rx, sh], [rx + F, 0], [rx, 0], 0.35).slice(1, -1));
		poly.push(...ell(0, 0, rx + F, ry + F * 0.34, a1, a0));
		if (a0 === 180) poly.push(...sag([-rx - F, 0], [-rx, sh], [-rx, 0], 0.35).slice(1, -1));
		return poly;
	};
	// The front's shaded right flank takes the towers' diagonal hatch: one
	// field for the whole flank, clipped to each segment's box below, so the
	// strokes run on unbroken from segment to segment.
	const flankHatch = hatch(flank, 55, D.hatch, SHADE_W);
	/** The flank hatch inside the box of the outer face from a0 to a1. */
	const flankShade = (/** @type {number} */ a0, /** @type {number} */ a1) => {
		const box = facePoly(a0, a1);
		const xs = box.map((p) => p[0]),
			ys = box.map((p) => p[1]);
		const x0 = Math.max(Math.min(...xs) - F, flank[0][0]) - 1,
			x1 = Math.max(...xs) + F + 1,
			y0 = Math.min(...ys) - 1,
			y1 = Math.max(...ys) + 1;
		/** @type {Line[]} */
		const out = [];
		if (x1 <= x0) return out;
		for (const l of flankHatch) {
			const seg = clipToBox(l.pts, x0, y0, x1, y1);
			if (seg) out.push({ ...l, pts: seg });
		}
		return out;
	};
	// One hatch field for the whole back face, so it runs on unbroken
	// across the segments (each clips it to its own face).
	const backHatch = hatch(
		/** @type {Poly} */ ([...topEdge(0, 180), ...ell(0, 0, rx, ry, 180, 0)]),
		55,
		D.hatch,
	);
	/** Radius of the tower standing at angle `a`, if any (towers at 0° also
	 *  stand at 360°). */
	const towerR = (/** @type {number} */ a) => {
		const m = ((a % 360) + 360) % 360;
		if (towerAngles.some((t) => Math.abs(t - m) < 0.01)) return 5;
		if (twinAngles.some((t) => Math.abs(t - m) < 0.01)) return 4.2;
		return 0;
	};
	/**
	 * Pull a segment end that meets a tower back to the tower's edge when the
	 * segment draws IN FRONT of that tower (the tower is the further of the
	 * two): the wall then abuts the tower and overlaps it only slightly,
	 * rather than painting across its whole flank.
	 */
	const trim = (/** @type {number} */ end, /** @type {number} */ mid) => {
		const r = towerR(end);
		if (!r || Math.sin(rad(end)) <= Math.sin(rad(mid))) return end;
		const d = ((r * 0.9) / (rx * Math.PI)) * 180;
		return end + Math.sign(mid - end) * d;
	};
	/** Segment edges for one half: its ends plus the posts inside it. */
	const cuts = (
		/** @type {number} */ lo,
		/** @type {number} */ hi,
		/** @type {number[]} */ posts,
	) => [lo, ...posts.filter((a) => a > lo && a < hi).sort((p, q) => p - q), hi];
	/**
	 * Earthworks: a run of rounded dirt mounds between angles a0 and a1,
	 * each overlapping its neighbours so they read as one heaped bank. Each
	 * mound is its own part (outline, right-flank shade and hatching), drawn
	 * far to near so the nearer mound overlaps the one behind.
	 */
	const moundParts = (
		/** @type {number} */ a0,
		/** @type {number} */ a1,
		/** @type {Partial<Part>} */ look,
	) => {
		const step = (7 / (rx * Math.PI)) * 180; // ~7 units of ring per heap
		const n = Math.max(1, Math.round((a1 - a0) / step));
		const st = (a1 - a0) / n;
		const hb = h * 0.5; // the bank's continuous lower course
		/** @type {Poly} */
		const body = [...ell(0, hb, rx, ry, a0, a1), ...ell(0, 0, rx, ry, a1, a0)];
		return bulwark(
			D,
			Array.from({ length: n }, (_, i) => {
				const c = a0 + st * (i + 0.5);
				return /** @type {[number, number, number]} */ ([
					rx * Math.cos(rad(c)),
					ry * Math.sin(rad(c)),
					hAt(c),
				]);
			}),
			body,
			look,
		);
	};
	/** Draw-order key: further back (larger y) draws first. @type {{k: number, item: Placed}[]} */
	const backList = [];
	/** @type {{k: number, item: Placed}[]} */
	const frontList = [];
	const towerPiece = (/** @type {number} */ r, /** @type {number} */ th) =>
		roundTower(D, { r, h: th, flags: D.flourish > 0.7 });

	// Back half: inner faces, in shadow.
	const bc = cuts(0, 180, towerAngles);
	for (let i = 0; i + 1 < bc.length; i++) {
		const mid = (bc[i] + bc[i + 1]) / 2;
		const [a0, a1] = [trim(bc[i], mid), trim(bc[i + 1], mid)];
		backList.push({
			k: ry * Math.sin(rad(mid)),
			item: {
				piece:
					mat.crest === 'mound'
						? moundParts(a0, a1, { role: faceRole, shaded: true, lines: texture(a0, a1) })
						: [
								{
									solid: [facePoly(a0, a1)],
									role: faceRole,
									shaded: true,
									lines: [...backHatch, ...seams(a0, a1), ...texture(a0, a1)],
								},
							],
				wall: true,
				wallShare: (a1 - a0) / 180,
			},
		});
	}
	// Front half: outer faces, lit on the left and shaded on the right flank.
	// A gate tower stands astride the wall: the ring is cut where the wall
	// meets the middle of its right face, and the stretch from there on is
	// drawn after the tower, so the wall runs into the tower's side rather
	// than out from behind it. (The sliver between the gate and that point
	// sits behind the tower.)
	const gateH = h + (wood ? 6 : 9);
	const ringY = (/** @type {number} */ x) => -ry * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2));
	const seat = archGate ? null : gateSeat(D, gateH, ringY);
	const meet = seat ? 360 - (Math.acos(Math.min(1, seat.x / rx)) * 180) / Math.PI : 0;
	const fc = cuts(180, 360, [...towerAngles, ...twinAngles, ...(seat ? [270, meet] : [])]);
	for (let i = 0; i + 1 < fc.length; i++) {
		const mid = (fc[i] + fc[i + 1]) / 2;
		const [a0, a1] = [trim(fc[i], mid), trim(fc[i + 1], mid)];
		/** @type {Part[]} */
		const seg =
			mat.crest === 'mound'
				? moundParts(a0, a1, { role: faceRole, shadeArea: flank, lines: texture(a0, a1) })
				: [
						{
							solid: F ? [facePoly(a0, a1), flareSeg(a0, a1)] : [facePoly(a0, a1)],
							role: faceRole,
							shadeArea: flank,
							shadeLines: flankShade(a0, a1),
							lines: [...seams(a0, a1), ...texture(a0, a1)],
						},
					];
		if (archGate && a0 < 270 && a1 > 270)
			seg[0].fills = [archOpening(0, -ry, 6, Math.min(h * 0.85, 8))];
		if (!wood && D.merlons) {
			/** @type {Poly[]} */
			const merlons = [];
			for (let t = 195; t < 345; t += 9)
				if (t >= a0 && t < a1)
					merlons.push(
						rect(rx * Math.cos(rad(t)) - 1.1, hAt(t) + ry * Math.sin(rad(t)) - 0.4, 2.2, 2.6),
					);
			if (merlons.length) seg.push({ solid: merlons, role: faceRole, shadeArea: flank });
		}
		frontList.push({
			// The stretch that meets the gate tower's side draws after it.
			k: seat && fc[i] === meet ? -ry - 3 : ry * Math.sin(rad(mid)),
			item: { piece: seg, wall: true, wallShare: (a1 - a0) / 180 },
		});
	}
	// The gate, nearest of all.
	if (gk === 'jawbone') frontList.push({ k: -ry - 2, item: { piece: jawGate(-ry, h) } });
	else if (seat)
		frontList.push({
			k: -ry - 2,
			item: { piece: gateTower(D, seat.y0, gateH, wood) },
		});
	for (const a of twinAngles) {
		const y = ry * Math.sin(rad(a)) - 0.5;
		frontList.push({
			k: y,
			item: { piece: towerPiece(4.2, h + 7), x: rx * Math.cos(rad(a)) * 1.02, y },
		});
	}
	for (const a of towerAngles) {
		const y = ry * Math.sin(rad(a));
		(Math.sin(rad(a)) > 0 ? backList : frontList).push({
			k: y,
			item: { piece: towerPiece(5, h + 8), x: rx * Math.cos(rad(a)), y },
		});
	}
	const order = (/** @type {{k: number, item: Placed}[]} */ list) =>
		list.sort((p, q) => q.k - p.k).map((e) => e.item);
	return { back: order(backList), front: order(frontList) };
}

/**
 * The culture's holy symbol standing on a point (a spire apex or dome tip).
 * Deliberately not always a cross — Ironsworn's faiths are the table's own.
 * `socket` carries the post that far down into the point: softening rounds
 * (and so lowers) a sharp spire apex, which would otherwise leave the symbol
 * floating above it. A socketed symbol goes behind its cap (seat()), which
 * hides the post inside it.
 * @param {Design['symbol']} kind
 * @param {Pt} p
 * @param {number} [socket]
 * @returns {Part[]}
 */
function symbolAt(kind, p, socket = 0) {
	const parts = symbolShape(kind, p);
	if (!parts.length || !socket) return parts;
	/** @type {Line} */
	const post = { pts: [[p[0], p[1] - socket], p], w: 1.1 };
	return [{ ...parts[0], free: [...(parts[0].free ?? []), post] }, ...parts.slice(1)];
}

/**
 * Seat the holy symbol on the sharp tip of the cap just pushed (`parts`'
 * last part), its post `socket` deep, BEHIND the cap: the cap hides the
 * post inside it, so the post meets the tip as drawn — however far
 * softening rounds it down — and never shows as a line down the cap.
 * @param {Part[]} parts
 * @param {Design['symbol']} kind
 * @param {Pt} tip
 * @param {number} socket
 */
function seat(parts, kind, tip, socket) {
	parts.splice(parts.length - 1, 0, ...symbolAt(kind, tip, socket));
}

/**
 * The Varou's paw (the `claw` symbol): a pad and four clawed toes, as
 * offsets from the symbol's point, y up, about 6.2 wide and standing 1.6 up
 * its post. Flattened from Font Awesome Pro's "paw-claws" (Fonticons, Inc.,
 * commercial licence), its curves sampled three times each.
 */
// prettier-ignore
const PAW = /** @type {Poly[]} */ (
	[
		[[-0.67, 4.52], [-1.51, 3.87], [-2.26, 2.55], [-2.3, 2.43], [-2.32, 2.31], [-2.33, 2.17], [-2.25, 1.88], [-2.05, 1.68], [-1.76, 1.6], [-1.62, 1.61], [-1.48, 1.62], [-1.35, 1.65], [-0.28, 1.92], [-0.09, 1.95], [0.09, 1.95], [0.28, 1.92], [1.35, 1.65], [1.48, 1.62], [1.62, 1.61], [1.76, 1.6], [2.04, 1.68], [2.25, 1.88], [2.33, 2.18], [2.32, 2.31], [2.3, 2.43], [2.26, 2.55], [1.5, 3.87], [0.67, 4.52], [0, 4.7]],
		[[-2.96, 6.02], [-3.06, 5.91], [-3.1, 5.77], [-3.1, 4.89], [-3.08, 4.73], [-3.04, 4.56], [-2.96, 4.39], [-2.68, 4.07], [-2.34, 3.93], [-2.01, 3.99], [-1.79, 4.24], [-1.75, 4.61], [-1.88, 5.01], [-2.07, 5.24], [-2.28, 5.4], [-2.52, 5.47], [-2.52, 5.77], [-2.56, 5.91], [-2.66, 6.02], [-2.81, 6.06]],
		[[2.66, 6.02], [2.56, 5.91], [2.52, 5.77], [2.52, 5.47], [2.29, 5.4], [2.07, 5.24], [1.89, 5.01], [1.75, 4.61], [1.79, 4.24], [2.01, 3.99], [2.34, 3.93], [2.68, 4.08], [2.96, 4.39], [3.04, 4.56], [3.09, 4.73], [3.1, 4.89], [3.1, 5.77], [3.06, 5.91], [2.96, 6.02], [2.81, 6.06]],
		[[-1.6, 7.57], [-1.7, 7.46], [-1.74, 7.32], [-1.74, 6.25], [-1.74, 6.11], [-1.72, 5.97], [-1.68, 5.82], [-1.42, 5.38], [-1.06, 5.13], [-0.66, 5.12], [-0.34, 5.36], [-0.2, 5.78], [-0.26, 6.29], [-0.48, 6.69], [-0.8, 6.95], [-1.16, 7.02], [-1.16, 7.32], [-1.2, 7.46], [-1.31, 7.57], [-1.45, 7.61]],
		[[1.31, 7.57], [1.2, 7.46], [1.16, 7.32], [1.16, 7.02], [0.8, 6.95], [0.48, 6.69], [0.26, 6.29], [0.2, 5.78], [0.34, 5.36], [0.66, 5.12], [1.06, 5.13], [1.42, 5.38], [1.68, 5.82], [1.72, 5.97], [1.74, 6.11], [1.74, 6.25], [1.74, 7.32], [1.7, 7.46], [1.6, 7.57], [1.45, 7.61]],
	]
);

/**
 * The `skull` symbol: a head with its jaw's teeth (SKULL) and two eye
 * sockets, drawn in ink like windows (SKULL_EYES); offsets from the
 * symbol's point, y up, 5.6 wide and standing 1.8 up its post. Flattened
 * from Font Awesome Pro's "skull" (Fonticons, Inc., commercial licence).
 */
// prettier-ignore
const SKULL = /** @type {Poly} */ (
[[1.75, 2.73], [2.18, 3.13], [2.51, 3.62], [2.73, 4.17], [2.8, 4.77], [2.58, 5.8], [1.98, 6.63], [1.09, 7.19], [0, 7.4], [-1.09, 7.19], [-1.98, 6.63], [-2.58, 5.8], [-2.8, 4.77], [-2.73, 4.17], [-2.51, 3.62], [-2.18, 3.13], [-1.75, 2.73], [-1.75, 1.8], [-0.87, 1.8], [-0.87, 2.5], [-0.35, 2.5], [-0.35, 1.8], [0.35, 1.8], [0.35, 2.5], [0.88, 2.5], [0.88, 1.8], [1.75, 1.8]]
);
// prettier-ignore
const SKULL_EYES = /** @type {Poly[]} */ (
	[
		[[-1.69, 4.33], [-1.54, 4.11], [-1.32, 3.96], [-1.05, 3.9], [-0.78, 3.96], [-0.56, 4.11], [-0.41, 4.33], [-0.35, 4.6], [-0.41, 4.87], [-0.56, 5.09], [-0.78, 5.24], [-1.05, 5.3], [-1.32, 5.24], [-1.54, 5.09], [-1.69, 4.87], [-1.75, 4.6]],
		[[0.78, 5.24], [0.56, 5.09], [0.41, 4.87], [0.35, 4.6], [0.41, 4.33], [0.56, 4.11], [0.78, 3.96], [1.05, 3.9], [1.32, 3.96], [1.54, 4.11], [1.69, 4.33], [1.75, 4.6], [1.69, 4.87], [1.54, 5.09], [1.32, 5.24], [1.05, 5.3]],
	]
);

/**
 * The `flame` symbol: a flame (FLAME) with a pale core (FLAME_CORE, its
 * inner tongue); offsets from the symbol's point, y up, 4.8 wide and 6.4
 * tall, standing 1.8 up its post. Flattened from Font Awesome Pro's
 * "fire-flame" (Fonticons, Inc., commercial licence).
 */
// prettier-ignore
const FLAME = /** @type {Poly} */ (
[[2.26, 4.99], [1.88, 5.87], [1.41, 6.68], [0.86, 7.42], [0.21, 8.09], [-0.86, 7.42], [-1.41, 6.68], [-1.88, 5.87], [-2.25, 5.02], [-2.32, 4.8], [-2.36, 4.59], [-2.39, 4.39], [-2.4, 4.18], [-2.21, 3.25], [-1.69, 2.5], [-0.93, 1.99], [0, 1.8], [0.93, 1.99], [1.69, 2.5], [2.21, 3.25], [2.4, 4.18], [2.39, 4.39], [2.36, 4.59], [2.32, 4.8]]
);
// prettier-ignore
const FLAME_CORE = /** @type {Poly} */ (
[[-0.11, 6.25], [-0.19, 6.12], [-0.25, 5.99], [-0.29, 5.84], [-0.3, 5.69], [-0.28, 5.51], [-0.23, 5.33], [-0.14, 5.17], [-0.02, 5.03], [0.14, 4.86], [0.21, 4.78], [0.26, 4.68], [0.29, 4.58], [0.3, 4.48], [0.26, 4.26], [0.14, 4.09], [-0.04, 3.97], [-0.25, 3.93], [-0.46, 3.97], [-0.64, 4.09], [-0.76, 4.26], [-0.8, 4.48], [-1.04, 5.12], [-1.13, 5.02], [-1.24, 4.86], [-1.33, 4.69], [-1.38, 4.5], [-1.4, 4.2], [-1.29, 3.66], [-0.99, 3.21], [-0.55, 2.91], [0.04, 2.8], [0.57, 2.91], [1, 3.2], [1.29, 3.63], [1.4, 4.16], [1.37, 4.45], [1.29, 4.72], [1.15, 4.97], [0.97, 5.2], [0.2, 6.12], [-0.04, 6.35]]
);

/**
 * The \`droplet\` symbol (water): a drop (DROPLET) in the culture's water
 * colour with a pale glint (DROPLET_GLINT); offsets from the symbol's
 * point, y up, 4.5 wide and 6.2 tall, standing 1.8 up its post. Flattened
 * from Font Awesome Free's "droplet" (Fonticons, Inc., CC BY 4.0).
 */
// prettier-ignore
const DROPLET = /** @type {Poly} */ (
[[0.88, 1.98], [1.6, 2.46], [2.09, 3.18], [2.27, 4.07], [2.02, 5.03], [1.44, 6.16], [0.79, 7.19], [-0.3, 7.88], [-0.79, 7.19], [-1.44, 6.16], [-2.02, 5.03], [-2.27, 4.07], [-2.09, 3.18], [-1.6, 2.46], [-0.88, 1.98], [0, 1.8]]
);
// prettier-ignore
const DROPLET_GLINT = /** @type {Poly} */ (
[[-0.94, 4.16], [-0.97, 4.27], [-1.03, 4.36], [-1.12, 4.42], [-1.23, 4.44], [-1.34, 4.42], [-1.43, 4.36], [-1.49, 4.27], [-1.51, 4.16], [-1.38, 3.54], [-1.04, 3.03], [-0.53, 2.68], [0.09, 2.56], [0.2, 2.58], [0.29, 2.64], [0.36, 2.73], [0.38, 2.84], [0.36, 2.95], [0.29, 3.04], [0.2, 3.1], [0.09, 3.12], [-0.31, 3.2], [-0.64, 3.43], [-0.86, 3.76]]
);
/**
 * The \`diamond\` symbol (earth): a rounded diamond in the culture's earth
 * colour; offsets from the symbol's point, y up, 5.7 across, standing 1.7
 * up its post. Flattened from Font Awesome Free's "diamond" (Fonticons,
 * Inc., CC BY 4.0).
 */
// prettier-ignore
const DIAMOND = /** @type {Poly} */ (
[[-2.76, 4.93], [-2.82, 4.82], [-2.85, 4.69], [-2.87, 4.57], [-2.85, 4.44], [-2.82, 4.32], [-2.76, 4.21], [-2.68, 4.11], [-0.46, 1.89], [-0.36, 1.81], [-0.25, 1.75], [-0.13, 1.71], [0, 1.7], [0.13, 1.71], [0.25, 1.75], [0.36, 1.81], [0.46, 1.89], [2.68, 4.11], [2.76, 4.21], [2.82, 4.32], [2.85, 4.44], [2.87, 4.57], [2.85, 4.69], [2.82, 4.82], [2.76, 4.93], [2.68, 5.03], [0.46, 7.24], [0.36, 7.33], [0.25, 7.38], [0.13, 7.42], [0, 7.43], [-0.13, 7.42], [-0.25, 7.38], [-0.36, 7.33], [-0.46, 7.24], [-2.68, 5.03]]
);
/**
 * The \`hurricane\` symbol (air): a swirl (HURRICANE), pale as the walls,
 * with its eye in ink (HURRICANE_EYE) and a pale centre (HURRICANE_CORE);
 * offsets from the symbol's point, y up, 4.5 wide and 6 tall, standing 1.8
 * up its post. Flattened from Font Awesome Pro's "hurricane" (Fonticons,
 * Inc., commercial licence).
 */
// prettier-ignore
const HURRICANE = /** @type {Poly} */ (
[[-2.09, 4.46], [-1.61, 3.7], [-0.89, 3.17], [0, 2.93], [0, 1.8], [0.89, 2.04], [1.61, 2.58], [2.09, 3.33], [2.27, 4.25], [2.09, 5.16], [1.61, 5.92], [0.89, 6.45], [0, 6.69], [0, 7.82], [-0.89, 7.58], [-1.61, 7.04], [-2.09, 6.29], [-2.27, 5.37]]
);
// prettier-ignore
const HURRICANE_EYE = /** @type {Poly} */ (
[[1.13, 4.81], [1.04, 5.25], [0.8, 5.61], [0.44, 5.85], [0, 5.94], [-0.44, 5.85], [-0.8, 5.61], [-1.04, 5.25], [-1.13, 4.81], [-1.04, 4.37], [-0.8, 4.01], [-0.44, 3.76], [0, 3.67], [0.44, 3.76], [0.8, 4.01], [1.04, 4.37]]
);
// prettier-ignore
const HURRICANE_CORE = /** @type {Poly} */ (
[[-0.15, 5.15], [-0.27, 5.07], [-0.35, 4.95], [-0.38, 4.81], [-0.35, 4.66], [-0.27, 4.54], [-0.15, 4.46], [0, 4.43], [0.15, 4.46], [0.27, 4.54], [0.35, 4.66], [0.38, 4.81], [0.35, 4.95], [0.27, 5.07], [0.15, 5.15], [0, 5.18]]
);

/**
 * The `oakleaf` symbol (plants): an oak leaf in the culture's wood colour,
 * its stem running down into the post; offsets from the symbol's point, y
 * up, 5.3 wide and 6.8 tall, its stem's foot 0.8 up the post. Flattened
 * from Font Awesome Pro's "leaf-oak" (Fonticons, Inc., commercial licence).
 */
// prettier-ignore
const OAKLEAF = /** @type {Poly} */ (
[[-0.17, 7.57], [-0.32, 7.5], [-0.45, 7.4], [-0.55, 7.26], [-0.9, 6.88], [-1.17, 6.94], [-1.33, 6.96], [-1.49, 6.94], [-1.63, 6.88], [-1.76, 6.78], [-1.87, 6.62], [-1.93, 6.44], [-1.93, 6.25], [-1.88, 6.06], [-1.72, 5.36], [-1.82, 5.33], [-2.15, 5.33], [-2.34, 5.29], [-2.5, 5.19], [-2.6, 5.03], [-2.64, 4.84], [-2.63, 4.72], [-2.58, 4.61], [-2.52, 4.51], [-2.42, 4.43], [-1.78, 4], [-1.88, 3.63], [-2.04, 3.52], [-2.16, 3.38], [-2.24, 3.2], [-2.27, 3.01], [-2.23, 2.79], [-2.13, 2.6], [-1.97, 2.45], [-1.77, 2.35], [-1.03, 2.13], [-0.85, 2.07], [-0.69, 1.99], [-0.53, 1.89], [-0.38, 1.78], [-0.38, 1.18], [-0.35, 1.03], [-0.27, 0.91], [-0.15, 0.83], [0, 0.8], [0.15, 0.83], [0.27, 0.91], [0.35, 1.03], [0.38, 1.18], [0.38, 1.78], [0.53, 1.89], [0.68, 1.99], [0.85, 2.07], [1.03, 2.13], [1.77, 2.35], [1.97, 2.45], [2.13, 2.6], [2.23, 2.79], [2.27, 3.01], [2.24, 3.21], [2.16, 3.38], [2.04, 3.53], [1.72, 3.92], [1.78, 4], [2.42, 4.43], [2.52, 4.51], [2.58, 4.61], [2.63, 4.72], [2.64, 4.84], [2.6, 5.03], [2.5, 5.19], [2.34, 5.29], [2.15, 5.33], [1.82, 5.33], [1.65, 5.6], [1.88, 6.06], [1.93, 6.25], [1.93, 6.44], [1.87, 6.62], [1.76, 6.78], [1.63, 6.88], [1.49, 6.94], [1.33, 6.96], [1.17, 6.94], [0.69, 6.98], [0.55, 7.26], [0.45, 7.4], [0.32, 7.5], [0.17, 7.57], [0, 7.6]]
);

/**
 * The `shuriken` symbol (metal): a four-pointed throwing star (SHURIKEN)
 * with a hole through it (SHURIKEN_HOLE); offsets from the symbol's
 * point, y up, 5.6 across, its lower point 1.6 up the post. "Shuriken" by
 * Carl Orthlieb — CC BY 4.0.
 */
// prettier-ignore
const SHURIKEN = /** @type {Poly} */ (
[[-0.99, 6.04], [-1.36, 5.75], [-1.65, 5.38], [-1.84, 4.94], [-2.68, 4.57], [-2.76, 4.49], [-2.79, 4.39], [-2.76, 4.29], [-2.68, 4.22], [-1.84, 3.84], [-1.65, 3.41], [-1.36, 3.03], [-0.99, 2.74], [-0.55, 2.55], [-0.18, 1.71], [-0.1, 1.63], [0, 1.6], [0.1, 1.63], [0.18, 1.71], [0.55, 2.55], [0.99, 2.74], [1.36, 3.03], [1.65, 3.41], [1.84, 3.84], [2.68, 4.22], [2.76, 4.29], [2.79, 4.39], [2.76, 4.49], [2.68, 4.57], [1.84, 4.94], [1.65, 5.38], [1.36, 5.75], [0.99, 6.04], [0.55, 6.23], [0.18, 7.07], [0.1, 7.15], [0, 7.18], [-0.1, 7.15], [-0.18, 7.07], [-0.55, 6.23]]
);
// prettier-ignore
const SHURIKEN_HOLE = /** @type {Poly} */ (
[[0, 4.01], [0.15, 4.04], [0.27, 4.12], [0.35, 4.24], [0.38, 4.39], [0.35, 4.54], [0.27, 4.66], [0.15, 4.75], [0, 4.78], [-0.15, 4.75], [-0.27, 4.66], [-0.35, 4.54], [-0.38, 4.39], [-0.35, 4.24], [-0.27, 4.12], [-0.15, 4.04]]
);

/**
 * The `trident` symbol (the Merrow's): a three-pronged spearhead, its outer
 * prongs swept out like fins, its shaft's foot a point; offsets from the
 * symbol's point, y up, 9 across and tall (its slots need the room to
 * show past the outline), its foot 1.2 up the post. "Trident" by Carl
 * Orthlieb — CC BY 4.0.
 */
// prettier-ignore
const TRIDENT = /** @type {Poly} */ (
[[3.75, 6.81], [3.27, 7.64], [2.67, 8.41], [2.14, 8.97], [1.92, 9.19], [1.99, 9], [2.1, 8.45], [2.16, 7.63], [2.04, 6.6], [2.57, 7.05], [2.82, 6.88], [3.01, 6.65], [3.12, 6.3], [3.17, 5.81], [3.17, 5.36], [3.08, 4.98], [2.82, 4.71], [2.41, 4.6], [2.02, 4.71], [1.51, 4.87], [0.73, 4.95], [0.28, 7.89], [1.37, 7.19], [0, 10.2], [-1.35, 7.22], [-0.27, 7.92], [-0.72, 4.98], [-1.49, 4.9], [-2.01, 4.74], [-2.4, 4.63], [-2.8, 4.74], [-3.06, 5.01], [-3.16, 5.39], [-3.16, 5.84], [-3.1, 6.33], [-2.99, 6.67], [-2.8, 6.9], [-2.63, 7.04], [-2.02, 6.63], [-2.15, 7.66], [-2.09, 8.48], [-1.97, 9.03], [-1.9, 9.23], [-2.13, 9], [-2.66, 8.42], [-3.27, 7.64], [-3.75, 6.81], [-4.07, 6.08], [-4.32, 5.5], [-4.47, 4.96], [-4.5, 4.38], [-4.4, 4.07], [-4.17, 3.81], [-3.86, 3.61], [-3.54, 3.49], [-3.19, 3.49], [-2.85, 3.58], [-2.48, 3.71], [-2.04, 3.79], [-1.57, 3.82], [-1.14, 3.84], [-0.83, 3.85], [-0.7, 3.86], [-0.73, 3.71], [-0.79, 3.36], [-0.83, 2.93], [-0.79, 2.55], [-0.61, 2.13], [-0.35, 1.69], [-0.11, 1.34], [0, 1.2], [0.11, 1.34], [0.35, 1.69], [0.61, 2.13], [0.79, 2.55], [0.83, 2.93], [0.79, 3.36], [0.73, 3.71], [0.71, 3.86], [0.83, 3.85], [1.14, 3.84], [1.57, 3.82], [2.04, 3.79], [2.48, 3.71], [2.85, 3.58], [3.19, 3.49], [3.54, 3.49], [3.86, 3.62], [4.17, 3.81], [4.4, 4.07], [4.5, 4.38], [4.47, 4.96], [4.32, 5.5], [4.07, 6.08]]
);

/**
 * @param {Design['symbol']} kind
 * @param {Pt} p
 * @returns {Part[]}
 */
function symbolShape(kind, p) {
	const [x, y] = p;
	/** @param {Poly} pts @param {number} [w] @returns {Line} */
	const ln = (pts, w = 1.2) => ({ pts, w });
	/** A drawn symbol's offsets, placed at the point. @param {Poly} poly */
	const at = (poly) => poly.map(([dx, dy]) => /** @type {Pt} */ ([x + dx, y + dy]));
	/** Its post, from the point up to `top`. @param {number} top @returns {Line} */
	const post = (top) => ({ pts: [p, [x, y + top]], w: 1 });
	switch (kind) {
		case 'none':
			return [];
		case 'cross':
			return [
				{
					solid: [],
					free: [
						ln([p, [x, y + 6]], 1.3),
						ln(
							[
								[x - 2.2, y + 4],
								[x + 2.2, y + 4],
							],
							1.3,
						),
					],
				},
			];
		case 'horns': {
			/** @type {Poly} */
			const hornL = [
				[x - 0.3, y + 1.4],
				[x - 2, y + 2.6],
				[x - 2.9, y + 4.6],
				[x - 2.4, y + 6.8],
			];
			const hornR = /** @type {Poly} */ (hornL.map(([hx, hy]) => [2 * x - hx, hy]));
			return [
				{
					solid: [],
					free: [
						{ pts: [p, [x, y + 1.6]], w: 1.1 },
						{ pts: hornL, w: 1.1, round: true },
						{ pts: hornR, w: 1.1, round: true },
					],
				},
			];
		}
		case 'wheel': {
			/** @type {Line[]} */
			const spokes = [{ pts: [p, [x, y + 2.4]], w: 1 }];
			const ring = circle(x, y + 5.2, 2.8);
			spokes.push({ pts: [...ring, ring[0]], w: 0.8 });
			for (let a = 0; a < 180; a += 30) {
				const t = (a * Math.PI) / 180;
				spokes.push(
					seg(
						[x - Math.cos(t) * 2.8, y + 5.2 - Math.sin(t) * 2.8],
						[x + Math.cos(t) * 2.8, y + 5.2 + Math.sin(t) * 2.8],
						0.5,
					),
				);
			}
			return [{ solid: [circle(x, y + 5.2, 0.8)], role: 'roof', free: spokes }];
		}
		case 'claw':
			// Varou clan mark: a clawed paw on a post.
			return [{ solid: PAW.map(at), role: 'roof', free: [post(2)] }];
		case 'skull':
			// Bone, not roof: the culture's wall colour, eyes in ink.
			return [{ solid: [at(SKULL)], fills: SKULL_EYES.map(at), free: [post(1.9)] }];
		case 'droplet':
			return [
				{ solid: [at(DROPLET)], role: 'water', free: [post(1.9)] },
				{ solid: [at(DROPLET_GLINT)] },
			];
		case 'shuriken':
			// In the roof's colour, as the other forged symbols (trident,
			// spike), its hole in ink (inked whole, it read as a blob, and a
			// pale hole was too small to show); sharp, or softening would
			// round its points away.
			return [
				{
					solid: [at(SHURIKEN)],
					role: 'roof',
					fills: [at(SHURIKEN_HOLE)],
					free: [post(1.8)],
					sharp: true,
				},
			];
		case 'oakleaf':
			return [{ solid: [at(OAKLEAF)], role: 'wood', free: [post(1.2)] }];
		case 'diamond':
			return [{ solid: [at(DIAMOND)], role: 'earth', free: [post(1.8)] }];
		case 'hurricane':
			return [
				{ solid: [at(HURRICANE)], fills: [at(HURRICANE_EYE)], free: [post(1.9)] },
				{ solid: [at(HURRICANE_CORE)] },
			];
		case 'flame':
			// The flame in the roof's colour, its core in the wall's, in front.
			return [{ solid: [at(FLAME)], role: 'roof', free: [post(1.9)] }, { solid: [at(FLAME_CORE)] }];
		case 'trident':
			// In the roof's colour, as the other forged symbols; sharp, so its
			// prong tips stay points.
			return [{ solid: [at(TRIDENT)], role: 'roof', free: [post(1.4)], sharp: true }];
		case 'spike':
			return [
				{
					solid: [
						[
							[x - 0.9, y],
							[x + 0.9, y],
							[x, y + 8],
						],
					],
					role: 'roof',
				},
			];
		case 'sun': {
			/** @type {Line[]} */
			const rays = [ln([p, [x, y + 2.6]])];
			for (let a = 0; a < 360; a += 45) {
				const t = (a * Math.PI) / 180;
				rays.push(
					ln(
						[
							[x + Math.cos(t) * 2.4, y + 5 + Math.sin(t) * 2.4],
							[x + Math.cos(t) * 3.6, y + 5 + Math.sin(t) * 3.6],
						],
						0.8,
					),
				);
			}
			return [{ solid: [circle(x, y + 5, 1.7)], role: 'roof', free: rays }];
		}
		default: // orb
			return [{ solid: [circle(x, y + 4.4, 1.5)], role: 'roof', free: [ln([p, [x, y + 3]])] }];
	}
}

/**
 * A bell hanging in a belfry, knocked out of the dark opening.
 * @returns {Line[]}
 */
function bellCuts(/** @type {number} */ cx, /** @type {number} */ y) {
	/** @type {Line[]} */
	return [
		{
			pts: [
				[cx - 1.7, y],
				[cx - 1.2, y + 0.5],
				[cx - 1, y + 2.4],
				[cx - 0.5, y + 3.1],
				[cx + 0.5, y + 3.1],
				[cx + 1, y + 2.4],
				[cx + 1.2, y + 0.5],
				[cx + 1.7, y],
				[cx - 1.7, y],
			],
			w: 0.7,
		},
		seg([cx, y + 3.1], [cx, y + 4.6], 0.6),
	];
}

/**
 * Footprint of a square enclosure matching a round one of radii rx/ry:
 * front width and the depth vector. Shared with the layouts so buildings
 * land inside the walls.
 * @param {number} rx
 * @param {number} ry
 * @returns {{W: number, dv: Pt}}
 */
export function squareFootprint(rx, ry) {
	return { W: rx * 1.75, dv: depthVec(ry * 2.7) };
}

/**
 * Where a square wall's towers stand, by how many it has: the corners, the
 * middle of the back wall (`back`) and of the sides (`left`, `right`). Like
 * a ring's, they're spread round the whole wall, not filled in from the
 * front: one stands at the back; two take the corners at either end of the
 * wall as it's seen, the front left and the back right (a ring's two stand
 * at its sides); three, the front corners and the back; four, every corner;
 * then the middle of the back, then of both sides together.
 * @type {string[][]}
 */
const SQUARE_TOWERS = [
	[],
	['back'],
	['FL', 'BR'],
	['FL', 'FR', 'back'],
	['FL', 'FR', 'BL', 'BR'],
	['FL', 'FR', 'BL', 'BR', 'back'],
	['FL', 'FR', 'BL', 'BR', 'left', 'right'],
	['FL', 'FR', 'BL', 'BR', 'left', 'right', 'back'],
];

/**
 * Square enclosure in 3/4 view. Seen from the front-right, so the front
 * and right walls show their OUTER faces (in front of the town) and the
 * back and left walls show their INNER faces (behind it). Towers stand
 * round the whole wall (SQUARE_TOWERS); the gate is centred on the front.
 * @param {Design} D
 * @param {{rx?: number, ry?: number, h?: number, type?: WallType, towers?: number}} o
 * @returns {{back: Placed[], front: Placed[]}}
 */
function squareWall(D, o) {
	const type = o.type ?? 'stone';
	const mat = material(type);
	const wood = mat.soft;
	const { W, dv } = squareFootprint(o.rx ?? 40, o.ry ?? 14);
	const h = (o.h ?? 9) * (wood ? mat.h : D.wallH) * D.stature;
	const role = mat.role;
	/** @type {Pt} */ const FL = [-W / 2, 0];
	/** @type {Pt} */ const FR = [W / 2, 0];
	const BL = add(FL, dv),
		BR = add(FR, dv);
	const up = (/** @type {Pt} */ p) => /** @type {Pt} */ ([p[0], p[1] + h]);
	/**
	 * Top edge from a to b (both at wall height) — sharpened stakes on a
	 * palisade; bowed between the corner posts by the culture's wall bow.
	 */
	const edge = (/** @type {Pt} */ a, /** @type {Pt} */ b, ta = 0, tb = 1) => {
		const bowed = !!bow(D);
		if (!wood && !bowed) return [a, b];
		const stride = mat.crest === 'stake' ? STAKE : 3.4;
		const n = Math.max(bowed ? 12 : 2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / stride));
		/** @type {Poly} */
		const pts = [];
		const at = (/** @type {number} */ i) =>
			/** @type {Pt} */ ([
				a[0] + ((b[0] - a[0]) * i) / n,
				a[1] + ((b[1] - a[1]) * i) / n + spanH(D, h, ta + ((tb - ta) * i) / n) - h,
			]);
		if (!wood) return Array.from({ length: n + 1 }, (_, i) => at(i));
		for (let i = 0; i <= n; i++) {
			pts.push(at(i));
			if (i < n) pts.push(...crest(mat, at(i), at(i + 1)));
		}
		return pts;
	};
	/** A face from p to q; `tp` / `tq` place them within the whole run, so a
	 *  run split in two keeps one continuous bow. */
	const face = (/** @type {Pt} */ p, /** @type {Pt} */ q, tp = 0, tq = 1) =>
		/** @type {Poly} */ ([p, q, ...edge(up(q), up(p), tq, tp)]);
	/** Stake joints on a palisade. */
	const seams = (/** @type {Pt} */ p, /** @type {Pt} */ q) => {
		/** @type {Line[]} */
		const out = [];
		if (!mat.seams && !mat.hachure) return out;
		const n = Math.max(
			2,
			Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / (mat.hachure ? 2.4 : 3.4)),
		);
		for (let i = 1; i < n; i++) {
			const x = p[0] + ((q[0] - p[0]) * i) / n,
				y = p[1] + ((q[1] - p[1]) * i) / n;
			out.push({
				pts: mat.hachure
					? [
							[x, y + h + 1],
							[x, y + h * 0.35],
						]
					: [
							[x, y - 1],
							[x, y + h + 3],
						],
				w: THIN,
				role: TEXTURE,
			});
		}
		return out;
	};
	// (Stone brick-courses were generated here as Clipper lines; now the
	//  stone body uses the wall-stone pattern role — see patterns.js.)
	/** Merlons along a stone wall's top edge. */
	const merlons = (/** @type {Pt} */ p, /** @type {Pt} */ q, tp = 0, tq = 1) => {
		/** @type {Poly[]} */
		const out = [];
		if (wood || !D.merlons) return out;
		const n = Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 4.6);
		for (let i = 0; i < n; i++) {
			const t = (i + 0.5) / n;
			const x = p[0] + (q[0] - p[0]) * t,
				y = p[1] + (q[1] - p[1]) * t + spanH(D, h, tp + (tq - tp) * t);
			out.push(rect(x - 1.1, y - 0.4, 2.2, 2.6));
		}
		return out;
	};
	/** Flare out at the foot of an OUTER face (front, right) of elven walls. */
	const F = Math.max(0, D.wallBow) * 2.6;
	const wallPart = (
		/** @type {Pt} */ p,
		/** @type {Pt} */ q,
		/** @type {boolean} */ shaded,
		/** @type {Pt | null} */ outward = null,
		tp = 0,
		tq = 1,
	) => {
		if (mat.crest === 'mound') {
			// Earthworks: a bank along the side crested with heaps.
			const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 7));
			const hb = h * 0.5;
			return bulwark(
				D,
				Array.from({ length: n }, (_, i) => {
					const t = (i + 0.5) / n;
					return /** @type {[number, number, number]} */ ([
						p[0] + (q[0] - p[0]) * t,
						p[1] + (q[1] - p[1]) * t,
						spanH(D, h, tp + (tq - tp) * t),
					]);
				}),
				[p, q, [q[0], q[1] + hb], [p[0], p[1] + hb]],
				shaded ? { role, shaded: true } : { role },
			);
		}
		const poly = face(p, q, tp, tq);
		const m = merlons(p, q, tp, tq);
		/** @type {Part[]} */
		const parts = [
			{
				solid: F && outward ? [poly, flareSkirt(p, q, outward, h * 0.45)] : [poly],
				role,
				shaded,
				lines: [...(shaded ? hatch(poly, 65, D.hatch) : []), ...seams(p, q)],
			},
		];
		if (m.length) parts.push({ solid: m, role, shaded });
		return parts;
	};
	const gk = gateKind(type, D);
	const twin = gk === 'twin';
	/** @type {Part[]} */
	let front;
	if (gk === 'tower' || gk === 'woodtower') {
		// The gate tower stands astride the front wall: the wall is split
		// where it meets the middle of the tower's right face, and the right
		// stretch draws after the tower, so the wall runs into its side.
		const gateH = h + (wood ? 6 : 9);
		const seat = gateSeat(D, gateH, () => 0);
		/** @type {Pt} */ const S = [seat.x, 0];
		const tS = (seat.x - FL[0]) / (FR[0] - FL[0]);
		const out = /** @type {Pt} */ ([0, -F * 0.6]);
		front = [
			...wallPart(FL, S, false, out, 0, tS),
			...gateTower(D, seat.y0, gateH, wood),
			...wallPart(S, FR, false, out, tS, 1),
		];
	} else {
		front = wallPart(FL, FR, false, [0, -F * 0.6]);
		front[0].fills = [archOpening(0, 0, 6, Math.min(h * 0.85, 8))];
		if (gk === 'jawbone') front.push(...jawGate(0, h));
	}

	/** @type {Placed[]} */
	const back = [
		{ piece: wallPart(BL, BR, false), wall: true },
		{ piece: wallPart(FL, BL, true), wall: true },
	];
	/** @type {Placed[]} */
	const frontItems = [
		{ piece: wallPart(FR, BR, true, [F, -F * 0.3]), wall: true },
		{ piece: front, wall: true },
	];
	/** @type {Placed[]} */
	const towers = [];
	const mid = (/** @type {Pt} */ a, /** @type {Pt} */ b) =>
		/** @type {Pt} */ ([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
	// Each tower's place and whether it stands behind the town (the back
	// wall and the left, whose inner face shows).
	/** @type {Record<string, [Pt, boolean]>} */
	const at = {
		FL: [FL, false],
		FR: [FR, false],
		BL: [BL, true],
		BR: [BR, true],
		back: [mid(BL, BR), true],
		right: [mid(FR, BR), false],
		left: [mid(FL, BL), true],
	};
	const n = mat.towers ? Math.min(SQUARE_TOWERS.length - 1, o.towers ?? D.wallTowers) : 0;
	for (const [p, behind] of SQUARE_TOWERS[n].map((k) => at[k])) {
		const item = {
			// Back corners sit deep behind the town, so their towers rise
			// higher to clear its roofs.
			piece: roundTower(D, { r: 5, h: behind ? h + 18 : h + 8, flags: D.flourish > 0.7 }),
			x: p[0],
			y: p[1] - 0.5,
		};
		(behind ? back : towers).push(item);
	}
	if (twin)
		for (const x of [-7.5, 7.5])
			towers.push({
				piece: roundTower(D, { r: 4.2, h: h + 7, flags: D.flourish > 0.7 }),
				x,
				y: -0.5,
			});
	towers.sort((p, q) => (q.y ?? 0) - (p.y ?? 0));
	return { back, front: [...frontItems, ...towers] };
}

/**
 * A post-and-rail fence round an enclosure — a farm's field, a paddock,
 * a stead's yard: a timber post every few units with two rails between,
 * low and open, so what's inside shows through it; a gap at the front
 * between two taller gateposts. Round, on the ring a ringWall() would
 * take, or square (`shape`), on squareWall()'s footprint — and split as
 * theirs are, `back` (the far side, seen from inside) behind what's in the
 * enclosure and `front` before it. Never towers; the culture's wall
 * height doesn't raise a fence.
 * @param {Design} D
 * @param {{rx?: number, ry?: number, shape?: 'round' | 'square'}} o
 * @returns {{back: Placed[], front: Placed[]}}
 */
function fenceWall(D, o) {
	const rx = o.rx ?? 40,
		ry = o.ry ?? 14;
	const h = 4.2 * D.stature,
		gap = 3.4,
		every = 4.6;
	/** A post standing at ground point `p`. @param {Pt} p @param {number} [ph] */
	const post = (p, ph = h) => rect(p[0] - 0.55, p[1] - 0.3, 1.1, ph + 0.3);
	/** The two rails along a run of ground points, as bands. @param {Pt[]} run */
	const rails = (run) =>
		[1.5, h - 0.8].map(
			(y) =>
				/** @type {Poly} */ ([
					...run.map(([x, yy]) => /** @type {Pt} */ ([x, yy + y - 0.4])),
					...run
						.slice()
						.reverse()
						.map(([x, yy]) => /** @type {Pt} */ ([x, yy + y + 0.4])),
				]),
		);
	/** A stretch of fence along `run` (ground points), posts at its ends
	 *  and every `every` units between. @param {Pt[]} run @returns {Part[]} */
	const stretch = (run) => {
		/** @type {Poly[]} */
		const posts = [];
		let since = Infinity;
		for (let i = 0; i < run.length; i++) {
			if (i > 0) since += Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]);
			if (since >= every || i === run.length - 1) {
				posts.push(post(run[i]));
				since = 0;
			}
		}
		// Crisp, whatever the culture's join: softening would round the
		// thin rails away.
		return [{ solid: [...rails(run), ...posts], role: 'wood', sharp: true }];
	};
	/** Points every unit or so from a to b. @param {Pt} a @param {Pt} b */
	const line = (a, b) => {
		const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1])));
		return Array.from(
			{ length: n + 1 },
			(_, i) =>
				/** @type {Pt} */ ([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]),
		);
	};
	const gateposts = (/** @type {Pt} */ l, /** @type {Pt} */ r) =>
		/** @type {Part} */ ({
			solid: [post(l, h + 1.4), post(r, h + 1.4)],
			role: 'wood',
			sharp: true,
		});
	if (o.shape === 'square') {
		const { W, dv } = squareFootprint(rx, ry);
		/** @type {Pt} */ const FL = [-W / 2, 0];
		/** @type {Pt} */ const FR = [W / 2, 0];
		const BL = add(FL, dv),
			BR = add(FR, dv);
		/** @type {Pt} */ const GL = [-gap / 2, 0];
		/** @type {Pt} */ const GR = [gap / 2, 0];
		return {
			back: [
				{ piece: stretch(line(BL, BR)), wall: true },
				{ piece: stretch(line(FL, BL)), wall: true },
			],
			front: [
				{ piece: stretch(line(FR, BR)), wall: true },
				{
					piece: [...stretch(line(FL, GL)), ...stretch(line(GR, FR)), gateposts(GL, GR)],
					wall: true,
				},
			],
		};
	}
	/** The ring from a0 to a1 degrees, a point every degree or so. */
	const arc = (/** @type {number} */ a0, /** @type {number} */ a1) => {
		const n = Math.max(2, Math.round(Math.abs(a1 - a0)));
		return Array.from({ length: n + 1 }, (_, i) => {
			const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
			return /** @type {Pt} */ ([rx * Math.cos(a), ry * Math.sin(a)]);
		});
	};
	const half = ((gap / 2 / rx) * 180) / Math.PI;
	const gl = arc(270 - half, 270 - half)[0],
		gr = arc(270 + half, 270 + half)[0];
	return {
		back: [{ piece: stretch(arc(0, 180)), wall: true }],
		front: [
			{
				piece: [
					...stretch(arc(180, 270 - half)),
					...stretch(arc(270 + half, 360)),
					gateposts(gl, gr),
				],
				wall: true,
			},
		],
	};
}

/**
 * Lookout tower: a timber watch-post up on four splayed legs, braced in
 * two bays, with a ladder up the front to a plank deck and a small
 * lookout cabin — a wide window band round it — under a pyramid roof
 * whatever the culture's tower cap, a flag on top where the culture flies
 * them. A frontier outpost's, or a camp's.
 * @param {Design} D
 * @param {{h?: number}} [o]
 * @returns {Part[]}
 */
export function lookoutTower(D, o = {}) {
	const top = 3.4, // half-width at the deck
		foot = top + 1.1, // half-width at the feet: the legs splay
		lt = 1.1, // leg thickness
		H = (o.h ?? 16) * D.stature,
		slab = 1.3,
		ch = 4.4 * D.stature,
		ov = 0.8,
		wd = top + ov; // the deck's half-width
	const roofY = H + slab + ch,
		rh = (top + 1.4) * 1.5 * D.pitch;
	const P = boxProjector(top * 1.6, D.perspective, roofY, roofY + rh);
	const wood = /** @type {const} */ ('wood');
	/** x of a leg's outer edge at height y. @param {number} y */
	const legX = (y) => foot + (top - foot) * (y / H);
	/** A leg on side `s` (−1 left, 1 right), at depth `t`. */
	const leg = (/** @type {-1 | 1} */ s, /** @type {number} */ t) =>
		/** @type {Poly} */ (
			[
				[s * legX(0), 0],
				[s * (legX(0) - lt), 0],
				[s * (legX(H) - lt), H],
				[s * legX(H), H],
			].map((p) => P.at(/** @type {Pt} */ (p), t))
		);
	/** A timber bar from a to b. @param {Pt} a @param {Pt} b */
	const bar = (a, b, wdt = 0.75) => {
		const dx = b[0] - a[0],
			dy = b[1] - a[1],
			l = Math.hypot(dx, dy) || 1;
		const nx = (-dy / l) * (wdt / 2),
			ny = (dx / l) * (wdt / 2);
		return /** @type {Poly} */ ([
			[a[0] + nx, a[1] + ny],
			[b[0] + nx, b[1] + ny],
			[b[0] - nx, b[1] - ny],
			[a[0] - nx, a[1] - ny],
		]);
	};
	// The bays the bracing crosses, and a girt between them.
	const y0 = 0.6,
		y1 = H * 0.5,
		y2 = H - 0.3;
	/** X braces and the girt on the front (t = 0) or the right side. */
	const front = (/** @type {number} */ t) => {
		const at = (/** @type {-1 | 1} */ s, /** @type {number} */ y) =>
			P.at([s * (legX(y) - lt / 2), y], t);
		return [
			bar(at(-1, y0), at(1, y1)),
			bar(at(1, y0), at(-1, y1)),
			bar(at(-1, y1), at(1, y2)),
			bar(at(1, y1), at(-1, y2)),
			bar(at(-1, y1), at(1, y1), 0.9),
		];
	};
	const side = () => {
		const at = (/** @type {number} */ t, /** @type {number} */ y) => P.at([legX(y) - lt / 2, y], t);
		return [
			bar(at(0, y0), at(1, y1)),
			bar(at(1, y0), at(0, y1)),
			bar(at(0, y1), at(1, y2)),
			bar(at(1, y1), at(0, y2)),
			bar(at(0, y1), at(1, y1), 0.9),
		];
	};
	// Deck: a plank slab overhanging the legs, front and right faces.
	/** @type {Poly} */
	const deckSide = [[wd, H], P.back([wd, H]), P.back([wd, H + slab]), [wd, H + slab]];
	// The cabin on it, a window band round it.
	const cw = top;
	/** @type {Poly} */
	const cabSide = [[cw, H + slab], P.back([cw, H + slab]), P.back([cw, roofY]), [cw, roofY]];
	const winY = H + slab + ch * 0.42,
		winH = ch * 0.34;
	// Pyramid roof over the cabin, its eaves out over the walls.
	/** @type {Pt} */ const fl = [-cw - 1.2, roofY];
	/** @type {Pt} */ const fr = [cw + 1.2, roofY];
	const br = P.back(fr);
	const apex = P.at([0, roofY + rh], 0.5);
	const c = /** @type {Pt} */ ([P.at([0, roofY], 0.5)[0], roofY]);
	const ridge = sag(fr, apex, c, D.concave);
	/** @type {Poly} */
	const roofFront = [fl, ...ridge, ...sag(apex, fl, c, D.concave).slice(1, -1)];
	/** @type {Poly} */
	const roofSide = [
		fr,
		br,
		...sag(br, apex, c, D.concave).slice(1),
		...ridge.slice(1, -1).reverse(),
	];
	/** @type {Line[]} */
	const ladder = [];
	for (const x of [-0.9, 0.9])
		ladder.push({
			pts: [
				[x, -0.2],
				[x, H],
			],
			w: 0.9,
		});
	for (let y = 1.4; y < H - 0.5; y += 1.6)
		ladder.push({
			pts: [
				[-0.9, y],
				[0.9, y],
			],
			w: 0.6,
		});
	/** @type {Part[]} */
	const parts = [
		// The back legs, then the right side's bracing, seen past the front.
		{ solid: [leg(-1, 1), leg(1, 1)], role: wood },
		{ solid: side(), role: wood, shaded: true },
		{ solid: [leg(-1, 0), leg(1, 0)], role: wood },
		{ solid: front(0), role: wood },
		{ solid: [], free: ladder },
		{ solid: [deckSide], role: wood, shaded: true },
		{ solid: [rect(-wd, H, wd * 2, slab)], role: wood },
		{
			solid: [cabSide],
			role: wood,
			shaded: true,
			fills: [P.face(rect(-1.2, 0, 2.4, winH), cw, winY, 0.5)],
		},
		{
			solid: [rect(-cw, H + slab, cw * 2, ch)],
			role: wood,
			fills: [rect(-cw + 1, winY, cw * 2 - 2, winH)],
		},
		// Always its pyramid: a timber watch-post isn't a tower to cap.
		pyramid(roofFront, roofSide, ridge, 'roof', D.hatch),
	];
	if (D.flags) parts.unshift(...flag(D, apex[0], flagFoot(D, [roofFront, roofSide], apex, 1)));
	return parts;
}

/**
 * An L-plan house: a side-on house with a gabled wing standing out from
 * its front, to the left — the wing's back against the house's front
 * wall, its gable to the viewer. Both one storey, or both two.
 * @param {Design} D
 * @param {{seed?: number}} [o]
 * @returns {Part[]}
 */
export function crossHouse(D, o = {}) {
	const seed = o.seed ?? 21;
	const two = rng(seed)() < D.storeys;
	const ww = 10,
		wx = -4.5; // the wing's centre along the house's front
	const v = depthVec(ww * D.depth);
	// The wing hides the front from the house's left end to just past its
	// own right side and eave.
	const hide = /** @type {[number, number]} */ ([-Infinity, wx + ww / 2 + 2.5]);
	return [
		...sideHouse(D, { seed, kind: 'house', w: 22, two, hide }),
		...place(gableHouse(D, { seed: seed + 3, w: ww, two }), { x: wx - v[0], y: -v[1] }),
	];
}

/**
 * A town hall: a two-storey side-on house with a lookout turret on its
 * ridge (sideHouse's `lantern`).
 * @param {Design} D
 * @param {{seed?: number}} [o]
 * @returns {Part[]}
 */
export function townHall(D, o = {}) {
	return sideHouse(D, { seed: o.seed ?? 27, kind: 'house', w: 24, two: true, lantern: true });
}

/**
 * Octagonal tower: an eight-sided body — its three front faces showing,
 * the right one in shadow, edges between them — with a door and slits on
 * the middle face, the one square to us (a receding face is too narrow
 * for a door), under the culture's top, as a round tower's: a crenellated
 * parapet corbelled out (bare round a walk, or under a cap), then the
 * cap — an eight-sided spire for a cone, or an onion, dome or lancet.
 * @param {Design} D
 * @param {{r?: number, h?: number}} [o]
 * @returns {Part[]}
 */
export function octTower(D, o = {}) {
	const r = o.r ?? 5.6,
		h = (o.h ?? 26) * D.stature,
		k = 0.34, // the ellipse's squash, as round towers'
		R = r + 0.7, // the parapet's
		band = 3.2,
		notch = 1.4;
	const { roof, crenel } = towerTop(D);
	/** The octagon's vertex `i` (0…7, from 22.5°) at radius `rr`, height `y`. */
	const vx = (/** @type {number} */ i, /** @type {number} */ rr, /** @type {number} */ y) => {
		const a = ((22.5 + 45 * i) * Math.PI) / 180;
		return /** @type {Pt} */ ([rr * Math.cos(a), rr * k * Math.sin(a) + y]);
	};
	/** A face between vertices i and i+1 from y0 up to y1. */
	const face = (
		/** @type {number} */ i,
		/** @type {number} */ rr,
		/** @type {number} */ y0,
		/** @type {number} */ y1,
	) => /** @type {Poly} */ ([vx(i, rr, y0), vx(i + 1, rr, y0), vx(i + 1, rr, y1), vx(i, rr, y1)]);
	/** A crenellated face: its top edge notched, `n` merlons. */
	const crenFace = (
		/** @type {number} */ i,
		/** @type {number} */ y0,
		/** @type {number} */ y1,
	) => {
		const a = vx(i, R, 0),
			b = vx(i + 1, R, 0);
		const n = 2,
			m = 2 * n - 1;
		/** @type {Poly} */
		const top = [];
		for (let j = m; j >= 0; j--) {
			const t0 = j / m,
				t1 = (j + 1) / m;
			const merlon = j % 2 === 0;
			const y = merlon ? y1 : y1 - notch;
			const at = (/** @type {number} */ t) =>
				/** @type {Pt} */ ([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + y]);
			top.push(at(t1), at(t0));
		}
		return /** @type {Poly} */ ([[a[0], a[1] + y0], [b[0], b[1] + y0], ...top]);
	};
	/** The octagon at radius `rr`, height `y` — a top seen from above. */
	const ring = (/** @type {number} */ rr, /** @type {number} */ y) =>
		/** @type {Poly} */ (Array.from({ length: 8 }, (_, i) => vx(i, rr, y)));
	// Faces 4, 5 and 6 (202.5°…337.5°) face the viewer; 6 is the shaded one.
	const lit = [face(4, r, 0, h), face(5, r, 0, h)];
	const dark = face(6, r, 0, h);
	/** @type {Line[]} */
	const edges = [5, 6].map((i) => ({ pts: [vx(i, r, -0.5), vx(i, r, h + 0.5)], w: THIN }));
	/** @type {Part[]} */
	const parts = [
		{
			solid: [...lit, dark],
			lines: edges,
			shadeArea: dark,
			shadeLines: hatch(dark, 65, D.hatch),
			fills: [
				// A round tower's door, at the foot of the middle face.
				archOpening(0, vx(5, r, 0)[1], 2.8, 5),
				rect(-0.6, h * 0.5, 1.2, 3.6),
				rect(-0.6, h * 0.78, 1.2, 3),
			],
		},
	];
	/**
	 * Fly the culture's flag from `tip`, `drop` below it — or lower, where
	 * the cap under it (outline `cap`) is drawn rounded off.
	 * @param {Pt} tip @param {number} drop @param {Poly[]} [cap]
	 */
	const crown = (tip, drop, cap = []) => {
		if (D.flags) parts.unshift(...flag(D, tip[0], flagFoot(D, cap, tip, drop)));
	};
	// Caps sit at `capY` on radius `capR`: the body's top, or the parapet's.
	let capY = h,
		capR = r;
	if (crenel) {
		const y1 = h + 0.8,
			y2 = y1 + band;
		/** The corbel: the body's top widening to the parapet. */
		/** @type {Poly} */
		const corbel = [
			vx(4, r, h),
			vx(5, r, h),
			vx(6, r, h),
			vx(7, r, h),
			vx(7, R, y1),
			vx(6, R, y1),
			vx(5, R, y1),
			vx(4, R, y1),
		];
		parts.push({
			solid: [corbel],
			lines: [{ pts: [vx(4, R, y1), vx(5, R, y1), vx(6, R, y1), vx(7, R, y1)], w: THIN }],
		});
		if (roof === 'none') {
			// The walk, below the crenels, and the back half's inner faces.
			const yd = y2 - notch * 1.6;
			parts.push(
				{ solid: [ring(R, yd)] },
				{ solid: [0, 1, 2, 3].map((i) => crenFace(i, yd, y2)), shaded: true },
				{ solid: [crenFace(4, y1, y2), crenFace(5, y1, y2)] },
				{ solid: [crenFace(6, y1, y2)], shaded: true },
			);
			crown([0, y2], 2);
			return parts;
		}
		// Capped, the band runs level; its crenels show as dark slots under
		// the cap's rim, two to a face.
		/** Slot at `t` along face `i`. @param {number} i @param {number} t */
		const slot = (i, t) => {
			const a = vx(i, R, 0),
				b = vx(i + 1, R, 0);
			const at = (/** @type {number} */ u, /** @type {number} */ y) =>
				/** @type {Pt} */ ([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u + y]);
			const lo = y2 - band * 0.42,
				hi = y2 + 0.6;
			return /** @type {Poly} */ ([
				at(t - 0.11, lo),
				at(t + 0.11, lo),
				at(t + 0.11, hi),
				at(t - 0.11, hi),
			]);
		};
		const slots = (/** @type {number} */ i) => [slot(i, 0.3), slot(i, 0.7)];
		parts.push(
			{ solid: [face(4, R, y1, y2), face(5, R, y1, y2)], fills: [...slots(4), ...slots(5)] },
			{ solid: [face(6, R, y1, y2)], shaded: true, fills: slots(6) },
		);
		capY = y2;
		capR = R;
	}
	const cap = roundCap(D, roof, [0, capY], capR * 0.96);
	if (cap) {
		// The top under it; an octagon's corners are blunt, so it lies on.
		parts.push({ solid: [ring(capR, capY)] }, ...cap.parts);
		crown(cap.tip, 2, solidsOf(cap.parts));
		return parts;
	}
	// The cone: an eight-sided spire, its eaves out over what it sits on —
	// faces 4 and 5 lit, 6 in shadow, an edge between the lit two.
	const Re = capR + 1.4;
	/** @type {Pt} */ const apex = [0, capY + r * 2 * D.spire * 0.75];
	const e = (/** @type {number} */ i) => vx(i, Re, capY);
	const spire = pyramid(
		[e(4), e(5), e(6), apex],
		[e(6), e(7), apex],
		[e(6), apex],
		'roof',
		D.hatch,
	);
	parts.push({ ...spire, lines: [...(spire.lines ?? []), { pts: [e(5), apex], w: THIN }] });
	crown(apex, 1, spire.solid);
	return parts;
}

/**
 * A tower house: a tall square tower (the culture's top) with a lean-to
 * built against its right side — a low wing under a one-way roof falling
 * away from the tower, a door and a window in front.
 * @param {Design} D
 * @returns {Part[]}
 */
export function towerHouse(D) {
	const w = 9;
	const tower = squareTower(D, { w, h: 32, plain: true });
	const xl = w / 2,
		xr = xl + 8,
		ha = 6.5 * D.stature,
		rise = 3,
		ov = 0.9;
	const P = boxProjector(w * 0.8, D.perspective, ha + rise);
	/** @type {Poly} */
	const side = [[xr, 0], P.back([xr, 0]), P.back([xr, ha]), [xr, ha]];
	/** @type {Poly} */
	const roof = [
		[xl - 0.3, ha + rise + 0.4],
		[xr + ov, ha - 0.3],
		P.back([xr + ov, ha - 0.3]),
		P.back([xl - 0.3, ha + rise + 0.4]),
	];
	return [
		...tower,
		{ solid: [side], shaded: true, lines: hatch(side, 65, D.hatch) },
		{
			solid: [
				[
					[xl, 0],
					[xr, 0],
					[xr, ha],
					[xl, ha + rise],
				],
			],
			fills: [archOpening(xl + 2.6, 0, 3, 5), opening(D, xl + 6, ha * 0.45, 2)],
			lines: D.masonry ? stoneCourses(xl, xr, 0, ha + rise) : [],
		},
		{ solid: [roof], role: 'roof', shaded: true, lines: hatch(roof, -28, D.hatch) },
	];
}

/**
 * Tiered tower: three storeys, each narrower and set back on the one
 * below, a skirt of roof round the top of each and a pyramid over the
 * last (or the culture's onion, dome or lancet), a flag on it where the
 * culture flies them.
 * @param {Design} D
 * @returns {Part[]}
 */
export function tieredTower(D) {
	/** @type {Part[]} */
	const parts = [];
	let w = 11,
		h = 9 * D.stature;
	/** @type {Pt} */
	let at = [0, 0];
	for (let i = 0; i < 3; i++) {
		const d = w * 0.8,
			last = i === 2;
		const P = boxProjector(d, D.perspective, h + 3, h + 6);
		/** @type {Poly} */
		const side = [[w / 2, 0], P.back([w / 2, 0]), P.back([w / 2, h]), [w / 2, h]];
		/** @type {Part[]} */
		const tier = [
			{ solid: [side], shaded: true, lines: hatch(side, 65, D.hatch) },
			{
				solid: [rect(-w / 2, 0, w, h)],
				fills:
					i === 0
						? [archOpening(0, 0, 3.6, 6.2)]
						: [opening(D, -w * 0.22, h * 0.35, 2), opening(D, w * 0.22, h * 0.35, 2)],
				lines: D.masonry ? stoneCourses(-w / 2, w / 2, 0, h) : [],
			},
		];
		const ov = 1.6,
			he = h - 0.5;
		if (!last) {
			const wn = w * 0.74,
				dn = wn * 0.8,
				rise = 2.2;
			const ts = (d - dn) / 2 / d;
			/** @type {Pt} */ const FLo = P.at([-w / 2 - ov, he], -ov / d);
			/** @type {Pt} */ const FRo = P.at([w / 2 + ov, he], -ov / d);
			/** @type {Pt} */ const BRo = P.at([w / 2 + ov, he], 1 + ov / d);
			// The skirt's inner edge is the next storey's foot: its corners
			// through that storey's own projector, so the storey stands on the
			// skirt all along — through this one's, perspective drops the
			// raised back corner further and the storey lifts off at the back.
			const base = P.at([0, h + rise], ts),
				Pn = boxProjector(dn, D.perspective, h * 0.82 + 3, h * 0.82 + 6);
			/** @type {Pt} */ const FLi = add(base, [-wn / 2, 0]);
			/** @type {Pt} */ const FRi = add(base, [wn / 2, 0]);
			/** @type {Pt} */ const BRi = add(base, Pn.back([wn / 2, 0]));
			/** @type {Poly} */
			const skirtSide = [FRo, BRo, BRi, FRi];
			tier.push(
				{ solid: [skirtSide], role: 'roof', shaded: true, lines: hatch(skirtSide, -28, D.hatch) },
				{ solid: [[FLo, FRo, FRi, FLi]], role: 'roof' },
			);
			parts.push(...place(tier, { x: at[0], y: at[1] }));
			at = add(at, base);
			w = wn;
			h *= 0.82;
		} else {
			// The culture's onion, dome or lancet on the top storey; else (a
			// cone or none) a pyramid.
			const cap = roundCap(D, D.towerRoof, P.at([0, h], 0.5), (w / 2) * P.scale(0.5));
			/** @type {Pt} */
			let tip;
			if (cap) {
				// The storey's top, under the cap, tucked behind its walls; the
				// cap level and behind them too, their top edges trimming its base.
				const top = tuckedTop([-w / 2, h], [w / 2, h], P.back([w / 2, h]), P.back([-w / 2, h]));
				tier.unshift({ solid: [top] }, ...cap.parts);
				tip = [cap.tip[0], flagFoot(D, solidsOf(cap.parts), cap.tip, 2)];
			} else {
				/** @type {Pt} */ const fl = P.at([-w / 2 - ov, he], -ov / d);
				/** @type {Pt} */ const fr = P.at([w / 2 + ov, he], -ov / d);
				/** @type {Pt} */ const br = P.at([w / 2 + ov, he], 1 + ov / d);
				/** @type {Pt} */ const apex = P.at([0, he + (w / 2 + ov) * 1.7 * D.pitch], 0.5);
				tier.push(pyramid([fl, fr, apex], [fr, br, apex], [fr, apex], 'roof', D.hatch));
				tip = [
					apex[0],
					flagFoot(
						D,
						[
							[fl, fr, apex],
							[fr, br, apex],
						],
						apex,
						1,
					),
				];
			}
			parts.push(...place(tier, { x: at[0], y: at[1] }));
			if (D.flags) parts.unshift(...flag(D, at[0] + tip[0], at[1] + tip[1]));
		}
	}
	return parts;
}

/**
 * Church: nave with lancet and rose windows, bell tower at its west
 * (left) end. The tower is drawn first so the nave's front wall hides the
 * tower's side face where they join; the tower top follows the culture
 * (spire, or an onion dome in onion cultures).
 * @param {Design} D
 * @param {{w?: number, seed?: number}} [o]
 * @returns {Part[]}
 */
export function church(D, o = {}) {
	const w = o.w ?? 28;
	const tw = 10;
	const tower = place(belfry(D, { finial: true, w: tw, h: 34 }), { x: -w / 2 - tw / 2 + 0.5 });
	return [...tower, ...sideHouse(D, { w, seed: o.seed, kind: 'church' })];
}

/**
 * Castle keep: a square donjon in 3/4 view — crenellated platform with a
 * back parapet, shaded right face, arrow slits, a raised door, and four
 * corner turrets topped in the culture's tower style.
 * @param {Design} D
 * @param {{w?: number, h?: number}} [o]
 * @returns {Part[]}
 */
export function keep(D, o = {}) {
	const w = o.w ?? 22,
		h = (o.h ?? 30) * D.stature;
	const P = boxProjector(17, D.perspective, h);
	const sb = P.scale(1);
	/** @type {Pt} */ const FR = [w / 2, 0];
	const side = /** @type {Poly} */ ([FR, P.back(FR), P.back([w / 2, h]), [w / 2, h]]);
	const BL = P.back([-w / 2, h]),
		BR = P.back([w / 2, h]);
	const platform = /** @type {Poly} */ ([[-w / 2, h], [w / 2, h], BR, BL]);
	const parapet = crenellated(BL[0], BR[0], BL[1], BL[1] + 4.5 * sb, {
		merlon: 2.4 * sb,
		notch: 2 * sb,
	});
	/** Merlons along the slanted top of the right face, and along the left
	 *  rim — seen from inside the parapet, so in shadow like its back.
	 *  @type {Poly[]} */
	const sideMerlons = [],
		leftMerlons = [];
	for (let i = 0; i < 4; i++) {
		const m = rect(-1.1, 0, 2.2, 2.6),
			t = (i + 0.5) / 4;
		sideMerlons.push(P.face(m, w / 2, h - 0.4, t));
		leftMerlons.push(P.face(m, -w / 2, h - 0.4, t));
	}
	/** @type {Poly[]} */
	const slits = [];
	for (const x of [-w * 0.3, w * 0.3])
		for (const y of [h * 0.35, h * 0.65]) slits.push(rect(x - 0.7, y, 1.4, 4.5));
	// Turret at a top corner (front or back), sized for its depth.
	const turret = (/** @type {Pt} */ at, /** @type {number} */ s, flags = false) =>
		place(roundTower(D, { r: 3.4, h: 10, flags }), { x: at[0], y: at[1] - 2 * s, s });
	/** @type {Part[]} */
	const parts = [
		// Four corner turrets: the two back ones first, behind the parapet.
		// The banner flies from the back-right turret — tall, in profile,
		// clear of the keep's own silhouette.
		...turret(BL, sb),
		...turret(BR, sb, D.flags),
		{ solid: [parapet], shaded: true, lines: hatch(parapet, 65, D.hatch) },
		{ solid: [platform] },
		{ solid: leftMerlons, shaded: true },
		{
			solid: [side],
			shaded: true,
			lines: [...hatch(side, 65, D.hatch), ...(D.masonry ? faceCourses(P, w / 2, 0, h) : [])],
			fills: [P.face(rect(-0.6, 0, 1.2, 4.5), w / 2, h * 0.5, 0.5)],
		},
		{ solid: sideMerlons, shaded: true },
		{
			solid: [crenellated(-w / 2, w / 2, 0, h + 3, { merlon: 2.4, notch: 2.2 })],
			fills: [...slits, archOpening(0, 4, 4.4, 7.5), opening(D, 0, h * 0.6, 3.4)],
			lines: D.masonry ? stoneCourses(-w / 2, w / 2, 0, h) : [],
		},
		// Steps up to the raised door.
		{ solid: [rect(-3.6, 0, 7.2, 1.5), rect(-3, 1.5, 6, 1.5), rect(-2.4, 3, 4.8, 1.2)] },
		...turret([-w / 2, h], 1),
		...turret([w / 2, h], 1),
	];
	return parts;
}

/**
 * Market square: a plain open plaza (returned separately as `ground`, to be
 * drawn under everything) with a few open stalls around a covered well.
 * @param {Design} D
 * @param {{rx?: number, ry?: number}} [o]
 * @returns {{ground: Part[], items: Placed[]}}
 */
export function market(D, o = {}) {
	const rx = o.rx ?? 16,
		ry = o.ry ?? 6;
	const plaza = /** @type {Poly} */ (ell(0, 0, rx, ry, 0, 360, 40).slice(0, -1));
	/** @type {Placed[]} */
	const items = [];
	[215, 325, 45, 135].forEach((a, i) => {
		const t = (a * Math.PI) / 180;
		items.push({ piece: stall(D, i), x: rx * 0.8 * Math.cos(t), y: ry * 0.86 * Math.sin(t) });
	});
	items.push({ piece: well(D), x: 0, y: 0 });
	items.sort((p, q) => (q.y ?? 0) - (p.y ?? 0));
	return { ground: [{ solid: [plaza], terrain: true }], items };
}

/**
 * Market stall: an open wooden stall — side walls, an open back on two
 * corner posts, and a counter with real depth across the front between
 * two posts — under either a peaked or a slanted (lean-to) roof, some with
 * striped canvas.
 * @param {Design} D
 * @param {number} i stall index, picks the roof and stripes
 */
function stall(D, i) {
	const w = 5.8,
		ch = 2,
		ph = 4.8;
	const peaked = i % 2 === 0;
	const rise = peaked ? 0 : 1.8; // a lean-to's back is higher than its front
	const P = boxProjector(3.2, D.perspective, ph + rise, peaked ? ph + 2.8 : 0);
	const hl = -w / 2,
		hr = w / 2;
	/** @param {Pt} p @param {number} [dy] @returns {Pt} */
	const back = (p, dy = 0) => P.back([p[0], p[1] + dy]);
	const wood = /** @type {const} */ ('wood');
	// Counter: a box with a front face and a top running halfway back.
	/** @param {Pt} p @returns {Pt} */
	const deep = (p) => P.at(p, 0.5);
	/** @param {number} x @param {number} h @returns {Poly} back corner post, up to the roof */
	const backPost = (x, h) => [
		back([x, 0]),
		back([x + 0.7, 0]),
		back([x + 0.7, h], rise),
		back([x, h], rise),
	];
	/** @type {Poly} */
	const rightSide = [[hr, 0], back([hr, 0]), back([hr, ph], rise), [hr, ph]];
	/** @type {Part[]} */
	const parts = [
		// Open back: just the two back corner posts carrying the roof.
		{ solid: [backPost(hl, ph), backPost(hr - 0.7, ph)], role: wood },
		// The left side's inner face, seen through the open front.
		{ solid: [[[hl, 0], back([hl, 0]), back([hl, ph], rise), [hl, ph]]], role: wood, shaded: true },
		// Counter top, then the right side (which hides the counter's far end).
		{
			solid: [[[hl, ch], [hr, ch], deep([hr, ch]), deep([hl, ch])]],
			role: wood,
			lines: [{ pts: [deep([hl - 1, ch]), deep([hr + 1, ch])], w: 0.4 }],
		},
		{ solid: [rightSide], role: wood, shaded: true, lines: hatch(rightSide, 65, D.hatch) },
		// Counter front, and the two front posts.
		{
			solid: [rect(hl, 0, w, ch)],
			role: wood,
			lines: [seg([hl - 1, ch * 0.5], [hr + 1, ch * 0.5], 0.4)],
		},
		{ solid: [rect(hl, ch, 0.7, ph - ch), rect(hr - 0.7, ch, 0.7, ph - ch)], role: wood },
	];
	const ov = 0.7;
	/** @type {Pt} */ const L = [hl - ov, ph];
	/** @type {Pt} */ const R = [hr + ov, ph];
	const striped = i % 3 !== 2;
	if (peaked) {
		/** @type {Pt} */ const A = [0, ph + 2.8];
		const left = /** @type {Poly} */ ([L, A, back(A), back(L)]);
		const right = /** @type {Poly} */ ([A, R, back(R), back(A)]);
		/** @type {Line[]} */
		const stripes = [];
		if (striped)
			for (let f = 0.2; f < 1; f += 0.2) {
				const p0 = /** @type {Pt} */ ([L[0] + (R[0] - L[0]) * f, ph - 1]);
				stripes.push({ pts: [p0, back(p0, 4)], w: 0.9 });
			}
		parts.push(
			{ solid: [left], role: 'roof', lines: stripes },
			{ solid: [right], role: 'roof', shaded: true, lines: stripes },
			{
				solid: [[L, R, A]],
				role: 'roof',
				lines: stripes.map((l) => ({
					...l,
					pts: /** @type {Poly} */ ([
						[l.pts[0][0], ph - 1],
						[l.pts[0][0], ph + 4],
					]),
				})),
			},
		);
	} else {
		const roof = /** @type {Poly} */ ([L, R, back(R, rise), back(L, rise)]);
		/** @type {Line[]} */
		const stripes = [];
		if (striped)
			for (let x = L[0] + 1.4; x < R[0]; x += 1.4)
				stripes.push({ pts: [[x, ph - 1], back([x, ph], rise + 1)], w: 0.9 });
		parts.push({ solid: [roof], role: 'roof', lines: stripes });
	}
	return parts;
}

/**
 * Covered well: low round curb, two posts, little pyramid roof.
 * @returns {Part[]}
 */
export function well(/** @type {Design} */ D) {
	const r = 2.6,
		ch = 2.2,
		ry = r * 0.34;
	const curb = /** @type {Poly} */ ([
		...ell(0, 0, r, ry, 180, 360),
		[r, ch],
		...ell(0, ch, r, ry, 0, 180),
	]);
	return [
		{
			solid: [curb],
			shadeArea: rect(r * 0.3, -2, r * 2, 6),
			// The low curb's flank, under its rim, is short: closer lines still.
			shadeLines: cylinderHatch(r, -ry - 1, ch + 1, D.hatch * 0.5),
			// A masonry culture's curb in small stones: two courses.
			lines: D.masonry ? roundCourses(r, ry, 0, ch, ch / 2, 2.2) : [],
		},
		// Stone rim seen from above, with the dark shaft inside it.
		{
			solid: [ell(0, ch, r, ry, 0, 360, 32).slice(0, -1)],
			fills: [ell(0, ch, r * 0.66, ry * 0.66, 0, 360, 28).slice(0, -1)],
		},
		{
			solid: [],
			free: [
				seg([-r + 0.5, ch], [-r + 0.5, ch + 4.5], 0.9),
				seg([r - 0.5, ch], [r - 0.5, ch + 4.5], 0.9),
			],
		},
		D.towerRoof === 'dome'
			? hemiDome(0, ch + 4.2, r + 1, D.hatch).part
			: {
					solid: [
						[
							[-r - 1, ch + 4.2],
							[r + 1, ch + 4.2],
							[0, ch + 4.2 + r * D.pitch * 1.6],
						],
					],
					role: /** @type {const} */ ('roof'),
				},
	];
}

/**
 * @typedef {{soft: boolean, role: import('./render.js').Role | undefined, h: number,
 *   seams: boolean, hachure?: boolean, towers: boolean, crest: 'none' | 'stake' | 'scallop' | 'rib' | 'mound' | 'rock'}} Material
 */

/**
 * What a wall type is made of. Only stone carries towers and merlons;
 * the soft walls get a shaped top edge instead.
 * @param {string} type
 * @returns {Material}
 */
function material(type) {
	switch (type) {
		case 'palisade':
			// Plank-striped pattern body (wall-wood): the stakes come from the
			// fill, so no per-stake seam strokes; the top edge carries the tips.
			return {
				soft: true,
				role: 'wall-wood',
				h: 0.85,
				seams: false,
				towers: false,
				crest: 'stake',
			};
		case 'hedge':
			// Foliage pattern body (via wall-hedge role) + scalloped crown.
			return {
				soft: true,
				role: 'wall-hedge',
				h: 0.9,
				seams: false,
				towers: false,
				crest: 'scallop',
			};
		case 'bone':
			return { soft: true, role: 'wall-bone', h: 1, seams: true, towers: false, crest: 'rib' };
		case 'earth':
			return {
				soft: true,
				role: 'wall-earth',
				h: 0.8,
				seams: false,
				towers: false,
				crest: 'mound',
			};
		case 'reef':
			// Coral-stipple pattern body (via wall-reef role) + rocky crown.
			return {
				soft: true,
				role: 'wall-reef',
				h: 0.8,
				seams: false,
				towers: false,
				crest: 'rock',
			};
		default:
			// Stone — brick pattern body via wall-stone role; no in-line
			// `bricks()` lines any more (patterns.js carries the tiling).
			return { soft: false, role: 'wall-stone', h: 1, seams: false, towers: true, crest: 'none' };
	}
}

/**
 * Extra top-edge points between two neighbouring wall-top points p and q:
 * a sharpened stake, a rounded hedge scallop, or a tall leaning whale rib.
 * @param {Material} mat
 * @param {Pt} p
 * @param {Pt} q
 * @returns {Poly}
 */
function crest(mat, p, q) {
	const lerp = (/** @type {number} */ t, /** @type {number} */ dy, dx = 0) =>
		/** @type {Pt} */ ([p[0] + (q[0] - p[0]) * t + dx, p[1] + (q[1] - p[1]) * t + dy]);
	switch (mat.crest) {
		case 'stake':
			return [lerp(0.5, 2.8)];
		case 'scallop':
			return [lerp(0.2, 1), lerp(0.5, 1.7), lerp(0.8, 1)];
		case 'rib':
			return [lerp(0.35, 2.4, -0.2), lerp(0.55, 4.2, 0.5), lerp(0.7, 2.4)];
		case 'mound':
			return [lerp(0.5, 0.5)];
		case 'rock': {
			// Jagged reef rock: irregular but deterministic per position.
			const j = (/** @type {number} */ k) =>
				Math.abs(Math.sin(p[0] * 12.9898 + p[1] * 78.233 + k) * 43758.5453) % 1;
			return [
				lerp(0.25, 0.8 + j(1) * 2.2, -0.3),
				lerp(0.5, 0.2 + j(2)),
				lerp(0.75, 1 + j(3) * 2.4, 0.3),
			];
		}
		default:
			return [];
	}
}

/**
 * Which gate a wall gets: stone follows the culture's choice; a palisade
 * or earth bank gets a timber gate tower (or a jawbone arch if the
 * culture uses those);
 * a hedge just an arched gap; a bone wall a whale-jaw arch.
 * @param {string} type
 * @param {Design} D
 * @returns {'tower' | 'twin' | 'jawbone' | 'woodtower' | 'arch'}
 */
function gateKind(type, D) {
	if (type === 'bone') return 'jawbone';
	if (type === 'hedge' || type === 'reef') return 'arch';
	if (type === 'palisade' || type === 'earth')
		return D.gate === 'jawbone' ? 'jawbone' : 'woodtower';
	return D.gate;
}

/**
 * Whale-jaw gate: two great curved jawbones rising either side of the
 * gateway and meeting in a point above it.
 * @param {number} y0 ground at the gate
 * @param {number} h wall height
 * @returns {Part[]}
 */
function jawGate(y0, h) {
	const top = y0 + h + 11;
	/** @param {number} sx 1 = left jaw, -1 = right jaw (mirrored) */
	const jaw = (sx) => {
		const outer = sag([-6.6 * sx, y0], [-0.4 * sx, top], [-10 * sx, y0 + h * 0.7], 0.32);
		const inner = sag([-0.4 * sx, top - 1.4], [-3.8 * sx, y0], [-6.4 * sx, y0 + h * 0.6], 0.3);
		/** @type {Poly} */
		const poly = [...outer, ...inner];
		return sx > 0 ? poly : poly.reverse();
	};
	/** @type {Line[]} */
	const bands = [];
	for (const f of [0.3, 0.55, 0.78])
		bands.push(seg([-12, y0 + (top - y0) * f], [12, y0 + (top - y0) * f], 0.45));
	return [
		{ solid: [jaw(1)], lines: bands },
		{
			solid: [jaw(-1)],
			shaded: true,
			lines: [...bands, ...hatch(rect(0, y0, 8, top - y0), 65, 1.6)],
		},
	];
}

/**
 * Round hut: low cylindrical wall under a conical thatched roof.
 * @param {Design} D
 * @param {{r?: number}} [o]
 * @returns {Part[]}
 */
export function roundHut(D, o = {}) {
	const r = o.r ?? 7,
		h = 6 * D.stature,
		ry = r * 0.34;
	const body = /** @type {Poly} */ ([...ell(0, 0, r, ry, 180, 360), [r, h], [-r, h]]);
	const bodyPart = {
		solid: [body],
		shadeArea: rect(r * 0.3, -ry - 2, r * 2, h + ry + 4),
		lines: D.masonry ? stoneCourses(-r, r, -ry, h) : [],
		shadeLines: cylinderHatch(r, -ry - 1, h + 1, D.hatch),
		fills: [archOpening(-r * 0.25, -ry * 0.95, 3.4, 5.4)],
	};
	// Dome culture: stone half-sphere on the cylinder's flat top instead
	// of a thatched cone.
	if (D.towerRoof === 'dome') return [bodyPart, hemiDome(0, h, r + 0.4, D.hatch).part];
	const R = r + 1.6,
		rh = R * 2 * D.pitch * 0.9;
	/** @type {Pt} */ const apex = [0, h + rh];
	const sweep = D.concave * 0.8;
	/** @type {Poly} */
	const roof = [
		...ell(0, h, R, ry, 180, 360),
		...sag([R, h], apex, [0, h], sweep).slice(1),
		...sag(apex, [-R, h], [0, h], sweep).slice(1, -1),
	];
	/** @type {Line[]} */
	const thatch = [];
	for (let t = 20; t < 90; t += 6) {
		const a = (t * Math.PI) / 180;
		thatch.push({ pts: [apex, [R * 1.3 * Math.sin(a), h - ry * Math.cos(a)]], w: THIN });
	}
	return [
		bodyPart,
		{
			solid: [roof],
			role: 'roof',
			shadeArea: rect(R * 0.25, h - ry - 2, R * 2, rh + ry + 4),
			lines: thatch,
		},
		...(D.flourish > 0.25 ? finialOn(D, [roof], apex) : []),
	];
}

/**
 * Turf mound house: an earth-covered dome with a stone-framed doorway.
 * @param {Design} D
 * @param {{r?: number}} [o]
 * @returns {Part[]}
 */
export function moundHut(D, o = {}) {
	const rx = o.r ?? 9,
		ry = rx * 0.34,
		ht = 7 * D.stature;
	/** @type {Poly} */
	const dome = [...ell(0, 0, rx, ry, 180, 360), ...ell(0, 0, rx, ht, 0, 180, 28).slice(1, -1)];
	/** @type {Line[]} */
	const turf = [];
	for (let f = 0.3; f < 1; f += 0.22)
		turf.push({ pts: ell(0, 0, rx * f + 1, ht * f + 0.6, 0, 180, 18), w: THIN });
	return [
		{
			solid: [dome],
			role: 'roof',
			shadeArea: rect(rx * 0.3, -ry - 2, rx * 2, ht + ry + 4),
			lines: turf,
			shadeLines: capHatch(0, rx, -ry - 1, ht + 1, D.hatch),
		},
		{
			solid: [archOpening(-rx * 0.2, -ry * 0.9, 5.4, 6.4)],
			fills: [archOpening(-rx * 0.2, -ry * 0.9, 3.2, 5)],
		},
		{ solid: [circle(rx * 0.55, -ry * 0.6, 1.1), circle(rx * 0.75, -ry * 0.3, 0.8)] },
	];
}

/**
 * Hut on stilts over water: a small round hut lifted onto a timber deck
 * standing on posts.
 * @param {Design} D
 * @param {{r?: number}} [o]
 * @returns {Part[]}
 */
export function stiltHut(D, o = {}) {
	return onStilts(roundHut(D, { r: o.r ?? 6 }), D);
}

/**
 * Lift any piece onto a timber deck on four stilts, sized to the piece's own
 * x extent. Used by stilt-settlement layouts to perch every building (gable
 * house, tower, warehouse) on the same deck recipe stiltHut uses for a round
 * hut — one coherent "built on pilings" settlement whatever its culture.
 * @param {Part[]} parts the piece in its own local frame (ground at y=0)
 * @param {Design} D
 * @returns {Part[]}
 */
export function onStilts(parts, D) {
	const { x0, x1 } = polyBounds(parts.flatMap((p) => p.solid));
	if (!Number.isFinite(x0)) return parts;
	const cx = (x0 + x1) / 2;
	const xHalf = (x1 - x0) / 2;
	// Estimate the piece's drawing-depth (y range of its base) from its x
	// extent. In 3/4 oblique a building with 3D depth d contributes 0.75·d
	// to x and 0.5·d to y, so for the usual D.depth range the base's y
	// extent runs ≈ 0.4 × (total x extent). A deep gable house whose back
	// base reaches past the deck's back-rim at the house's x edges reads
	// as lifted off the platform — the deck visibly rises around it.
	const depthDraw = xHalf * 0.4;
	const lift = 4.5 * D.stature;
	// Deck big enough that both the piece's x extent AND its base's full
	// drawing-depth fit inside its top ellipse (ry = 0.32·R, with a bit of
	// margin so the piece's edges don't abut the deck's silhouette).
	const R = Math.max(5, xHalf + 1.6, depthDraw / 0.6 + 1.6);
	const ry = R * 0.32;
	/** @type {Poly} */
	const deck = [...ell(cx, lift - 1.2, R, ry, 180, 360), ...ell(cx, lift, R, ry, 0, 180)];
	/** @type {Line[]} */
	const posts = [];
	for (const a of [200, 250, 290, 340]) {
		const t = (a * Math.PI) / 180;
		const x = cx + R * 0.78 * Math.cos(t),
			y = R * 0.78 * ry * Math.sin(t) * (1 / R);
		posts.push({
			pts: [
				[x, y - 1.6],
				[x, y + lift - 1],
			],
			w: 1.6,
			// Rounded cap so the piling disappears softly into the water; the
			// top is occluded by the deck above so only the bottom cap shows.
			round: true,
		});
	}
	// Centre the piece's base y range on the deck's top-face centre so its
	// front base sits above the deck's front top edge and its back base
	// below the back-top-rim peak — the piece reads as resting on the deck.
	return [
		{ solid: [], free: posts },
		{ solid: [deck], role: 'wood', shadeArea: rect(cx + R * 0.3, lift - R, R * 2, R * 2) },
		...place(parts, { y: lift - depthDraw / 2 }),
	];
}

/**
 * The ground plane a settlement or building stands on, of a ground type
 * (the recipe's `ground` — not the culture's): an ellipse rx × ry under the
 * whole of it, in the type's own colour and texture (the `ground-<type>`
 * pattern role, patterns.js) — or, for water, the lagoon. Terrain, so ruins
 * never break it.
 * @param {Exclude<Ground, 'none'>} kind
 * @param {number} rx
 * @param {number} ry
 * @returns {Part[]}
 */
export function groundPlane(kind, rx, ry) {
	if (kind === 'water') return lagoon(rx, ry);
	/** @type {Poly} */
	const plane = ell(0, 0, rx, ry, 0, 360, 48).slice(0, -1);
	return [{ solid: [plane], role: /** @type {Part['role']} */ (`ground-${kind}`), terrain: true }];
}

/**
 * Lagoon the settlement stands in: a water plane with wave ticks, drawn
 * under everything else.
 * @param {number} rx
 * @param {number} ry
 * @returns {Part[]}
 */
export function lagoon(rx, ry) {
	/** @type {Poly} */
	const plane = ell(0, 0, rx, ry, 0, 360, 48).slice(0, -1);
	/** @type {Line[]} */
	const waves = [];
	const r = rng(17);
	for (let i = 0; i < 26; i++) {
		const a = r() * Math.PI * 2,
			d = 0.25 + r() * 0.7;
		const x = Math.cos(a) * rx * d,
			y = Math.sin(a) * ry * d;
		waves.push({
			pts: [
				[x - 2.2, y],
				[x - 1.1, y + 0.5],
				[x, y],
				[x + 1.1, y + 0.5],
				[x + 2.2, y],
			],
			w: 0.5,
		});
	}
	return [{ solid: [plane], role: 'water', lines: waves, terrain: true }];
}

/**
 * Tower windmill: tapered round tower, a cap in the culture's roof style,
 * and four lattice sails on a hub at the front.
 * @param {Design} D
 * @returns {Part[]}
 */
export function windmill(D) {
	const h = 22 * D.stature,
		r0 = 5.6,
		r1 = 3.8,
		ry = r0 * 0.34;
	const body = /** @type {Poly} */ ([...ell(0, 0, r0, ry, 180, 360), [r1, h], [-r1, h]]);
	/** @type {Part[]} */
	const parts = [
		{
			solid: [body],
			shadeArea: rect(r0 * 0.3, -ry - 2, r0 * 2, h + ry + 4),
			lines: D.masonry ? stoneCourses(-r0, r0, -ry, h) : [],
			shadeLines: cylinderHatch(r0, -ry - 1, h + 1, D.hatch),
			fills: [archOpening(-1.2, -ry * 0.92, 2.8, 5), rect(-0.6, h * 0.55, 1.2, 3.2)],
		},
	];
	if (D.towerRoof === 'onion') parts.push(...onionDome(D, 0, h - 0.4, r1 * 0.95).parts);
	else if (D.towerRoof === 'dome') parts.push(hemiDome(0, h - 0.4, r1 * 1.1, D.hatch).part);
	else {
		const R = r1 + 1.2,
			rh = R * 1.6 * Math.max(0.6, D.pitch);
		/** @type {Pt} */ const apex = [0, h + rh];
		parts.push({
			solid: [
				[
					...ell(0, h, R, R * 0.34, 180, 360),
					...sag([R, h], apex, [0, h], D.concave * 0.8).slice(1),
					...sag(apex, [-R, h], [0, h], D.concave * 0.8).slice(1, -1),
				],
			],
			role: 'roof',
			shadeArea: rect(R * 0.25, h - R, R * 2, rh + R * 2),
			shadeLines: capHatch(0, R, h - R, h + rh + 1, D.hatch),
		});
	}
	// Sails: a spar plus a lattice panel on its trailing side.
	/** @type {Pt} */ const hub = [0.6, h - 1.2];
	const L = h * 0.66;
	for (const deg of [25, 115, 205, 295]) {
		const a = (deg * Math.PI) / 180;
		const d = /** @type {Pt} */ ([Math.cos(a), Math.sin(a)]);
		const n = /** @type {Pt} */ ([-d[1], d[0]]);
		const P = (/** @type {number} */ along, /** @type {number} */ side) =>
			/** @type {Pt} */ ([
				hub[0] + d[0] * along + n[0] * side,
				hub[1] + d[1] * along + n[1] * side,
			]);
		/** @type {Line[]} */
		const lattice = [{ pts: [P(L * 0.25, 1.75), P(L, 1.75)], w: 0.45 }];
		for (let t = L * 0.25 + 2.4; t < L; t += 2.4)
			lattice.push({ pts: [P(t, 0), P(t, 3.6)], w: 0.45 });
		parts.push({
			solid: [[P(L * 0.25, 0.3), P(L, 0.3), P(L, 3.4), P(L * 0.25, 3.4)]],
			lines: lattice,
			free: [{ pts: [hub, P(L + 0.6, 0)], w: 0.9 }],
			aloft: true,
		});
	}
	parts.push({ solid: [circle(hub[0], hub[1], 1.1)], role: 'wood' });
	return parts;
}

/**
 * Tall townhouse: storeys jettied out one above the other, timber framing
 * (or masonry), gable to the street.
 * @param {Design} D
 * @param {{floors?: number}} [o]
 * @returns {Part[]}
 */
export function townhouse(D, o = {}) {
	const floors = o.floors ?? 3,
		w = 12,
		fh = 8.5 * D.stature,
		jet = 1.2;
	const Wt = w + 2 * jet * (floors - 1),
		H = fh * floors,
		rh = Wt * D.pitch;
	const P = boxProjector(w * D.depth, D.perspective, H, H + rh);
	/** @type {Part[]} */
	const sides = [];
	/** @type {Part[]} */
	const fronts = [];
	for (let i = 0; i < floors; i++) {
		const half = w / 2 + jet * i,
			y0 = fh * i;
		const side = /** @type {Poly} */ ([
			[half, y0],
			P.back([half, y0]),
			P.back([half, y0 + fh]),
			[half, y0 + fh],
		]);
		// A masonry culture's stone ground floor is stone round the side too.
		const stone = i === 0 && D.masonry;
		sides.push({
			solid: [side],
			shaded: true,
			lines: [...hatch(side, 65, D.hatch), ...(stone ? faceCourses(P, half, y0, y0 + fh) : [])],
		});
		/** @type {Line[]} */
		const frame = [];
		if (!stone)
			frame.push(
				seg([-half, y0 + 0.4], [-half * 0.45, y0 + fh], 0.8),
				seg([half, y0 + 0.4], [half * 0.45, y0 + fh], 0.8),
				seg([-half * 0.45, y0 - 1], [-half * 0.45, y0 + fh + 1], 0.8),
				seg([half * 0.45, y0 - 1], [half * 0.45, y0 + fh + 1], 0.8),
			);
		else frame.push(...stoneCourses(-half, half, y0, y0 + fh));
		const fills =
			i === 0
				? [archOpening(-half * 0.15, 0, 3.6, fh * 0.75), opening(D, half * 0.62, fh * 0.35, 2.6)]
				: [opening(D, 0, y0 + fh * 0.3, 2.8)];
		fronts.push({ solid: [rect(-half, y0, half * 2, fh)], fills, lines: frame });
	}
	/** @type {Pt} */ const Lp = [-Wt / 2 - 1, H];
	/** @type {Pt} */ const Rp = [Wt / 2 + 1, H];
	/** @type {Pt} */ const A = [0, H + rh];
	const mid = /** @type {Pt} */ ([0, H + rh * 0.35]);
	const la = sag(Lp, A, mid, D.concave),
		ar = sag(A, Rp, mid, D.concave);
	const left = /** @type {Poly} */ ([...la, ...la.map(P.back).reverse()]);
	const right = /** @type {Poly} */ ([...ar, ...ar.map(P.back).reverse()]);
	return [
		...sides,
		{ solid: [left], role: 'roof' },
		{ solid: [right], role: 'roof', shaded: true, lines: hatch(right, -28, D.hatch) },
		...fronts,
		{ solid: [[...la, ...ar.slice(1)]], fills: [opening(D, 0, H + rh * 0.25, 2.2)] },
		...(D.flourish > 0.25 ? finialOn(D, [left, right, [...la, ...ar.slice(1)]], A) : []),
	];
}

/**
 * Camp: tents around a campfire. Cultures that build round houses pitch
 * cone tents; everyone else ridge tents.
 * @param {Design} D
 * @returns {{items: Placed[]}}
 */
export function camp(D) {
	const cone = D.houseForm === 'round' || D.houseForm === 'stilt';
	const tent = (/** @type {number} */ w) => (cone ? coneTent(D, w) : ridgeTent(D, w));
	/** @type {Placed[]} */
	const items = [
		{ piece: tent(12), x: -10, y: 7 },
		{ piece: tent(10), x: 10, y: 6 },
		{ piece: tent(9), x: -12, y: -3 },
		{ piece: campfire(), x: 2, y: -2 },
	];
	items.sort((p, q) => (q.y ?? 0) - (p.y ?? 0));
	return { items };
}

/**
 * Ridge tent: canvas over a ridge pole, door flap at the front.
 * @returns {Part[]}
 */
function ridgeTent(/** @type {Design} */ D, /** @type {number} */ w, deep = 1.1) {
	const h = w * 0.62 * D.stature;
	const P = boxProjector(w * deep, D.perspective, 0, h);
	/** @type {Pt} */ const L = [-w / 2, 0];
	/** @type {Pt} */ const R = [w / 2, 0];
	/** @type {Pt} */ const A = [0, h];
	const bA = P.back(A);
	const right = /** @type {Poly} */ ([A, R, P.back(R), bA]);
	return [
		{ solid: [[L, A, bA, P.back(L)]] },
		{ solid: [right], shaded: true, lines: hatch(right, -30, D.hatch) },
		{
			solid: [[L, R, A]],
			fills: [
				[
					[-1.8, 0],
					[1.8, 0],
					[0, h * 0.7],
				],
			],
		},
		{
			solid: [],
			free: [
				{ pts: [A, [0, h + 1.6]], w: 0.8 },
				{ pts: [bA, add(bA, [0, 1.6 * P.scale(1)])], w: 0.8 },
			],
		},
	];
}

/**
 * Cone tent: hide cone on crossed poles.
 * @returns {Part[]}
 */
function coneTent(/** @type {Design} */ D, /** @type {number} */ w) {
	const R = w / 2,
		ry = R * 0.34,
		h = w * 1.05 * D.stature;
	/** @type {Pt} */ const apex = [0, h];
	return [
		{
			solid: [[...ell(0, 0, R, ry, 180, 360), apex]],
			shadeArea: rect(R * 0.25, -R, R * 2, h + R * 2),
			shadeLines: capHatch(0, R, -ry - 1, h, D.hatch),
			fills: [
				[
					[-2, -ry * 0.95],
					[1.2, -ry * 0.95],
					[-0.4, h * 0.45],
				],
			],
		},
		{
			solid: [],
			free: [seg([-1.8, h + 2.6], [0.6, h - 1], 0.7), seg([1.8, h + 2.6], [-0.6, h - 1], 0.7)],
		},
	];
}

/**
 * Campfire: crossed logs under a flame.
 * @returns {Part[]}
 */
function campfire() {
	return [
		{
			solid: [],
			free: [
				seg([-3, -0.6], [3, 1.4], 1.2, { round: true }),
				seg([-3, 1.4], [3, -0.6], 1.2, { round: true }),
			],
		},
		{
			solid: [
				[
					[-2, 0.6],
					[2, 0.6],
					[1.4, 3],
					[0.6, 2.4],
					[0.2, 5.4],
					[-0.8, 2.8],
					[-1.4, 3.6],
				],
			],
			role: 'roof',
		},
	];
}

/**
 * Mine: a timber-framed adit driven into the foot of a mountain — a main
 * peak and a lower shoulder, lit on the left and hatched on the right of
 * the ridge — with rails running out of it, a pickaxe beside them, and a
 * spoil heap.
 * @param {Design} D
 * @returns {Part[]}
 */
export function mine(D) {
	const rx = 20,
		ry = rx * 0.34,
		k = D.stature;
	/** @param {number} x @param {number} y @returns {Pt} */
	const P = (x, y) => [x, y * k];
	// Ridge from the main peak down to the front of the base.
	const footA = 290.5;
	const foot = /** @type {Pt} */ ([
		rx * Math.cos((footA * Math.PI) / 180),
		ry * Math.sin((footA * Math.PI) / 180),
	]);
	const ridge = /** @type {Poly} */ ([P(2, 28), P(4.5, 17), P(6, 8), foot]);
	const skyR = /** @type {Poly} */ ([P(16, 7), P(12, 12), P(9, 15), P(6, 22)]);
	const skyL = /** @type {Poly} */ ([
		P(-1, 23),
		P(-4, 19.5),
		P(-8, 22.5),
		P(-11, 16),
		P(-15, 9),
		P(-18, 4),
	]);
	/** @type {Poly} */
	const lit = [...ell(0, 0, rx, ry, 180, footA, 18), ...ridge.slice(0, -1).reverse(), ...skyL];
	/** @type {Poly} */
	const shade = [...ell(0, 0, rx, ry, footA, 360, 10), ...skyR, ...ridge.slice(0, -1)];
	// The shoulder peak's own shadowed facet.
	const facet = /** @type {Poly} */ ([P(-8, 22.5), P(-4, 19.5), P(-4.6, 12), P(-7, 15)]);
	/** @type {Line[]} */
	const crags = [
		{ pts: [P(-8, 22.5), P(-7, 15), P(-8.5, 7)], w: THIN },
		{ pts: [P(-14, 10), P(-12, 4)], w: THIN },
	];
	const y0 = -ry * 0.88,
		ax = -4;
	const heap = /** @type {Poly} */ ([
		...ell(12, -ry - 1, 5, 1.6, 180, 360),
		...ell(12, -ry - 1, 5, 3.4, 0, 180, 14).slice(1, -1),
	]);
	/** @type {Line[]} */
	const track = [
		seg([ax - 1.5, y0], [ax - 3.8, y0 - 7.5], 1),
		seg([ax + 1.5, y0], [ax + 3.4, y0 - 7.5], 1),
	];
	for (const f of [0.18, 0.42, 0.66, 0.9]) {
		const y = y0 - 7.5 * f;
		track.push(seg([ax - 1.9 - 2.6 * f, y], [ax + 1.9 + 2.2 * f, y], 1));
	}
	return [
		{ solid: [lit], lines: crags, terrain: true },
		{ solid: [shade], shaded: true, lines: hatch(shade, 70, D.hatch), terrain: true },
		{ solid: [facet], shaded: true, lines: hatch(facet, 70, D.hatch), terrain: true },
		{ solid: [rect(ax - 2.6, y0, 5.2, 6.4)], fills: [rect(ax - 2.6, y0, 5.2, 6.4)] },
		{
			solid: [
				rect(ax - 4, y0, 1.4, 7),
				rect(ax + 2.6, y0, 1.4, 7),
				rect(ax - 4.6, y0 + 6.4, 9.2, 1.6),
			],
			role: 'wood',
		},
		{ solid: [], free: track },
		{ solid: [heap], role: 'earth', shaded: true, lines: hatch(heap, 70, D.hatch), terrain: true },
		// A pickaxe left lying beside the rails.
		...pickaxe(/** @type {Pt} */ ([ax + 5, y0 - 7.6]), /** @type {Pt} */ ([ax + 9, y0 - 3.4])),
	];
}

/**
 * Pickaxe lying on the ground: wooden haft from `a` to `b`, iron head
 * across the `b` end curving back to two points.
 * @param {Pt} a
 * @param {Pt} b
 * @returns {Part[]}
 */
function pickaxe(a, b) {
	const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
	const d = /** @type {Pt} */ ([(b[0] - a[0]) / len, (b[1] - a[1]) / len]);
	const n = /** @type {Pt} */ ([-d[1], d[0]]);
	const at = (/** @type {Pt} */ o, /** @type {number} */ along, /** @type {number} */ side) =>
		/** @type {Pt} */ ([o[0] + d[0] * along + n[0] * side, o[1] + d[1] * along + n[1] * side]);
	/** @type {Poly} */
	const haft = [at(a, 0, -0.5), at(b, 0, -0.5), at(b, 0, 0.5), at(a, 0, 0.5)];
	/** @type {Poly} */
	const head = [
		at(b, -1.1, -3),
		at(b, 0.2, -1.3),
		at(b, 0.6, 0),
		at(b, 0.2, 1.3),
		at(b, -1.1, 3),
		at(b, -0.5, 1.1),
		at(b, -0.6, 0),
		at(b, -0.5, -1.1),
	];
	// A prop, not a building: never ruined, and kept out of a ruin's bounds.
	return [
		{ solid: [haft], role: 'wood', terrain: true },
		{ solid: [head], fills: [head], terrain: true },
	];
}

/**
 * Lighthouse on a rocky foot: tapered tower painted in bands of the marker
 * colour, a railed gallery, a glazed lantern throwing light, and a cap in
 * the culture's roof style. It brings no sea of its own — the Water ground
 * (a lagoon) puts it at sea, so the two never stack.
 * @param {Design} D
 * @returns {Part[]}
 */
export function lighthouse(D) {
	const h = 34 * D.stature,
		r0 = 5.2,
		r1 = 3.4,
		k = 0.34;
	const rAt = (/** @type {number} */ y) => r0 + (r1 - r0) * (y / h);
	/** Front half of the tower between two heights (a band of paint). */
	const band = (/** @type {number} */ y0, /** @type {number} */ y1) =>
		/** @type {Poly} */ ([
			...ell(0, y0, rAt(y0), rAt(y0) * k, 180, 360, 16),
			...ell(0, y1, rAt(y1), rAt(y1) * k, 360, 180, 16),
		]);
	const flank = rect(r0 * 0.3, -r0, r0 * 2, h + r0 * 2);
	/** @type {Poly[]} */
	const rocks = [
		[
			[-9, -3],
			[-6, -4.6],
			[-2.6, -4],
			[-1.6, -1.6],
			[-5.6, 0.6],
			[-8.6, -0.8],
		],
		[
			[2, -4.4],
			[6.4, -4.8],
			[9.2, -2.8],
			[7.6, -0.4],
			[3, 0.4],
		],
		[
			[-4.6, -5.6],
			[-1.2, -6.4],
			[1.8, -5.2],
			[0.4, -3.6],
			[-3.4, -3.8],
		],
	];
	/** @type {Poly[]} */
	const slits = [];
	for (const f of [0.38, 0.62]) slits.push(rect(-0.6, h * f, 1.2, 3));
	/** @type {Part[]} */
	const parts = [
		// One solid rock mass under the whole foot of the tower; the outlying
		// stones merge into it.
		{
			solid: [foundation(r0 + 3.4, r0 * k + 2.4), ...rocks.slice(0, 2)],
			shadeArea: rect(1, -9, 13, 14),
			lines: hatch(rect(1, -7, 12, 10), 70, D.hatch),
			terrain: true,
		},
		{
			solid: [[...ell(0, 0, r0, r0 * k, 180, 360), [r1, h], [-r1, h]]],
			shadeArea: flank,
			lines: D.masonry ? stoneCourses(-r0, r0, -2, h) : [],
			shadeLines: cylinderHatch(r0, -r0 * k - 1, h + 1, D.hatch),
			fills: [archOpening(-0.6, -r0 * k * 0.92, 2.8, 4.8), ...slits],
		},
	];
	// Bands in the marker colour.
	for (const [a, b] of [
		[h * 0.18, h * 0.32],
		[h * 0.5, h * 0.64],
		[h * 0.82, h * 0.96],
	])
		parts.push({
			solid: [band(a, b)],
			role: 'roof',
			shadeArea: flank,
			shadeLines: cylinderHatch(r0, a - 2, b + 2, D.hatch),
		});
	parts.push({ solid: [rocks[2]], terrain: true });
	// Gallery: a platform ring with a railing.
	const g = r1 + 2;
	/** @type {Line[]} */
	const rail = [{ pts: ell(0, h + 2.4, g, g * k, 180, 360, 20), w: 0.6 }];
	for (let a = 190; a <= 350; a += 20) {
		const t = (a * Math.PI) / 180;
		rail.push(
			seg(
				[g * Math.cos(t), h + g * k * Math.sin(t)],
				[g * Math.cos(t), h + 2.4 + g * k * Math.sin(t)],
				0.5,
			),
		);
	}
	parts.push({
		solid: [[...ell(0, h - 0.8, g, g * k, 180, 360, 20), ...ell(0, h, g, g * k, 0, 180, 20)]],
		shadeArea: flank,
	});
	// Lantern: dark glazing with mullions, light thrown either side.
	const lr = 2.5,
		lh = 5.2;
	/** @type {Poly} */
	const glass = [...ell(0, h, lr, lr * k, 180, 360, 12), [lr, h + lh], [-lr, h + lh]];
	/** @type {Line[]} */
	const rays = [];
	for (const side of [-1, 1])
		for (const dy of [-1.6, 0, 1.6]) {
			const y = h + lh / 2 + dy;
			rays.push(
				seg([side * (lr + 1.6), y + dy * 0.4], [side * (lr + 7.5), y + dy * 1.6], 0.6, {
					round: true,
				}),
			);
		}
	parts.push(
		{
			solid: [glass],
			fills: [glass],
			cuts: [-1.2, 0, 1.2].map((x) => ({
				pts: /** @type {Poly} */ ([
					[x, h - 2],
					[x, h + lh + 1],
				]),
				w: 0.5,
			})),
			free: rays,
		},
		{ solid: [], free: rail },
	);
	// Cap in the culture's roof style.
	if (D.towerRoof === 'onion') parts.push(...onionDome(D, 0, h + lh - 0.3, lr * 1.05).parts);
	else if (D.towerRoof === 'dome') parts.push(hemiDome(0, h + lh - 0.3, lr * 1.15, D.hatch).part);
	else {
		const R = lr + 1,
			rh = R * 1.5 * Math.max(0.6, D.pitch);
		/** @type {Pt} */ const apex = [0, h + lh + rh];
		/** @type {Poly} */
		const cap = [
			...ell(0, h + lh, R, R * k, 180, 360, 14),
			...sag([R, h + lh], apex, [0, h + lh], D.concave * 0.8).slice(1),
			...sag(apex, [-R, h + lh], [0, h + lh], D.concave * 0.8).slice(1, -1),
		];
		parts.push(
			{
				solid: [cap],
				role: 'roof',
				shadeArea: rect(R * 0.25, h, R * 2, rh + lh + 4),
				shadeLines: capHatch(0, R, h + lh - R, h + lh + rh + 1, D.hatch),
			},
			...finialOn(D, [cap], apex),
		);
	}
	return parts;
}

/**
 * Irregular rocky plinth: a jagged ring of points around an ellipse,
 * deterministic so the same rock is drawn every time.
 * @param {number} rx
 * @param {number} ry
 * @returns {Poly}
 */
function foundation(rx, ry) {
	const r = rng(43);
	/** @type {Poly} */
	const pts = [];
	for (let i = 0; i < 14; i++) {
		const a = (i / 14) * Math.PI * 2;
		const j = 0.82 + r() * 0.3;
		// Lift the back half a little so the rock rises around the tower.
		pts.push([Math.cos(a) * rx * j, -1 + Math.sin(a) * ry * j + (Math.sin(a) > 0 ? 1.2 : 0)]);
	}
	return pts;
}

/**
 * Caravel in profile, bow to the right, sitting on the waterline (y = 0):
 * planked hull with a raised sterncastle, square sails on the main and
 * fore masts, a lateen mizzen, bowsprit, rigging and a pennant.
 * @param {Design} D
 * @returns {Part[]}
 */
export function caravel(D) {
	/** @type {Poly} */
	const hull = [
		[-12, 7.5],
		[-12.6, 4],
		[-11, 0],
		[-6, -1.8],
		[6, -1.8],
		[11, 0.4],
		[13.2, 4.6],
		[9, 4.2],
		[-6, 3.6],
		[-7, 6.6],
	];
	/** @type {Line[]} */
	const strakes = [1, 2.4].map((y) => ({
		pts: /** @type {Poly} */ ([
			[-14, y],
			[14, y + 0.6],
		]),
		w: 0.5,
	}));
	/** @type {Line[]} */
	const masts = [
		seg([1, 3.8], [1, 25], 0.9),
		seg([8, 4.2], [8, 19.5], 0.8),
		seg([-8.5, 6.6], [-8.5, 18], 0.7),
		seg([12.6, 4.6], [17, 7], 0.8),
	];
	/** @type {Line[]} */
	const rigging = [
		seg([1, 24.5], [16.5, 6.8], 0.35),
		seg([1, 24.5], [-12, 7.4], 0.35),
		seg([8, 19], [17, 7], 0.35),
	];
	/** Square sail between two yards, bellying slightly forward. */
	const square = (
		/** @type {number} */ x0,
		/** @type {number} */ x1,
		/** @type {number} */ y0,
		/** @type {number} */ y1,
	) =>
		/** @type {Poly} */ ([
			[x0, y0],
			...sag([x1, y0], [x1 + 0.4, y1], [x1 + 3, (y0 + y1) / 2], 0.18),
			[x0 - 0.3, y1],
		]);
	const main = square(-3.4, 5.4, 9.5, 21);
	const fore = square(5.2, 10.8, 10, 17.6);
	/** @type {Poly} */
	const lateen = [
		[-12.4, 8.2],
		[-4.6, 19.6],
		[-8, 9],
	];
	/** @type {Line[]} */
	const yards = [
		seg([-4.4, 21], [6.4, 21], 0.7),
		seg([-4, 9.5], [6, 9.5], 0.6),
		seg([4.4, 17.6], [11.6, 17.6], 0.6),
		seg([-13, 7.6], [-4, 20.4], 0.6),
	];
	// The flag flies at the masthead, its lower edge just above the main yard
	// (y = 21; the cloth is drawn 10 above the pole's foot), streaming aft —
	// she sails to the right. The pole runs behind the sails like the mast;
	// the cloth goes in front, so the sails' outlines can't swallow it on a
	// small ship.
	const [cloth, pole] = D.flags ? flag({ ...D, flagLen: 8, flagFolds: 2 }, 1, 16.2, -1) : [];
	return [
		{ solid: [], free: [...rigging, ...masts] },
		...(pole ? [pole] : []),
		{ solid: [lateen], shadeArea: rect(-9, 8, 6, 14) },
		{
			solid: [main],
			shadeArea: rect(1, 9, 8, 13),
			lines: hatch(rect(1, 9, 8, 13), 70, D.hatch * 1.4),
		},
		{ solid: [fore], shadeArea: rect(8, 9, 6, 10) },
		{ solid: [], free: yards },
		...(cloth ? [cloth] : []),
		{ solid: [hull], role: 'wood', shadeArea: rect(-14, -3, 28, 3.6), lines: strakes },
	];
}

/**
 * Timber pier running out to the right from (0, 0), `len` long: a plank
 * deck with a front edge and posts standing down into the water.
 * @param {number} len
 * @returns {Part[]}
 */
export function pier(len) {
	const dp = depthVec(4.4);
	/** @type {Poly} */
	const deck = [
		[0, 0],
		[len, 0],
		[len + dp[0], dp[1]],
		[dp[0], dp[1]],
	];
	/** @type {Line[]} */
	const planks = [];
	for (let x = 1.6; x < len; x += 1.6) planks.push(seg([x, -0.5], [x + dp[0], dp[1] + 0.5], 0.35));
	/** @type {Line[]} */
	const posts = [];
	for (let x = 1.5; x <= len; x += 5) posts.push(seg([x, -1], [x, -4.2], 1));
	return [
		{ solid: [], free: posts },
		{ solid: [deck], role: 'wood', lines: planks },
		{ solid: [rect(0, -1.1, len, 1.1)], role: 'wood', shaded: true },
	];
}

/** Clock face: a ringed dial with hour ticks and two hands. */
function clockFace(/** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ r) {
	/** @type {Line[]} */
	const ticks = [];
	for (let a = 0; a < 360; a += 30) {
		const t = (a * Math.PI) / 180;
		ticks.push(
			seg(
				[cx + Math.cos(t) * r * 0.72, cy + Math.sin(t) * r * 0.72],
				[cx + Math.cos(t) * r * 0.95, cy + Math.sin(t) * r * 0.95],
				0.4,
			),
		);
	}
	/** @type {Part[]} */
	const parts = [
		{
			solid: [circle(cx, cy, r)],
			lines: [
				...ticks,
				seg([cx, cy], [cx, cy + r * 0.62], 0.7),
				seg([cx, cy], [cx + r * 0.45, cy - r * 0.2], 0.7),
			],
		},
	];
	return parts;
}

/**
 * Clock tower: a tall, slender square tower with a clock face under its
 * spire (or dome).
 * @param {Design} D
 * @returns {Part[]}
 */
export function clocktower(D) {
	return belfry(D, { w: 11, h: 40, clock: true, finial: D.flourish > 0.4 });
}

/**
 * Standalone tent — a ridge tent, or a hide cone in round-hut cultures.
 * @param {Design} D
 * @param {{w?: number}} [o]
 * @returns {Part[]}
 */
export function tent(D, o = {}) {
	const w = o.w ?? 16;
	return D.houseForm === 'round' || D.houseForm === 'stilt'
		? coneTent(D, w)
		: ridgeTent(D, w, 0.55);
}

/**
 * Pavilion: a round tournament tent — a canvas drum with an open door
 * flap, a scalloped valance and a tall cone roof striped in the roof
 * colour, a pennant on the king pole.
 * @param {Design} D
 * @param {{r?: number}} [o]
 * @returns {Part[]}
 */
export function pavilion(D, o = {}) {
	const r = o.r ?? 10,
		ry = r * 0.34,
		h = 7 * D.stature;
	const R = r + 1.2,
		rh = r * 1.5 * D.stature;
	/** @type {Pt} */ const apex = [0, h + rh];
	const body = /** @type {Poly} */ ([...ell(0, 0, r, ry, 180, 360), [r, h], [-r, h]]);
	/** @type {Poly} */
	const roof = [
		...ell(0, h, R, ry, 180, 360),
		...sag([R, h], apex, [0, h], 0.12).slice(1),
		...sag(apex, [-R, h], [0, h], 0.12).slice(1, -1),
	];
	// Scalloped valance hanging from the roof's front edge.
	const n = 8;
	/** @type {Poly} */
	const val = [...ell(0, h, R, ry, 180, 360, n * 3)];
	for (let i = n; i > 0; i--) {
		const a1 = ((180 + (180 * i) / n) * Math.PI) / 180,
			am = ((180 + (180 * (i - 0.5)) / n) * Math.PI) / 180;
		val.push([R * Math.cos(a1), h + ry * Math.sin(a1) - 0.6]);
		val.push([R * 0.98 * Math.cos(am), h + ry * Math.sin(am) - 2.4]);
	}
	/** @type {Line[]} */
	const stripes = [];
	for (let t = -75; t < 90; t += 30) {
		const a = (t * Math.PI) / 180;
		stripes.push({ pts: [apex, [R * Math.sin(a), h - ry * Math.cos(a)]], w: 1.1 });
	}
	/** @type {Part[]} */
	const parts = [
		{
			solid: [body],
			shadeArea: rect(r * 0.3, -ry - 2, r * 2, h + ry + 4),
			shadeLines: cylinderHatch(r, -ry - 1, h + 1, D.hatch),
			fills: [
				[
					[-2.6, -ry * 0.98],
					[2.6, -ry * 0.98],
					[0, h - 1],
				],
			],
		},
		{
			solid: [roof],
			role: 'roof',
			shadeArea: rect(R * 0.25, h - ry - 2, R * 2, rh + ry + 4),
			lines: stripes,
		},
		{ solid: [val], role: 'roof', shadeArea: rect(R * 0.25, h - ry - 4, R * 2, ry + 4) },
	];
	if (D.flags) parts.unshift(...flag(D, 0, flagFoot(D, [roof], apex, 1)));
	else parts.push({ solid: [], free: [{ pts: [apex, [0, h + rh + 2.4]], w: 0.9 }] });
	return parts;
}

/**
 * Cathedral: a long nave seen gable-on behind a twin-towered west front,
 * with a rose window over a great arched door.
 * @param {Design} D
 * @returns {Part[]}
 */
export function cathedral(D) {
	const w = 18,
		h = 20 * D.stature,
		rh = w * 0.55 * Math.max(D.pitch, 0.7),
		ov = 1;
	const P = boxProjector(34, D.perspective, h, h + rh);
	/** @type {Pt} */ const L = [-w / 2 - ov, h];
	/** @type {Pt} */ const R = [w / 2 + ov, h];
	/** @type {Pt} */ const A = [0, h + rh];
	const mid = /** @type {Pt} */ ([0, h + rh * 0.35]);
	const la = sag(L, A, mid, D.concave);
	const ar = sag(A, R, mid, D.concave);
	const side = /** @type {Poly} */ ([
		[w / 2, 0],
		P.back([w / 2, 0]),
		P.back([w / 2, h]),
		[w / 2, h],
	]);
	const right = /** @type {Poly} */ ([...ar, ...ar.map(P.back).reverse()]);
	/** @type {Pt} */ const rose = [0, h * 0.68];
	/** @type {Poly[]} */
	const sideWindows = [];
	for (let i = 1; i < 5; i++)
		sideWindows.push(P.face(lancet(0, 0, 2.2, h * 0.45), w / 2, h * 0.25, i / 5));
	const tw = 9,
		th = 40 * D.stature;
	const towerAt = (/** @type {number} */ x) =>
		place(belfry(D, { w: tw, h: th / D.stature, finial: true }), { x });
	return [
		...towerAt(-w / 2 - tw / 2 + 1),
		{
			solid: [side],
			shaded: true,
			lines: [...hatch(side, 65, D.hatch), ...(D.masonry ? faceCourses(P, w / 2, 0, h) : [])],
			fills: sideWindows,
		},
		{ solid: [right], role: 'roof', shaded: true, lines: hatch(right, -28, D.hatch) },
		{
			solid: [rect(-w / 2, 0, w, h), [...la, ...ar.slice(1)]],
			fills: [archOpening(0, 0, 6.4, 10), circle(rose[0], rose[1], 3.4)],
			cuts: roseCuts(rose),
			lines: D.masonry ? stoneCourses(-w / 2, w / 2, 0, h + rh) : [],
		},
		...(D.flourish > 0.25 ? finialOn(D, [right, [...la, ...ar.slice(1)]], A) : []),
		...towerAt(w / 2 + tw / 2 - 1),
	];
}

/**
 * Witch's hut: a crooked round hut with a steep, shaggy thatch, perched on
 * leaning stilts over the bog, a smoking chimney pot through the roof.
 * @param {Design} D
 * @returns {Part[]}
 */
export function witchHut(D) {
	const d = { ...D, pitch: Math.max(D.pitch, 1.1), concave: Math.max(D.concave, 0.14) };
	const r = 6,
		lift = 6 * D.stature,
		R = r + 1.4;
	const deck = /** @type {Poly} */ ([
		...ell(0, lift - 1.4, R, R * 0.34, 180, 360),
		...ell(0, lift, R, R * 0.34, 0, 180),
	]);
	/** @type {Line[]} */
	const posts = [];
	for (const a of [200, 245, 300, 340]) {
		const t = (a * Math.PI) / 180;
		const x = R * 0.78 * Math.cos(t),
			y = R * 0.78 * 0.34 * Math.sin(t);
		posts.push(seg([x, y - 2], [x, y + lift - 1.2], 1));
	}
	/** @type {Line[]} */
	const ladder = [
		seg([-R - 2.4, -2.6], [-R + 0.2, lift - 1], 0.6),
		seg([-R - 0.4, -2.6], [-R + 1.8, lift - 1], 0.6),
	];
	for (let i = 1; i < 4; i++) {
		const t = i / 4;
		ladder.push(
			seg(
				[-R - 2.4 + 2.6 * t, -2.6 + (lift + 1.6) * t],
				[-R - 0.4 + 2.2 * t, -2.6 + (lift + 1.6) * t],
				0.5,
			),
		);
	}
	const hut = roundHut(d, { r });
	// Dome culture: the hut stands bare on its deck (there is no thatch for
	// a chimney pot to vent through).
	if (D.towerRoof === 'dome') {
		return [
			{ solid: [], free: [...posts, ...ladder] },
			{ solid: [deck], role: 'wood', shadeArea: rect(R * 0.3, lift - R, R * 2, R * 2) },
			...place(hut, { y: lift - 0.4 }),
		];
	}
	const rh = (r + 1.6) * 2 * d.pitch * 0.9,
		hh = 6 * D.stature;
	// A tapered chimney pot poking out of the thatch's lit flank.
	const py = hh + rh * 0.38;
	/** @type {Poly} */
	const pot = [
		[-r * 0.55, py],
		[-r * 0.55 + 2.2, py],
		[-r * 0.55 + 1.9, py + rh * 0.36],
		[-r * 0.55 + 0.3, py + rh * 0.36],
	];
	return [
		{ solid: [], free: [...posts, ...ladder] },
		{ solid: [deck], role: 'wood', shadeArea: rect(R * 0.3, lift - R, R * 2, R * 2) },
		...place([...hut, { solid: [pot] }], { y: lift - 0.4 }),
	];
}

/**
 * Standalone wall segment: a straight run of crenellated stone, 36 long,
 * seen square-on with a shaded end face (the Wall building).
 * @param {Design} D
 * @returns {Part[]}
 */
export function wallSegment(D) {
	const x0 = -18,
		x1 = 18,
		wh = 9 * D.stature;
	const v = depthVec(4);
	const front = crenellated(x0, x1, 0, wh, { merlon: 2.2, notch: 2 });
	const sideFace = /** @type {Poly} */ ([[x1, 0], add([x1, 0], v), add([x1, wh], v), [x1, wh]]);
	// Both bodies take their texture from the stone pattern fill.
	return [
		{ solid: [sideFace], role: 'wall-stone', shaded: true, lines: hatch(sideFace, 65, D.hatch) },
		{ solid: [front], role: 'wall-stone' },
	];
}
