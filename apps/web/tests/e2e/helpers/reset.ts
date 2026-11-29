/**
 * helpers/reset.ts — API-based test data cleanup utilities.
 *
 * Call these from test.beforeAll hooks (or auth.setup) to ensure each test
 * suite starts from a blank slate, regardless of what previous runs left
 * behind.
 *
 * All functions obtain a fresh access token via the test-user credentials,
 * then make direct API calls to wipe the relevant data.  No browser required.
 *
 * Usage:
 *   import { resetCharacters, resetAll } from './helpers/reset';
 *
 *   test.describe('My suite', () => {
 *     test.beforeAll(async () => { await resetAll(); });
 *     // …tests…
 *   });
 */

const API = 'http://127.0.0.1:3000/api/v1';
const CREDS = {
	email: 'test@ironledger.local',
	password: 'IronLedgerTest2024!',
	captchaToken: 'dev-bypass',
};

// ── Auth ──────────────────────────────────────────────────────────────────────

/** Log in as the E2E test user and return a short-lived access token. */
export async function getTestToken(): Promise<string> {
	const res = await fetch(`${API}/auth/login`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(CREDS),
	});
	if (!res.ok) throw new Error(`E2E test login failed: ${res.status} ${await res.text()}`);
	return ((await res.json()) as { accessToken: string }).accessToken;
}

/** Auth-only header — for GET and DELETE requests (no body). */
function auth(tok: string): Record<string, string> {
	return { Authorization: `Bearer ${tok}` };
}

/** Auth + JSON content-type header — for PATCH and POST requests with a body. */
function json(tok: string): Record<string, string> {
	return { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' };
}

// ── Individual reset functions ────────────────────────────────────────────────

/**
 * Delete every character for the test user.
 * Deletes sequentially to smooth the write burst (Postgres handles concurrency fine).
 */
export async function resetCharacters(token?: string): Promise<void> {
	const tok = token ?? (await getTestToken());
	const res = await fetch(`${API}/characters`, { headers: auth(tok) });
	if (!res.ok) throw new Error(`GET /characters failed: ${res.status}`);
	const list = (await res.json()) as Array<{ id: string }>;
	for (const c of list) {
		const del = await fetch(`${API}/characters/${c.id}`, { method: 'DELETE', headers: auth(tok) });
		if (!del.ok && del.status !== 404) {
			throw new Error(`DELETE /characters/${c.id} failed: ${del.status}`);
		}
	}
}

/** Replace the foe-encounter list with an empty array. */
export async function resetFoes(token?: string): Promise<void> {
	const tok = token ?? (await getTestToken());
	await fetch(`${API}/session/encounters`, {
		method: 'PATCH',
		headers: json(tok),
		body: JSON.stringify({ encounters: [] }),
	});
}

/** Replace the expedition list with an empty array. */
export async function resetExpeditions(token?: string): Promise<void> {
	const tok = token ?? (await getTestToken());
	await fetch(`${API}/session/expeditions`, {
		method: 'PATCH',
		headers: json(tok),
		body: JSON.stringify({ expeditions: [] }),
	});
}

/** Seed one expedition (a journey, site or scene, as given) after the
 *  others. Returns its id. */
export async function seedExpedition(
	exp: Record<string, unknown> & { type: 'journey' | 'site' | 'scene'; name: string },
	token?: string,
): Promise<string> {
	const tok = token ?? (await getTestToken());
	const id = crypto.randomUUID();
	const res = await fetch(`${API}/session/expeditions`, {
		method: 'PATCH',
		headers: json(tok),
		body: JSON.stringify({
			expeditions: [{ id, difficulty: 'dangerous', ticks: 0, notes: '', complete: false, ...exp }],
		}),
	});
	if (!res.ok) throw new Error(`seed expedition failed: ${res.status} ${await res.text()}`);
	return id;
}

/** Replace the communities, NPC, and places lists with empty arrays. */
export async function resetCommunities(token?: string): Promise<void> {
	const tok = token ?? (await getTestToken());
	await Promise.all([
		fetch(`${API}/session/communities`, {
			method: 'PATCH',
			headers: json(tok),
			body: JSON.stringify({ communities: [] }),
		}),
		fetch(`${API}/session/npcs`, {
			method: 'PATCH',
			headers: json(tok),
			body: JSON.stringify({ npcs: [] }),
		}),
		fetch(`${API}/session/places`, {
			method: 'PATCH',
			headers: json(tok),
			body: JSON.stringify({ places: [] }),
		}),
	]);
}

/** Clear the entire session log. */
export async function resetLog(token?: string): Promise<void> {
	const tok = token ?? (await getTestToken());
	await fetch(`${API}/session/log`, { method: 'DELETE', headers: auth(tok) });
}

/**
 * Remove every marker from every map the test user owns (leaves the maps and
 * their backgrounds intact). Markers persist server-side, so tests that create
 * them must clear them to stay idempotent — call from beforeEach *before*
 * navigating so the page loads a marker-free map.
 */
export async function clearMapMarkers(token?: string): Promise<void> {
	const tok = token ?? (await getTestToken());
	const res = await fetch(`${API}/session/maps`, { headers: auth(tok) });
	if (!res.ok) return; // no maps yet — nothing to clear
	const { maps: rows = [] } = (await res.json()) as { maps?: Array<{ id: string }> };
	for (const m of rows) {
		await fetch(`${API}/session/maps/${m.id}/markers`, {
			method: 'PUT',
			headers: json(tok),
			body: JSON.stringify({ markers: [] }),
		});
	}
}

/** Delete every map the test user owns (background + markers go with it).
 *  Sequential DELETEs to smooth the write burst (Postgres). */
export async function clearAllMaps(token?: string): Promise<void> {
	const tok = token ?? (await getTestToken());
	const res = await fetch(`${API}/session/maps`, { headers: auth(tok) });
	if (!res.ok) return;
	const { maps: rows = [] } = (await res.json()) as { maps?: Array<{ id: string }> };
	for (const m of rows) {
		await fetch(`${API}/session/maps/${m.id}`, { method: 'DELETE', headers: auth(tok) });
	}
}

/** A map's detail as returned by the API — enough to assert import results
 *  (markers + owner linkage) server-side without fragile UI navigation. */
export interface MapDetail {
	id: string;
	name: string;
	markers: Array<{ label?: string; layer?: string }>;
	settings: { layers?: unknown; activeLayer?: string };
	ownerKind: 'community' | 'place' | 'journey' | 'site' | null;
	ownerId: string | null;
}

/** List the test user's maps with their markers + owner linkage. */
export async function fetchMaps(token?: string): Promise<MapDetail[]> {
	const tok = token ?? (await getTestToken());
	const res = await fetch(`${API}/session/maps`, { headers: auth(tok) });
	if (!res.ok) return [];
	const { maps: rows = [] } = (await res.json()) as { maps?: Array<{ id: string }> };
	const out: MapDetail[] = [];
	for (const m of rows) {
		const detail = await fetch(`${API}/session/maps/${m.id}`, { headers: auth(tok) });
		if (detail.ok) out.push((await detail.json()) as MapDetail);
	}
	return out;
}

// ── Seeding ───────────────────────────────────────────────────────────────────

/**
 * Create one character for the test user.
 * Call after resetCharacters() so specs that need a character can skip the
 * slow UI-based creation path in beforeEach.
 */
export async function seedCharacter(
	name = 'Test Character',
	token?: string,
	/** Character data to start with (fields, assets, background, …). */
	data?: Record<string, unknown>,
): Promise<void> {
	const tok = token ?? (await getTestToken());
	const res = await fetch(`${API}/characters`, {
		method: 'POST',
		headers: json(tok),
		body: JSON.stringify(data ? { name, data: { name, ...data } } : { name }),
	});
	if (!res.ok) throw new Error(`POST /characters failed: ${res.status} ${await res.text()}`);
}

/**
 * Seed one community via the session-collections PATCH endpoint (passthrough
 * array). Returns the created id. Use after resetCommunities() so the
 * Connections rail has a community to filter on.
 */
export async function seedCommunity(name = 'Seed Community', token?: string): Promise<string> {
	const tok = token ?? (await getTestToken());
	const id = crypto.randomUUID();
	const community = {
		id,
		name,
		region: '',
		location: '',
		locationDescription: '',
		trouble: '',
		notes: '',
		createdAt: Date.now(),
	};
	const res = await fetch(`${API}/session/communities`, {
		method: 'PATCH',
		headers: json(tok),
		body: JSON.stringify({ communities: [community] }),
	});
	if (!res.ok) throw new Error(`seed community failed: ${res.status} ${await res.text()}`);
	return id;
}

/**
 * Seed one foe encounter (the transient "combat card" a session tracks —
 * not the catalogue FoeDef). Returns the created id. `foeId` defaults to
 * a real base-catalogue slug so `findFoe()` in the exporter resolves to a
 * real name if the encounter's customName is left blank; passing a
 * bespoke foeId is fine, the tests care about the encounter's own id +
 * customName.
 */
export async function seedFoeEncounter(
	{
		name = 'Seed Foe',
		foeId = 'brigands',
		ticks = 0,
	}: { name?: string; foeId?: string; ticks?: number } = {},
	token?: string,
): Promise<string> {
	const tok = token ?? (await getTestToken());
	const id = crypto.randomUUID();
	const encounter = {
		id,
		foeId,
		quantity: 'few',
		effectiveRank: 2,
		ticks,
		notes: '',
		customName: name,
		vanquished: false,
	};
	const res = await fetch(`${API}/session/encounters`, {
		method: 'PATCH',
		headers: json(tok),
		body: JSON.stringify({ encounters: [encounter] }),
	});
	if (!res.ok) throw new Error(`seed foe encounter failed: ${res.status} ${await res.text()}`);
	return id;
}

/** Seed one NPC (see seedCommunity). Returns the created id. */
export async function seedNpc(name = 'Seed NPC', token?: string): Promise<string> {
	const tok = token ?? (await getTestToken());
	const id = crypto.randomUUID();
	const npc = {
		id,
		name,
		role: '',
		goal: '',
		descriptor: '',
		relationship: 'neutral',
		location: '',
		notes: '',
		createdAt: Date.now(),
	};
	const res = await fetch(`${API}/session/npcs`, {
		method: 'PATCH',
		headers: json(tok),
		body: JSON.stringify({ npcs: [npc] }),
	});
	if (!res.ok) throw new Error(`seed NPC failed: ${res.status} ${await res.text()}`);
	return id;
}

// ── Full reset ────────────────────────────────────────────────────────────────

/**
 * Wipe ALL persistent data for the test user in one shot:
 *   characters · foe encounters · expeditions · communities · NPCs · session log · maps
 *
 * Maps are included because they persist server-side and count against a
 * per-user cap; leaving them behind lets successive runs accumulate maps until
 * an import that bundles them hits the limit (a 422 that surfaces as a spurious
 * "Maps couldn't be imported" issue). Map suites that need a blank slate get it
 * for free; they may still call clearAllMaps() explicitly (idempotent).
 *
 * Pass a pre-fetched token to skip the redundant login round-trip when you
 * already have one (e.g. from auth.setup.ts).
 */
export async function resetAll(token?: string): Promise<void> {
	const tok = token ?? (await getTestToken());
	// Characters are deleted sequentially to smooth the write burst (Postgres).
	await resetCharacters(tok);
	// Session collections and log are each a single atomic write — safe to parallelize.
	await Promise.all([
		resetFoes(tok),
		resetExpeditions(tok),
		resetCommunities(tok),
		resetLog(tok),
		resetExpansions(tok),
	]);
	// Maps are their own resource (background + markers) — clear last.
	await clearAllMaps(tok);
}

// ── Extension choices ─────────────────────────────────────────────────────────

/**
 * Set the test user's extension choices, kept on their account (not in the
 * browser): true / false sets one, null clears it back to the extension's
 * default. A page loaded (or reloaded) after this reads them. They outlast
 * the test, so a spec that sets them puts them back with resetExpansions.
 */
export async function setExpansions(
	choices: Record<string, boolean | null>,
	token?: string,
): Promise<void> {
	const tok = token ?? (await getTestToken());
	const res = await fetch(`${API}/session/extensions`, {
		method: 'PATCH',
		headers: json(tok),
		body: JSON.stringify({ extensions: choices }),
	});
	if (!res.ok) throw new Error(`set extensions failed: ${res.status} ${await res.text()}`);
}

/** Every extension back to its default: Delve and Lodestar on, YRT off. */
export async function resetExpansions(token?: string): Promise<void> {
	await setExpansions({ delve: null, yrt: null, lodestar: null, sample: null }, token);
}
