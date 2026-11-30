// =============================================================================
// Settlement kit — browser playground (PROTOTYPE)
//
// Bundled into a self-contained page by build-playground.mjs. Every Design
// knob, the wall/outline drawing options and every colour role get a
// control; icons regenerate in the page on each change. The culture presets
// are the culture plugins (cultures/*.json), baked in at build time; Export
// culture downloads the current knobs + colours as a new plugin file.
// =============================================================================

import {
	DEFAULT_DESIGN,
	makeDesign,
	upgradeDesign,
} from '../../src/lib/settlement-kit/pieces3d.js';
import {
	BUILDINGS,
	TEMPLATES,
	building,
	pieces,
	settlement,
} from '../../src/lib/settlement-kit/layouts3d.js';
import {
	PATTERN_ROLES,
	FLAT_WALLS,
	LINE_MIX,
	PATTERN_SHADE,
	TEXTURE_ROLES,
	patternDefs,
} from '../../src/lib/settlement-kit/patterns.js';
import { LAYERS, place, renderLayered } from '../../src/lib/settlement-kit/render.js';
import { ruinPlaced } from '../../src/lib/settlement-kit/ruins3d.js';

/** @typedef {import('../../src/lib/settlement-kit/pieces3d.js').Design} Design */
/** @typedef {import('../../src/lib/settlement-kit/pieces3d.js').Placed} Placed */
/** @typedef {import('../../src/lib/settlement-kit/generate.js').Culture} Culture */

/** Culture plugins by display name, injected by build-playground.mjs. */
const CULTURES = /** @type {Record<string, Culture>} */ (
	Object.fromEntries(
		/** @type {Culture[]} */ (/** @type {any} */ (globalThis).__SETTLEMENT_CULTURES__ ?? []).map(
			(c) => [c.source && c.source !== 'base' ? `${c.name} (${c.source})` : c.name, c],
		),
	)
);

/** The app's d6 (an SVG), injected by build-playground.mjs, for the dice buttons. */
const D6 = /** @type {string} */ (/** @type {any} */ (globalThis).__SETTLEMENT_D6__ ?? '');

const K = 2; // geometry at 2× while line weights stay put → finer hatching

/**
 * @typedef {{key: string, label: string, group: string,
 *   type: 'range' | 'select' | 'check', min?: number, max?: number, step?: number,
 *   options?: string[], design?: boolean, toggle?: Knob}} Knob `toggle`: a switch
 *   drawn in a slider's row, before it, that turns what the slider sets on and
 *   off — the slider greys out while it's off
 */

/** A slider. @param {string} group @param {string} key @param {string} label
 *  @param {number} min @param {number} max @param {number} step @param {boolean} [design]
 *  @returns {Knob} */
const range = (group, key, label, min, max, step, design = true) => ({
	group,
	key,
	label,
	type: 'range',
	min,
	max,
	step,
	design,
});
/** A choice. @param {string} group @param {string} key @param {string} label
 *  @param {string[]} options @param {boolean} [design] @returns {Knob} */
const select = (group, key, label, options, design = true) => ({
	group,
	key,
	label,
	type: 'select',
	options,
	design,
});
/** A switch. @param {string} group @param {string} key @param {string} label
 *  @param {boolean} [design] @returns {Knob} */
const check = (group, key, label, design = true) => ({ group, key, label, type: 'check', design });

/** Every knob, in panel order: Design knobs (`design`, saved with a
 *  culture) and the drawing's own (false). @type {Knob[]} */
const KNOBS = [
	select('Build', 'houseForm', 'House form', ['timber', 'round', 'mound', 'stilt']),
	range('Build', 'stature', 'Stature', 0.6, 1.5, 0.01),
	range('Build', 'scale', 'Scale', 0.7, 1.8, 0.01),
	range('Build', 'flourish', 'Flourish', 0, 1, 0.01),
	check('Build', 'masonry', 'Masonry'),
	check('Build', 'texture', 'Texture'),
	range('Build', 'variety', 'Variety (mixed builders)', 0, 1, 0.05),
	range('Houses', 'longhouse', 'Longhouse share', 0, 1, 0.01),
	range('Houses', 'huts', 'Hut share', 0, 1, 0.01),
	range('Houses', 'pitch', 'Roof pitch', 0.3, 1.4, 0.01),
	range('Houses', 'concave', 'Roof sweep', 0, 0.3, 0.01),
	range('Houses', 'depth', 'House depth', 0.4, 1.2, 0.01),
	range('Houses', 'gable', 'Gable-front share', 0, 1, 0.01),
	range('Houses', 'storeys', 'Two-storey share', 0, 1, 0.01),
	select('Houses', 'window', 'Windows', ['square', 'arched', 'slit', 'round', 'lancet']),
	select('Houses', 'door', 'Doors', ['arched', 'square', 'lancet']),
	check('Houses', 'manyDoors', 'Many doors'),
	range('Houses', 'perspective', 'Perspective', 0, 1, 0.05),
	range('Houses', 'industry', 'Trade buildings', 0, 1, 0.01),
	select('Towers', 'towerRoof', 'Tower cap', ['none', 'cone', 'onion', 'dome', 'lancet']),
	check('Towers', 'towerCrenel', 'Crenellated top'),
	range('Towers', 'towerCorbel', 'Corbel', 0, 1, 0.05),
	range('Towers', 'spire', 'Spire height', 1, 4, 0.05),
	range('Towers', 'taper', 'Tower taper', 0, 0.2, 0.01),
	check('Landmarks', 'church', 'Church'),
	select('Landmarks', 'steeple', 'Steeple', ['square', 'round']),
	select('Landmarks', 'symbol', 'Holy symbol', [
		'none',
		'orb',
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
	select('Landmarks', 'keep', 'Castle keep in', ['none', 'city', 'town', 'all']),
	select('Landmarks', 'market', 'Market square in', ['none', 'town', 'all']),
	check('Flags', 'flags', 'Flags'),
	range('Flags', 'flagLen', 'Flag length', 5, 20, 0.5),
	range('Flags', 'flagFolds', 'Flag folds', 1, 5, 1),
	select('Flags', 'flagShape', 'Flag shape', ['banner', 'pennant', 'swallowtail']),
	range('Walls', 'wallH', 'Wall height', 0.6, 1.6, 0.01),
	check('Walls', 'merlons', 'Merlons'),
	range('Towers', 'towerBow', 'Tower bow', -1, 1, 0.05),
	range('Walls', 'wallBow', 'Wall bow', -1, 1, 0.05),
	range('Walls', 'wallTowers', 'Ring towers (city)', 0, 8, 1),
	select('Walls', 'gate', 'Gate', ['tower', 'twin', 'jawbone']),
	check('Ruin', 'ruin', 'Ruined', false),
	range('Ruin', 'decay', 'Decay', 0, 1, 0.01, false),
	range('Ruin', 'overgrowth', 'Overgrowth', 0, 1, 0.01, false),
	check('Ruin', 'burned', 'Burned', false),
	select('Drawing', 'tiers', 'Tiers', ['main', 'small', 'large', 'all'], false),
	select('Drawing', 'harbor', 'Harbour', ['none', 'side'], false),
	select(
		'Drawing',
		'walls',
		'Walls',
		['none', 'stone', 'palisade', 'earth', 'hedge', 'bone', 'reef', 'fence'],
		false,
	),
	// The walls' shape — the drawing's, not the culture's.
	select('Drawing', 'wallShape', 'Wall shape', ['round', 'square'], false),
	check('Drawing', 'stilts', 'On stilts', false),
	// What it stands on — the drawing's, not the culture's: settlements and
	// buildings alike.
	select(
		'Drawing',
		'ground',
		'Ground',
		['none', 'dirt', 'grass', 'farmland', 'sand', 'rock', 'snow', 'ice', 'marsh', 'lava', 'water'],
		false,
	),
	// The map's Buildings tab: pieces drawn as buildings, each in a wall of
	// its own (the wall pieces never are) — see building().
	select(
		'Drawing',
		'buildingWalls',
		'Building walls',
		['pieces', 'none', 'stone', 'palisade', 'earth', 'hedge', 'bone', 'reef', 'fence'],
		false,
	),
	select('Drawing', 'join', 'Joins', ['sharp', 'round', 'soft']),
	range('Drawing', 'softRadius', 'Soft radius', 0.2, 2.5, 0.05, false),
	range('Drawing', 'outline', 'Outline', 0.6, 3, 0.05, false),
	// The culture's hatch spacing, and beside it the switch for hatched
	// shading at all — the drawing's, not a culture's: off by default, as
	// IronLedger draws every map icon, shaded faces by colour alone.
	{
		...range('Drawing', 'hatch', 'Hatch spacing', 0.9, 2.6, 0.05),
		toggle: check('Drawing', 'hatching', 'Hatching', false),
	},
	range('Drawing', 'layout', 'Layout seed', 1, 50, 1, false),
];

/** Every knob, a slider's switch included. */
const ALL_KNOBS = KNOBS.flatMap((k) => (k.toggle ? [k, k.toggle] : [k]));

/** Which settlement templates to show. */
const TIER_SETS = /** @type {Record<string, (keyof typeof TEMPLATES)[]>} */ ({
	main: ['hamlet', 'village', 'town', 'city'],
	small: ['stead', 'camp', 'outpost', 'hamlet'],
	large: ['hold', 'city', 'capital', 'freeport'],
	all: /** @type {(keyof typeof TEMPLATES)[]} */ (Object.keys(TEMPLATES)),
});

const DRAWING = {
	ruin: false,
	decay: 0.45,
	overgrowth: 0.5,
	burned: false,
	tiers: 'main',
	harbor: 'none',
	walls: 'none',
	wallShape: 'round',
	stilts: false,
	hatching: false,
	ground: 'none',
	buildingWalls: 'pieces',
	softRadius: 0.9,
	outline: 1.4,
	layout: 1,
};

/** @type {Record<string, Record<string, string>>} */
const PALETTES = {
	Parchment: {
		wall: '#EFEADF',
		roof: '#D9776B',
		wood: '#C9A97C',
		earth: '#94744F',
		water: '#8FB0B8',
		ink: '#3B2F28',
		flag: '#4A3B32',
		halo: '#F4EFE4',
	},
	'Ironlands slate': {
		wall: '#E6E3DA',
		roof: '#6F8296',
		wood: '#A89A7E',
		earth: '#7D6A50',
		water: '#8FB0B8',
		ink: '#2C2A28',
		flag: '#8C2F2A',
		halo: '#F4EFE4',
	},
	Autumn: {
		wall: '#F2E6CF',
		roof: '#C8732E',
		wood: '#B88A55',
		earth: '#9A7448',
		water: '#8FB0B8',
		ink: '#3A2A1C',
		flag: '#6B2B1C',
		halo: '#F7EEDC',
	},
	Verdigris: {
		wall: '#EDEBE3',
		roof: '#5E9C8A',
		wood: '#B7A27F',
		earth: '#82705A',
		water: '#8FB0B8',
		ink: '#26302D',
		flag: '#B5452F',
		halo: '#F4F2EA',
	},
	'Ink only': {
		wall: '#FFFFFF',
		roof: '#FFFFFF',
		wood: '#FFFFFF',
		earth: '#FFFFFF',
		water: '#8FB0B8',
		ink: '#222222',
		flag: '#222222',
		halo: '#FFFFFF',
	},
};
const COLOUR_ROLES = [
	['roof', 'Marker (roofs)'],
	['wall', 'Walls'],
	['wood', 'Wood'],
	['earth', 'Earth'],
	['water', 'Water'],
	['flag', 'Flags'],
	['ink', 'Ink'],
	['halo', 'Halo'],
];

/** @type {Design & Record<string, any>} */
let design = { ...DEFAULT_DESIGN };
/** @type {Record<string, any>} */
const drawing = { ...DRAWING };
/** @type {number | null} */
let seed = null;
/** Name shown in the status line and used in export filenames. */
let cultureName = 'Default culture';
/** Key of the loaded culture (preset or import), reused on export; null → slug of the name. @type {string | null} */
let cultureKey = null;

/** Per-icon pattern-id scope: url(#…) resolves document-wide. */
let iconSeq = 0;

/**
 * `<pattern>` defs for the patterned wall roles. The materials have fixed
 * colours; every -shade tile mixes toward the page's --ink the way
 * wall-shade does, so it follows the ink picker live. bakedSvg() resolves
 * the CSS for downloads.
 * @param {string[]} roles
 */
function wallPatterns(roles) {
	return patternDefs(
		roles,
		(role) => ({
			ink: 'var(--ink)',
			tone: (c) =>
				role.endsWith('-shade') ? `color-mix(in srgb,${c} ${PATTERN_SHADE * 100}%,var(--ink))` : c,
		}),
		`pg${++iconSeq}`,
	);
}

/** A wall's flat material colour, its -shade mixed toward the page's --ink.
 *  @param {string} role */
function flatFill(role) {
	const hex = FLAT_WALLS[role.replace(/-shade$/, '')] ?? FLAT_WALLS['wall-stone'];
	return role.endsWith('-shade')
		? `color-mix(in srgb,${hex} ${PATTERN_SHADE * 100}%,var(--ink))`
		: hex;
}

/** An outline's colour (patterns.js lineColour()), mixed live toward the
 *  page's --ink: a darker shade of its role's picker colour, or of a
 *  patterned wall's flat material colour. @param {string} lineRole */
function lineFill(lineRole) {
	const role = lineRole.replace(/-line$/, '');
	const base = PATTERN_ROLES.has(role)
		? (FLAT_WALLS[role] ?? FLAT_WALLS['wall-stone'])
		: `var(--${role})`;
	return `color-mix(in srgb,${base} ${LINE_MIX * 100}%,var(--ink))`;
}

/** @param {Placed[]} items */
function svg(items) {
	const parts = items.flatMap((it) =>
		place(it.piece, { ...it, x: (it.x ?? 0) * K, y: (it.y ?? 0) * K, s: (it.s ?? 1) * K }),
	);
	const {
		layers,
		silhouette,
		bounds: b,
	} = renderLayered(parts, {
		outline: drawing.outline,
		join: design.join,
		softRadius: drawing.softRadius,
		texture: design.texture,
		hatching: drawing.hatching,
	});
	const vb = [b.x - 3, b.y - 3, b.w + 6, b.h + 6].map((n) => n.toFixed(1)).join(' ');
	const used = LAYERS.filter((l) => layers[l]);
	// Texture off: every wall in its flat material colour, as the map draws it.
	const { defs, url } = wallPatterns(design.texture ? used : []);
	const paths = used.map((l) =>
		l.endsWith('-line')
			? `<path data-role="${l}" style="fill:${lineFill(l)}" d="${layers[l]}"/>`
			: PATTERN_ROLES.has(l)
				? `<path data-role="${l}" style="fill:${design.texture ? url(l) : flatFill(l)}" d="${layers[l]}"/>`
				: `<path data-role="${l}" d="${layers[l]}"/>`,
	);
	return `<svg class="ic" xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${defs}<path class="sil" d="${silhouette}"/>${paths.join('')}</svg>`;
}

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

function render() {
	const t0 = performance.now();
	const ruin = drawing.ruin
		? {
				decay: drawing.decay,
				overgrowth: drawing.overgrowth,
				burned: drawing.burned,
				seed: drawing.layout,
			}
		: null;
	const opts = {
		walls: drawing.walls,
		wallShape: drawing.wallShape,
		seed: drawing.layout,
		harbor: drawing.harbor,
		stilts: !!drawing.stilts,
		ground: drawing.ground,
		ruin,
	};
	/** @type {[string, string][]} */
	const towns = TIER_SETS[drawing.tiers].map(
		(tier) =>
			/** @type {[string, string]} */ ([
				`${TEMPLATES[tier].label} · ${TEMPLATES[tier].pop}`,
				svg(settlement(tier, design, opts)),
			]),
	);
	// The reference row of pieces — or, as the map's Buildings tab draws
	// them, buildings with walls of their own.
	const bw = drawing.buildingWalls;
	const bits =
		bw === 'pieces'
			? pieces(design, { ground: drawing.ground }).map(
					([t, items]) =>
						/** @type {[string, string]} */ ([t, svg(ruin ? ruinPlaced(items, ruin) : items)]),
				)
			: BUILDINGS.map(
					([key, t]) =>
						/** @type {[string, string]} */ ([
							t,
							svg(
								building(key, design, {
									walls: bw,
									wallShape: drawing.wallShape,
									seed: drawing.layout,
									ground: drawing.ground,
									stilts: !!drawing.stilts,
									ruin,
								}),
							),
						]),
				);
	const card = (/** @type {[string, string]} */ [t, s], cls = '') =>
		`<figure class="${cls}" data-name="${t}">${s}<figcaption>${t}<span class="dl"><button data-fmt="svg">SVG</button><button data-fmt="png">PNG</button></span></figcaption></figure>`;
	$('towns').innerHTML = towns.map((c) => card(c, 'big')).join('');
	$('pieces').innerHTML = bits.map((c) => card(c)).join('');
	$('map').innerHTML = [...towns, ...bits].map(([, s]) => s).join('') + '<span>marker size</span>';
	$('status').textContent = `${cultureName} · rendered in ${Math.round(performance.now() - t0)} ms`;
}

let pending = 0;
function schedule() {
	clearTimeout(pending);
	$('status').textContent = 'Rendering…';
	pending = window.setTimeout(render, 60);
}

/** @param {Knob} k */
function knobValue(k) {
	return k.design ? design[k.key] : drawing[k.key];
}

function buildPanel() {
	const groups = [...new Set(KNOBS.map((k) => k.group))];
	const html = groups
		.map((g) => {
			const rows = KNOBS.filter((k) => k.group === g)
				.map((k) => {
					const id = `k-${k.key}`;
					let input;
					const sw = k.toggle
						? `<input type="checkbox" autocomplete="off" id="k-${k.toggle.key}" aria-label="${k.toggle.label}">`
						: '';
					if (k.type === 'range')
						input = `${sw}<input type="range" autocomplete="off" id="${id}" min="${k.min}" max="${k.max}" step="${k.step}"><output id="${id}-o"></output>`;
					else if (k.type === 'select')
						input = `<select autocomplete="off" id="${id}">${(k.options ?? []).map((o) => `<option>${o}</option>`).join('')}</select>`;
					else input = `<input type="checkbox" autocomplete="off" id="${id}">`;
					return `<label class="row${sw ? ' sw' : ''}" for="${id}"><span>${k.label}</span>${input}</label>`;
				})
				.join('');
			return `<fieldset><legend>${g}</legend>${rows}</fieldset>`;
		})
		.join('');
	const colours = COLOUR_ROLES.map(
		([k, label]) =>
			`<label class="row" for="c-${k}"><span>${label}</span><input type="color" autocomplete="off" id="c-${k}"></label>`,
	).join('');
	$('knobs').innerHTML =
		html +
		`<fieldset><legend>Colours</legend>
		<div class="row roll"><label for="pal">Palette</label><select autocomplete="off" id="pal">${Object.keys(
			PALETTES,
		)
			.map((p) => `<option>${p}</option>`)
			.join(
				'',
			)}</select><button class="dice" id="rollColours" aria-label="Roll the colours" title="Roll the colours (shift-click for the default)">${D6}</button></div>${colours}
		<label class="row" for="flagFollow"><span>Flags follow marker</span><input type="checkbox" autocomplete="off" id="flagFollow"></label></fieldset>`;

	for (const k of ALL_KNOBS) {
		const el = /** @type {HTMLInputElement} */ ($(`k-${k.key}`));
		el.addEventListener('input', () => {
			const v = k.type === 'check' ? el.checked : k.type === 'range' ? Number(el.value) : el.value;
			(k.design ? design : drawing)[k.key] = v;
			if (k.type === 'range') $(`k-${k.key}-o`).textContent = String(v);
			syncToggles();
			schedule();
		});
	}
	for (const [k] of COLOUR_ROLES) $(`c-${k}`).addEventListener('input', applyColours);
	$('flagFollow').addEventListener('change', applyColours);
	$('pal').addEventListener('change', () =>
		setPalette(/** @type {HTMLSelectElement} */ ($('pal')).value),
	);
	// The colours' d6: a rolled palette, which is no preset (the Palette menu
	// goes blank), or, shift-clicked, the default (Parchment).
	$('rollColours').addEventListener('click', (e) => {
		const pal = /** @type {HTMLSelectElement} */ ($('pal'));
		if (e.shiftKey) {
			pal.value = 'Parchment';
			setPalette('Parchment');
		} else {
			pal.value = '';
			setPaletteColours(rollPalette());
		}
	});
}

/**
 * A random palette, drawn the way the presets are: the marker (roofs) any
 * hue, with an ink darkened from it and a flag across the wheel from it;
 * pale stone walls, brown wood and earth, blue-grey water and a parchment
 * halo, each varied within its own range.
 * @returns {Record<string, string>}
 */
function rollPalette() {
	const between = (/** @type {number} */ lo, /** @type {number} */ hi) =>
		lo + Math.random() * (hi - lo);
	const hue = Math.random() * 360;
	return {
		roof: hslHex(hue, between(30, 60), between(42, 62)),
		wall: hslHex(between(30, 55), between(15, 40), between(85, 93)),
		wood: hslHex(between(25, 42), between(25, 45), between(55, 70)),
		earth: hslHex(between(22, 40), between(20, 38), between(38, 52)),
		water: hslHex(between(180, 215), between(15, 35), between(58, 70)),
		ink: hslHex(hue, between(8, 22), between(12, 20)),
		flag: hslHex((hue + between(150, 210)) % 360, between(40, 65), between(30, 45)),
		halo: hslHex(between(35, 50), between(30, 50), between(93, 96)),
	};
}

/**
 * An HSL colour as `#rrggbb`, as the colour inputs take it.
 * @param {number} h hue, 0–360
 * @param {number} s saturation, 0–100
 * @param {number} l lightness, 0–100
 */
function hslHex(h, s, l) {
	const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
	const channel = (/** @type {number} */ n) => {
		const k = (n + h / 30) % 12;
		const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
		return Math.round(c * 255)
			.toString(16)
			.padStart(2, '0');
	};
	return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** Grey each slider whose switch is off. */
function syncToggles() {
	for (const k of KNOBS)
		if (k.toggle) {
			const off = !knobValue(k.toggle);
			/** @type {HTMLInputElement} */ ($(`k-${k.key}`)).disabled = off;
			$(`k-${k.key}-o`).classList.toggle('off', off);
		}
}

function syncPanel() {
	for (const k of ALL_KNOBS) {
		const el = /** @type {HTMLInputElement} */ ($(`k-${k.key}`));
		const v = knobValue(k);
		if (k.type === 'check') el.checked = !!v;
		else
			el.value = String(typeof v === 'number' && k.step && k.step < 1 ? Number(v.toFixed(2)) : v);
		if (k.type === 'range') $(`k-${k.key}-o`).textContent = el.value;
	}
	syncToggles();
}

/** @param {Record<string, string>} p */
function setPaletteColours(p) {
	for (const [k] of COLOUR_ROLES)
		/** @type {HTMLInputElement} */ ($(`c-${k}`)).value = (p[k] ?? '#888888').toLowerCase();
	applyColours();
}

/** @param {string} name */
function setPalette(name) {
	const p = PALETTES[name];
	for (const [k] of COLOUR_ROLES)
		/** @type {HTMLInputElement} */ ($(`c-${k}`)).value = p[k].toLowerCase();
	applyColours();
}

function applyColours() {
	const root = document.documentElement.style;
	const val = (/** @type {string} */ k) => /** @type {HTMLInputElement} */ ($(`c-${k}`)).value;
	for (const [k] of COLOUR_ROLES) root.setProperty(`--${k}`, val(k));
	if (/** @type {HTMLInputElement} */ ($('flagFollow')).checked)
		root.setProperty('--flag', `color-mix(in srgb, ${val('roof')} 70%, ${val('ink')})`);
}

/**
 * Standalone copy of a rendered icon with the current colours baked in
 * (no CSS variables), so it opens anywhere.
 * @param {SVGSVGElement} src
 */
function bakedSvg(src) {
	const out = /** @type {SVGSVGElement} */ (src.cloneNode(true));
	const live = src.querySelectorAll(':scope > path');
	out.querySelectorAll(':scope > path').forEach((p, i) => {
		const cs = getComputedStyle(live[i]);
		// Pattern-filled walls keep their url(#…) — it's in the copied defs;
		// a flat wall's inline var()-coloured fill gives way to its value.
		if (!cs.fill.startsWith('url(')) {
			p.setAttribute('fill', toHex(cs.fill));
			p.removeAttribute('style');
		}
		if (p.classList.contains('sil')) {
			p.setAttribute('stroke', toHex(cs.stroke));
			p.setAttribute('stroke-width', cs.strokeWidth);
			p.setAttribute('stroke-linejoin', 'round');
		}
		p.removeAttribute('class');
	});
	// Wall-pattern tiles: swap each var()-coloured declaration for its value.
	const liveTiles = src.querySelectorAll('pattern [style]');
	out.querySelectorAll('pattern [style]').forEach((el, i) => {
		const cs = getComputedStyle(liveTiles[i]);
		const decls = (el.getAttribute('style') ?? '').split(';').map((d) => {
			const prop = d.split(':')[0].trim();
			return d.includes('var(') ? `${prop}:${toHex(cs.getPropertyValue(prop))}` : d;
		});
		el.setAttribute('style', decls.join(';'));
	});
	out.removeAttribute('class');
	const [, , w, h] = (out.getAttribute('viewBox') ?? '0 0 100 100').split(' ').map(Number);
	out.setAttribute('width', String(Math.round(w * 4)));
	out.setAttribute('height', String(Math.round(h * 4)));
	return new XMLSerializer().serializeToString(out);
}

/**
 * Computed colours come back as rgb(...) or, for color-mix() results,
 * color(srgb r g b) — flatten both to #rrggbb so any SVG tool reads them.
 * @param {string} c
 */
function toHex(c) {
	const m = c.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/);
	const rgb = m
		? m.slice(1, 4).map((v) => Math.round(Number(v) * 255))
		: (c.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number);
	if (rgb.length < 3) return c;
	return '#' + rgb.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
}

/** @param {Blob} blob @param {string} name */
function download(blob, name) {
	const a = document.createElement('a');
	a.href = URL.createObjectURL(blob);
	a.download = name;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** @param {HTMLElement} fig @param {'svg' | 'png'} fmt */
async function exportIcon(fig, fmt) {
	const src = /** @type {SVGSVGElement} */ (fig.querySelector('svg'));
	const text = bakedSvg(src);
	// Name before any " · population" caption suffix.
	const name = (fig.dataset.name ?? 'icon').split(' · ')[0];
	const base = `${name.toLowerCase().replace(/\s+/g, '-')}-${cultureName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
	if (fmt === 'svg') return download(new Blob([text], { type: 'image/svg+xml' }), `${base}.svg`);
	const img = new Image();
	img.src = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
	await img.decode();
	const scale = 512 / Math.max(img.width, img.height);
	const c = document.createElement('canvas');
	c.width = Math.round(img.width * scale);
	c.height = Math.round(img.height * scale);
	/** @type {CanvasRenderingContext2D} */ (c.getContext('2d')).drawImage(
		img,
		0,
		0,
		c.width,
		c.height,
	);
	URL.revokeObjectURL(img.src);
	c.toBlob((b) => b && download(b, `${base}.png`), 'image/png');
}

/**
 * Apply a culture plugin (`{key, name, note, design, palette}`) to the
 * knobs and colours. Design fields are taken only where the default design
 * has a field of the same type, colours only as #rrggbb — anything else is
 * ignored, so a hand-edited file can't wedge the generator.
 * @param {unknown} raw
 */
function importCulture(raw) {
	if (!raw || typeof raw !== 'object') throw new Error('not a culture object');
	const c = /** @type {Record<string, any>} */ (raw);
	if (!c.design || typeof c.design !== 'object') throw new Error('no "design" object');
	/** @type {Record<string, any>} */
	const next = { ...DEFAULT_DESIGN };
	for (const [k, v] of Object.entries(upgradeDesign(c.design)))
		if (k in DEFAULT_DESIGN && typeof v === typeof (/** @type {any} */ (DEFAULT_DESIGN)[k]))
			next[k] = v;
	design = /** @type {Design} */ (next);
	seed = null;
	cultureName = typeof c.name === 'string' && c.name ? c.name : 'Imported culture';
	cultureKey = typeof c.key === 'string' && /^[a-z0-9-]+$/.test(c.key) ? c.key : null;
	$('note').textContent = typeof c.note === 'string' ? c.note : '';
	/** @type {Record<string, string>} */
	const palette = {};
	for (const [k] of COLOUR_ROLES) {
		const v = c.palette?.[k];
		palette[k] =
			typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)
				? v
				: /** @type {HTMLInputElement} */ ($(`c-${k}`)).value;
	}
	setPaletteColours(palette);
	/** @type {HTMLSelectElement} */ ($('preset')).value = '';
	syncPanel();
	schedule();
}

/**
 * The marker-size strip draws its walls flat, and leaves out the line-work
 * texture, as the map does for small icons (a pattern finer than a pixel
 * only muddies the wall) — rules that beat the paths' inline pattern fills.
 */
function flatStripWalls() {
	const css =
		Object.entries(FLAT_WALLS)
			.map(
				([role, hex]) =>
					`#map .ic [data-role=${role}]{fill:${hex}!important}` +
					`#map .ic [data-role=${role}-shade]{fill:color-mix(in srgb,${hex} ${PATTERN_SHADE * 100}%,var(--ink))!important}`,
			)
			.join('') +
		[...TEXTURE_ROLES].map((role) => `#map .ic [data-role=${role}]{display:none}`).join('');
	document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
}

function init() {
	flatStripWalls();
	document.querySelector('main')?.addEventListener('click', (e) => {
		const btn = /** @type {HTMLElement} */ (e.target).closest('button[data-fmt]');
		const fig = btn?.closest('figure');
		if (btn && fig)
			exportIcon(
				/** @type {HTMLElement} */ (fig),
				/** @type {'svg' | 'png'} */ (btn.getAttribute('data-fmt')),
			);
	});
	buildPanel();
	setPalette('Parchment');
	syncPanel();
	const preset = /** @type {HTMLSelectElement} */ ($('preset'));
	preset.innerHTML =
		'<option value="">Preset…</option><option>Default</option>' +
		Object.keys(CULTURES)
			.map((n) => `<option>${n}</option>`)
			.join('');
	preset.addEventListener('change', () => {
		const name = preset.value;
		if (!name) return;
		seed = null;
		if (name === 'Default') {
			design = { ...DEFAULT_DESIGN };
			cultureName = 'Default culture';
			cultureKey = null;
			setPalette('Parchment');
		} else {
			design = upgradeDesign({ ...DEFAULT_DESIGN, ...CULTURES[name].design });
			cultureName = CULTURES[name].name;
			cultureKey = CULTURES[name].key;
			setPaletteColours(CULTURES[name].palette);
			$('note').textContent = CULTURES[name].note;
		}
		if (name === 'Default') $('note').textContent = '';
		syncPanel();
		schedule();
	});
	$('culture').addEventListener('click', (e) => {
		preset.value = '';
		$('note').textContent = '';
		if (e.shiftKey) {
			seed = null;
			design = { ...DEFAULT_DESIGN };
			cultureName = 'Default culture';
		} else {
			seed = Math.floor(Math.random() * 99999) + 1;
			design = makeDesign(seed);
			cultureName = `Culture #${seed}`;
		}
		cultureKey = null;
		syncPanel();
		schedule();
	});
	$('reset').addEventListener('click', () => {
		Object.assign(drawing, DRAWING);
		syncPanel();
		schedule();
	});
	$('export').addEventListener('click', () => {
		const palette = Object.fromEntries(
			COLOUR_ROLES.map(([k]) => [
				k,
				/** @type {HTMLInputElement} */ ($(`c-${k}`)).value.toUpperCase(),
			]),
		);
		const key =
			cultureKey ??
			cultureName
				.toLowerCase()
				.replace(/[^a-z0-9]+/g, '-')
				.replace(/^-|-$/g, '');
		/** @type {Culture} */
		const culture = {
			key,
			name: cultureName,
			note: $('note').textContent ?? '',
			design: { ...design },
			palette: /** @type {Culture['palette']} */ (palette),
		};
		download(
			new Blob([JSON.stringify(culture, null, 2) + '\n'], { type: 'application/json' }),
			`${key}.json`,
		);
		$('status').textContent = `Exported ${key}.json — drop it in an extension's cultures/ folder`;
	});
	// Import: load a culture plugin file to tweak and re-export.
	const importFile = /** @type {HTMLInputElement} */ ($('importFile'));
	$('import').addEventListener('click', () => importFile.click());
	importFile.addEventListener('change', async () => {
		const file = importFile.files?.[0];
		importFile.value = ''; // so picking the same file again re-imports
		if (!file) return;
		try {
			importCulture(JSON.parse(await file.text()));
			$('status').textContent = `Imported ${file.name}`;
		} catch (err) {
			$('status').textContent =
				`Couldn't import ${file.name}: ${err instanceof Error ? err.message : err}`;
		}
	});
	$('copy').addEventListener('click', async () => {
		const text = JSON.stringify({ seed, design, drawing }, null, 2);
		try {
			await navigator.clipboard.writeText(text);
			$('status').textContent = 'Settings copied to the clipboard';
		} catch {
			window.prompt('Copy these settings:', text);
		}
	});
	render();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
