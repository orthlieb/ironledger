# Iron Ledger

Ironsworn TTRPG character tracker. Manage characters, track progress, roll moves, consult oracles, and run expeditions — all in a web-based interface with real-time state persistence.

- This was a first foray into using Claude to do all the coding. It's an experiment not a social commentary.
- That being said, the AI generated images for foes are slop, I'd be open to working with a willing artist to make these much nicer.
- I am not a designer, suggestions for improving the UI are most welcome.
- I have probably misintrepreted or missed a rule here or there, bug reports are definitely welcome.
- **Ironsworn**, the **Delve** expansion, and **Lodestar** are incredible RPGs, I highly encourage you to support [Shawn Tomkin](https://tomkinpress.com/) and purchase his work.

A final note: The YRT expansion that is referred to is a side project I'm working on set in a post-apocalyptic world where technology is indistinguishable from magic.
I'm not ready to release anything yet but you can see some of the the workings in the Conclave spells, the use of mana, and some Oracles.

## Screenshot

![Iron Ledger home screen](docs/images/ironledger-home.webp)

## Tech Stack

| Layer        | Technology                                                                        |
| ------------ | --------------------------------------------------------------------------------- |
| **Frontend** | SvelteKit 2 + Svelte 5 (runes), adapter-node SSR                                  |
| **API**      | Fastify 5, TypeScript, Zod validation                                             |
| **Database** | PostgreSQL 16 with Row-Level Security (Drizzle ORM)                               |
| **Cache**    | Redis (Valkey) — rate limiting, maintenance mode                                  |
| **Auth**     | JWT RS256 (15-min access + 30-day rotating refresh tokens, auto-refresh in hooks) |
| **Process**  | PM2 (cluster mode for API, fork for web)                                          |
| **Proxy**    | Nginx with TLS (Let's Encrypt), rate limiting                                     |

## Monorepo Structure

```
ironledger/
  apps/
    api/          Fastify REST API (port 3000)
    web/          SvelteKit frontend (port 5173 dev / 3001 prod)
  packages/
    shared/       Shared TypeScript types, condition and command parsers
  infra/
    nginx/        Production Nginx config
    scripts/      Server setup, deploy, backup scripts
    docker/       Dev database containers
  docs/           Feature documentation
```

## Quick Start

### Prerequisites

- Node.js 22.17+ (SvelteKit 3's minimum; `.nvmrc` pins 22 — run `nvm use` to select it)
- PostgreSQL 16+ (or Docker)
- Redis 7+ (or Docker)

### Development Setup

```bash
# 1. Clone and install
git clone <repo-url> && cd ironledger
npm install       # also builds packages/shared, which the web app imports

# 2. Start database services (Docker)
docker compose up -d
# Or use: ./infra/scripts/dev-db.sh up

# 3. Create .env from template
cp .env.example .env
# Edit .env — generate JWT keys with:
#   openssl genrsa -out private.pem 2048
#   openssl rsa -in private.pem -pubout -out public.pem
# (Optional) enable the AI Storyteller — generate AI_KEY_ENC_SECRET with:
#   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

# 4. Run database migrations
npm run migrate

# 5. Seed development data (optional)
npm run seed --workspace=apps/api

# 6. Start dev servers (two terminals)
npm run dev       # API on :3000
npm run dev:web   # Web on :5173
```

### Dev Credentials

| Account | Email                    | Password            |
| ------- | ------------------------ | ------------------- |
| Admin   | `admin@ironledger.local` | `adminpassword123!` |
| User    | `dev@ironledger.local`   | `devpassword123!`   |

### Code Style

ESLint and Prettier are wired into the monorepo and enforced in CI (the
build fails on ESLint errors or a Prettier diff). Run from the repo root:

```bash
npm run lint          # ESLint across api, web (incl. Svelte), and shared
npm run lint:fix      # ESLint with autofix
npm run format        # Prettier — rewrite all files in place
npm run format:check  # Prettier — verify formatting (what CI runs)
```

Config lives in `eslint.config.js` (flat config) and `.prettierrc.json`.
Prettier uses 2-space indent for `apps/api` and `packages/shared`, and tabs
for `apps/web` (matching the Svelte tab convention). `any` and unused-var
findings are surfaced as warnings, not errors, so they don't block CI.

## Features

### Character Management

- Create and manage Ironsworn characters
- Full character sheet with stats, tracks, assets, and vows
- Auto-save with 1500ms debounce; pending edits are flushed if you reload or close the tab
- A reload re-opens the character, foe, expedition or connection you had open

### Moves & Dice

- Complete Ironsworn move reference with picker grid
- Action, progress, and spell rolls with 3D animated dice (per-livery colours + texture, customizable in Settings → Dice)
- Live roll formula display (e.g., `d6 + iron[3] + adds[+1] vs d10 & d10`) between spinners and roll button
- Data-driven progress routing: each progress move reads from the correct track (foe, journey, site, bonds, failures) via `progressSource` field
- Move precondition checking (disables moves with unmet requirements)
- Burn momentum to upgrade roll outcomes
- Clickable move cross-references in outcome text
- Strong Hit / Weak Hit / Miss outcomes shown in move detail view

### Oracles

- Oracle table consultation with random rolls
- Linked oracle chains
- "Roll Twice" results auto-combine two independent re-rolls into one result

### Foes & Encounters

- Full foe catalogue from Ironsworn core, Delve supplement, and YRT homebrew
- Per-character encounter tracking with progress tracks
- Ranks 1–5 (Troublesome → Epic) with progress mechanics
- **Escalating Harm** (YRT): foe harm starts at 1 and increases on each Miss; capped at effective rank
- **Escalating Defense** (YRT): foe projects a mana shield that absorbs strikes; defense erodes on each Miss and blocks progress marks while active; cap = progress-per-hit for that rank

### Expeditions

- Journey, Delve Site, and Scene Challenge (from Ironsworn: Lodestar) expedition types
- Progress tracks with waypoint/room mechanics
- Delve tables for site exploration
- Scene Challenges add a 4-segment countdown track alongside the progress track

### Communities & NPCs

- Track settlements and the people who inhabit them
- Oracle-powered random generation for community names, locations (inland/coastal), and NPC names (Ironlander, Elf, Giants, Varou, Trolls variants)
- Free-form notes, region, trouble, and relationship fields per entry
- Settlements, NPCs and Landmarks share one Connections area, switched from a searchable picker with a filter per kind

### Appearance & Liveries

- **Liveries** — pick a display font paired with a chrome palette in Settings → Appearance. All named after mythic or literary figures whose visual world matches the theme. Ships with **Beowulf** (Skranji stone-cut titles over weathered verdigris, default), **Merlin** (calligraphic Simonetta over amber), **Yorick** (Metamorphous over granite), **Vlad** (Nosifer dripping crimson), **Jack** (Berkshire Swash pumpkin), **Elspeth** (witch violet + moss), and **Deckard** (Orbitron sci-fi over void-navy)
- **Drop-in livery packs** — each livery is a single `liveries/<id>/livery.json` (display font, dark/light chrome palette, and 3D-dice skin); a build-time generator compiles them into a manifest + CSS, so adding a new theme needs no code changes. See [docs/liveries.md](docs/liveries.md)
- Independent **light / dark / auto** (system) theme, orthogonal to the livery
- Per-livery **3D dice** colours + texture, overridable in Settings → Dice

### Mobile Support

- Responsive layout down to 360px; tested on Surface Duo
- Below 900px the home page becomes a tab bar (Characters, Foes, Expeditions, Connections) over one area, with the session log pinned underneath; drag the divider to resize the log (its height persists to localStorage). See [docs/mobile.md](docs/mobile.md)
- Picker dialogs (Foes, Moves, Oracles) size to `min(85dvh, 720px)` so they don't collapse behind mobile browser chrome
- Body scroll lock while a modal picker is open

### Session Log

- Persistent session log with interactive links
- Resource changes, moves, oracles, progress, initiative, debilities, menace links
- State-modifying links with strikethrough after click
- Auto-appended "Momentum: Burn Available" log entry when burn is possible on action roll results
- Cascade rules auto-append log entries on resource floor events:
  - **Overflow**: health/spirit drops below 0 → excess converts to momentum loss
  - **Floor**: supply hits 0 → "Supply: Exhausted" with Unprepared debility link; momentum hits −6 → note appended
  - **Floor overflow**: resource already at minimum → "Face a Setback", "Face Death", "Face Desolation", or "Out of Supply" entries with per-point clickable exchange links
- Export includes timestamps for each entry

### AI Storyteller

- Turn a recorded slice of the session log into narrative prose (Claude, ChatGPT, or Gemini)
- **Keys server-side, encrypted at rest** (AES-256-GCM); the browser never holds a provider key or calls a provider directly — it streams through a `/api/ai/generate` proxy
- Per-provider key/model in Settings; a single **global Setup Instructions** system prompt shared across storytellers
- Editable output box (tweak the prose before saving), regenerate-in-place on story entries, and a Markdown **Stories** export
- Requires the `AI_KEY_ENC_SECRET` env var; opt-in, off until a key is configured. See [docs/ai-story.md](docs/ai-story.md)

### Initiative Tracking

- Per-character initiative toggle (None / Foe shield / Character sword) on the character sheet's Core tab
- Set by the initiative links in move outcomes (`/initiative=me`, `/initiative=foe`)

### Admin Panel _(admin users only)_

A dedicated `/admin` page, reached from the **Admin** link in the top nav (only shown to admin-role users). See [docs/admin.md](docs/admin.md).

- **Users tab** — sortable user table with pagination, role management (promote/demote/suspend), clear a user's game data, user delete
- **Invites tab** — invite someone by email and copy their sign-up link; revoke pending invites
- **Logs tab** — live PM2 server log viewer (API/web stdout & stderr), filter, expandable JSON rows, clear a log
- **Tools tab** — maintenance mode (countdown, message, session revocation), registration lock (with a custom message), a daily registration quota, and a broadcast banner for every user

### Maintenance Mode

- Redis-backed system maintenance state shared across instances
- Global countdown banner for all users (polls every 10s)
- Blocks non-admin logins during maintenance
- Revokes all refresh tokens to force logoff
- Admin bypass for login during maintenance
- Full audit logging of maintenance events

### Registration Lock

- Admin can disable new user registration without triggering full maintenance mode
- Locked state shows a custom message on the `/register` page with a link to sign in
- Backed by Redis — survives server restarts

## Scripts

| Command                                 | Description                                                                 |
| --------------------------------------- | --------------------------------------------------------------------------- |
| `npm run dev`                           | Start API dev server                                                        |
| `npm run dev:web`                       | Start web dev server                                                        |
| `npm run build`                         | Build both API and web                                                      |
| `npm run test`                          | Run API test suite (vitest)                                                 |
| `npm run migrate`                       | Run database migrations                                                     |
| `npm run check:web`                     | TypeScript check for web                                                    |
| `npm run screenshots:about -w apps/web` | Regenerate the About page's screenshots ([docs](docs/about-screenshots.md)) |

## Deployment

See [docs/deployment.md](docs/deployment.md) for complete IONOS VPS deployment instructions including:

- One-time server provisioning
- Pushbutton CI/CD via GitHub Actions
- Manual deploy script with rollback
- Database backup strategy
- Horizontal scaling guide
- Maintenance mode workflow

## Documentation

Feature docs are in the `docs/` directory:

| Doc                                                         | Description                                                              |
| ----------------------------------------------------------- | ------------------------------------------------------------------------ |
| [about-screenshots.md](docs/about-screenshots.md)           | Regenerating the About page's app screenshots                            |
| [admin.md](docs/admin.md)                                   | Admin panel — users, logs, maintenance, registration lock                |
| [ai-story.md](docs/ai-story.md)                             | AI Storyteller — encrypted keys, providers, proxy                        |
| [architecture_decisions.md](docs/architecture_decisions.md) | Architecture and design decisions                                        |
| [campaign-map.md](docs/campaign-map.md)                     | Campaign map — markers, connections, icons                               |
| [character-sheet.md](docs/character-sheet.md)               | Character sheet component                                                |
| [command-bar.md](docs/command-bar.md)                       | Command bar — the command language typed, typeahead, how it runs         |
| [communities.md](docs/communities.md)                       | Communities & NPCs — data model, oracle generation                       |
| [data-schema.md](docs/data-schema.md)                       | Catalogue data format spec (moves, assets, oracles, foes)                |
| [deployment.md](docs/deployment.md)                         | IONOS VPS deployment guide                                               |
| [dice-rolling.md](docs/dice-rolling.md)                     | Dice rolling implementation                                              |
| [expansion-toggles.md](docs/expansion-toggles.md)           | Delve / YRT expansion toggle system                                      |
| [expeditions.md](docs/expeditions.md)                       | Expeditions system (Journey, Delve Site, Scene Challenge)                |
| [extensions.md](docs/extensions.md)                         | Extension system — content packs, build-time manifest                    |
| [foes.md](docs/foes.md)                                     | Foes and encounters                                                      |
| [import-schema.md](docs/import-schema.md)                   | User-data export/import JSON (characters, expeditions, connections, log) |
| [liveries.md](docs/liveries.md)                             | Liveries — drop-in font + chrome + dice theme packs                      |
| [log.md](docs/log.md)                                       | Session log with interactive links                                       |
| [mobile.md](docs/mobile.md)                                 | Mobile layout, swipe gestures, and viewport behaviour                    |
| [moves.md](docs/moves.md)                                   | Moves system and dice rolling                                            |
| [notes.md](docs/notes.md)                                   | Notes dialog                                                             |
| [oracles.md](docs/oracles.md)                               | Oracle tables                                                            |
| [tutorials.md](docs/tutorials.md)                           | Point-and-click tutorials (☰ → Tutorials) — writing one on Driver.js    |
| [ui-components.md](docs/ui-components.md)                   | Shared UI design specs (cards, pills, tooltips, side labels)             |
| [extensions/yrt/README.md](extensions/yrt/README.md)        | YRT homebrew data format extensions                                      |

## Credits

- **[Ironsworn](https://ironswornrpg.com/)**, **[Ironsworn: Delve](https://ironswornrpg.com/)**, and **[Ironsworn: Lodestar](https://ironswornrpg.com/)** by Shawn Tomkin — licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Game data sourced from [Datasworn](https://github.com/rsek/datasworn) by rsek. The Scene Challenge moves and official oracle names live in `extensions/lodestar/`.
- The **Stone Lizard** companion (`extensions/delve/assets/`) — a Delve community asset by Shawn Tomkin, shared on the Ironsworn Discord, inspired by Korokage. Its icon is by Carl Orthlieb, CC BY 4.0.
- **[game-icons.net](https://game-icons.net)** — game-themed SVG icons (CC BY 3.0)
- **[Font Awesome](https://fontawesome.com)** — UI icons (Free tier, CC BY 4.0)
- **[The Noun Project](https://thenounproject.com)** — additional UI icons
  - The YRT Confusion mark (`apps/web/src/lib/icons/spiral.svg`) is "spiral" by Jaya99 from Noun Project, CC BY 3.0.
- **[Caeora](https://www.patreon.com/c/caeora/home)** — hand-drawn settlement/structure map icons

## Security

- SSH key-only auth, UFW firewall, fail2ban
- HTTPS with HSTS, CSP, X-Frame-Options (Helmet + Nginx)
- Rate limiting at Nginx and API layers (Redis-backed)
- PostgreSQL Row-Level Security
- Argon2id password hashing (OWASP 2024)
- HaveIBeenPwned password checking
- hCaptcha on registration
- JWT RS256 with refresh token rotation and theft detection
- 2 MB request body limit

## License & Attribution

The Iron Ledger **source code** is licensed under the [MIT License](LICENSE) — use it freely, keep the copyright notice. The MIT license covers the code only. The bundled **game content** is **not** MIT-licensed and is instead under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/):

- The Ironsworn / Delve / Lodestar data (`apps/api/data/`, `extensions/lodestar/`) — Shawn Tomkin's work, attributed below.
- The original **YRT** homebrew expansion (`extensions/yrt/`) — © Carl Orthlieb, released under the same CC BY-NC-SA 4.0 (ShareAlike, since it builds on Ironsworn).

Because that license is NonCommercial, the bundled whole may not be sold.

Iron Ledger is an independent fan project and is not affiliated with or endorsed by Shawn Tomkin or Ironsworn.

This work is based on [Ironsworn](https://ironswornrpg.com), [Ironsworn: Delve](https://ironswornrpg.com), and [Ironsworn: Lodestar](https://ironswornrpg.com), created by Shawn Tomkin, and licensed for use under the [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) license. Game data sourced from [Datasworn](https://github.com/rsek/datasworn) by rsek. Icons by [game-icons.net](https://game-icons.net), [Font Awesome](https://fontawesome.com), [The Noun Project](https://thenounproject.com), and [Caeora](https://www.patreon.com/c/caeora/home). Iron Ledger is free and open source — source available on [GitHub](https://github.com/orthlieb/ironledger).
