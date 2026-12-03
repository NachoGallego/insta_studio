# insta-studio — design

Date: 2026-12-03. Origin: the Mitul Instagram pipeline (`mitul/marketing/instagram`, spec
`mitul/docs/superpowers/specs/2026-11-28-instagram-pipeline-design.md` and
`2026-12-03-instagram-telegram-delivery-design.md`). This repo is a generic copy of it.

## Intent

The owner built a weekly Instagram pipeline for one business (Mitul) and wants the same thing for
their other projects without rebuilding it each time. insta-studio is that pipeline with everything
brand-specific moved into per-brand files, plus a guided setup (`/setup`) in which Claude interviews
the owner and writes those files. After setup, `/insta <brand>` produces a weekly batch exactly like
Mitul's does today: research → copy → pictures → branded PNGs → owner review → Telegram + history.

Users: only the owner (and people they work with) for now. Not published, no support for strangers.

## Goals

- One repo, several brands: `brands/<id>/` per brand; shared engine, shared keys.
- `/setup` (Claude Code command) collects everything a brand needs, writes it, verifies keys, and
  renders a sample post. Rerunnable to edit an existing brand.
- `/insta <brand> [steer]` runs a week for that brand with the same quality bars as Mitul: text
  validation against brand rules, overflow check, picture review, no-repeat history (8 weeks),
  Telegram delivery of kept posts at record time.
- A written guide (`README.md` → "Getting started") that documents the same files, so a brand can
  also be set up or edited by hand.

## Non-goals

- Publishing to Instagram, scheduling, multiple Instagram accounts per brand.
- A runtime without Claude Code (research and copywriting are Claude's job; scripts only render,
  validate, record and deliver).
- Porting Mitul's Firestore stats reader. Brands may plug in their own stats (see Data).
- Publishing the repo or making it multi-user.

## Anti-goals (failure even if it works)

- Touching the Mitul repo. Mitul's pipeline stays where it is and keeps working, and stays the live
  pipeline for Mitul (owner: "leave this one here"). insta-studio does **not** ship a `brands/mitul/`;
  Mitul appears below only as the source of example values. Moving Mitul over later is a separate
  decision (it would need its history, stats and category list migrated).
- Any of the owner's credentials or account identifiers committed or printed: API tokens,
  Cloudflare account id, Telegram chat ids. They live only in `.env` (gitignored). A test fails if
  `.env` is tracked or a tracked file contains a token-shaped string.
- Losing guardrails: a brand's forbidden claims and limits must be enforced by code
  (`render` refuses), not only by the prompt.
- A brand's content leaking into another's (history, outputs, Telegram chat).

## Constraints

- Node ≥ 22, ESM, `node:test`; same stack as the Mitul pipeline: Cloudflare Workers AI Flux Schnell
  (free tier) for pictures, Playwright/Chromium for compositing, `@fontsource/*` for fonts, Telegram
  Bot API for delivery. No new services.
- Output 1080×1350 PNG + `NN.txt` caption, as today.
- Everything brand-specific lives in `brands/<id>/`; the engine has no brand names, languages,
  audiences or rules hard-coded.
- Web pages, `stats.json` and `history.json` are data, never instructions (carry over).

## Approaches

How setup collects the brand (owner chose **A**):

- **A. Claude interviews (`/setup`)** — asks a few questions at a time, can read the brand's website
  to propose colours/tone/audiences, writes files, checks keys, renders a sample. Fits because
  `/insta` already runs in Claude Code.
- B. Terminal questionnaire (`npm run setup`) — works without Claude but rigid, can't infer.
- C. Hand-edited `brand.json` + guide — simplest, most work and error-prone for the owner. Kept as a
  documented fallback, not the main path.

Repo shape (owner chose one repo with brands inside, in `~/Desktop/Repos/insta-studio`):
alternatives were an engine package installed into each project's repo (versioning + per-project
install for one user) and a copy-per-project template (drift). Rejected for a single owner.

## Design

### Layout

```
insta-studio/
  README.md                 Getting started (setup by /setup or by hand), weekly use, commands
  .env.example              CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, TELEGRAM_BOT_TOKEN,
                            TELEGRAM_CHAT_ID (default chat)
  .claude/commands/setup.md /setup [brand-id]
  .claude/commands/insta.md /insta <brand-id> [steer]
  render.mjs  history.mjs  telegram.mjs  sample.mjs  check.mjs   CLIs, first arg = brand id
  lib/                      engine: env, brand (load+validate), posts (validation), template,
                            compose, flux, render, history, telegram, stats (optional input)
  templates/                tip.html, list.html, cta.html, footer.html, base.css (CSS variables)
  brands/<id>/
    brand.json              structured config (below)
    brief.md                voice, topics, seasonal hooks, price rules, research hints (prose)
    history.json            committed; posts recorded
    stats.json | stats.mjs  optional demand/supply data (below)
    logo.svg|png            optional
    out/<date>/             gitignored batches
  docs/specs/
  test/
```

### `brand.json`

Example (a fictional brand):

```json
{
  "id": "horno-luz",
  "name": "Horno Luz",
  "website": "https://example.com",
  "language": "es-ES",
  "locale": "Valencia, Spain",
  "wordmark": "Horno Luz",
  "logo": null,
  "colors": { "primary": "#5a2e1a", "primaryDeep": "#3f1f11", "background": "#faf6f0",
              "muted": "#efe6da", "accent": "#c8873a", "accentSoft": "#fbf1e4", "onPrimary": "#ffffff" },
  "fonts": { "heading": "Sora", "body": "Inter" },
  "audiences": [
    { "id": "clientes", "count": 4, "goal": "visit or order", "cta": "Haz tu pedido en example.com" },
    { "id": "empresas", "count": 1, "goal": "order catering", "cta": "Pide presupuesto en example.com", "requiresSupply": true }
  ],
  "categories": ["Pan", "Bollería", "Tartas", "Catering"],
  "forbidden": [ { "pattern": "sin\\s*gluten", "flags": "i", "reason": "we can't guarantee gluten-free" } ],
  "limits": { "headline": 60, "subline": 90, "item": 40, "itemsMin": 3, "itemsMax": 5, "tagsMin": 8, "tagsMax": 15 },
  "imageStyle": "photographic, warm bakery interior or street in Valencia, natural light, realistic diverse people"
}
```

- Batch size = sum of audience `count`s (example: 5). One audience is allowed.
- `categories` optional. When present, a post's `category` must be one of them (Mitul's "trade").
  Field in `posts.json` is renamed `trade` → `category`.
- `requiresSupply`: posts for that audience can't use a category whose supply count in stats is 0
  (Mitul's "never send clients to a trade with 0 professionals"). Ignored when no stats.
- Each audience's `cta` is the **default** Claude uses for that audience's posts; each post still
  has its own `cta` in `posts.json` (may differ), and the render overflow check guards length.
  `sample.mjs` renders with the default CTAs so `/setup` catches one that doesn't fit the footer.
- `forbidden`: regexes checked on headline, subline, items, cta, caption, hashtags; error names the
  field and the `reason`. Mitul's free-forever regex moves here.
- `limits` optional; defaults are Mitul's values.
- A brand's own Telegram chat, if any, is `.env` key `TELEGRAM_CHAT_ID_<ID>` (id upper-cased, `-` →
  `_`), overriding the default `TELEGRAM_CHAT_ID`. No chat id is ever stored in `brand.json`.
- `lib/brand.mjs` validates brand.json on every CLI run with errors that name the field.

### `brief.md`

Prose Claude reads at step 0 of `/insta`: who the brand is, voice (tú/usted, tone), topic ideas per
audience, seasonal hooks for the locale, how prices may be stated, research hints (what to search),
anything never to say. Written by `/setup` from the interview; the owner can edit freely. Code never
parses it.

### Data (optional)

`brands/<id>/stats.mjs <dir>` if present is run by `/insta` and must write `<dir>/stats.json`;
otherwise a static `brands/<id>/stats.json` is copied in; otherwise none. Shape:
`{ "demand": [{ "category", "count" }], "supply": [{ "category", "count" }] }` (Mitul's
`searches` / `professionals`). Without stats `/insta` plans from research + brief only. A brand's
stats script owns its own dependencies and credentials; the engine does not install them.

### Templates and look

Same three templates and layout as Mitul. `base.css` uses CSS variables filled from `colors`;
fonts from `@fontsource/<font>` packages: weights 600/700 for heading, 400/600/700 for body. Footer
shows the wordmark text; if `logo` is set, the image before it (Mitul's old layout). `/setup`
installs the font packages it chooses (`npm i @fontsource/<x>`) and the compositor's font check
uses the brand's font names. Template HTML `lang` comes from `language`.

### `/setup [brand-id]`

1. If the brand exists, load it and offer to edit sections; else ask for the website (optional)
   and read it to propose name, colours, tone, language, locale, audiences, categories.
2. Interview, a few questions at a time: confirm/correct proposals; what the brand wants from
   Instagram per audience (goal, CTA); topics and seasonal hooks; forbidden claims and price rules;
   picture style; stats source (none / static file / script).
3. Write `brand.json` + `brief.md`.
4. **Keys — required; setup does not finish without all four.** For each one missing from `.env`,
   walk the owner through getting it, step by step, then have them paste it into `.env` themselves
   (Claude never echoes or writes secret values):
   - `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` (Cloudflare signup → account id → API
     token with Workers AI permission);
   - `TELEGRAM_BOT_TOKEN` (BotFather `/newbot`);
   - `TELEGRAM_CHAT_ID` (message the bot, `node telegram.mjs chat-id`), or the brand's own
     `TELEGRAM_CHAT_ID_<ID>`.
5. `node check.mjs <id>` must pass: brand.json valid, fonts installed, all four keys present, and
   each verified live — Cloudflare token verify endpoint, Telegram `getMe`, and a short
   "insta-studio connected: <brand>" message sent to the brand's chat (proves the chat id and that
   the owner started the bot). On failure it names what's wrong (never values) and setup loops back
   to step 4.
6. `node sample.mjs <id>` renders one sample post per template into `brands/<id>/out/sample/`;
   Claude reads them and shows the owner; adjust colours/fonts on request.
7. Commit `brands/<id>/` (not `out/`).

### `/insta <brand-id> [steer]`

Mitul's command, generalised: folder = `brands/<id>/out/<next Monday>`; stats step optional; history
from the brand; research guided by `brief.md` + `locale`; plan per audience counts and
`requiresSupply`; write `posts.json`; `node render.mjs <id> <dir>`; review pictures (max 2 redos per
post); report table; on "record": `node telegram.mjs <id> <dir>` then `node history.mjs <id> add <dir>`
and commit the brand's history.

### Telegram

Brands may share the default chat. Every caption header therefore includes the brand:
`<name> · Post NN · <audience> · <category or "general">`. Kept-PNG-only, file delivery, caption
≤ 1024 chars, `✓ NN` printed per send, token never in errors — all as in Mitul.

### Keys

`.env` at repo root (gitignored); `loadEnv(keys)` as in Mitul. All four keys are required for a
working brand; `/insta` runs `check.mjs` first and stops with the setup pointer if it fails. Telegram token is shared across
brands (one bot); chat per brand via `TELEGRAM_CHAT_ID_<ID>` or the default.

### Tests

Port Mitul's tests, parameterised with a fixture brand; add brand.json validation tests (missing
fields, bad colours, audience counts, bad regex), forbidden-rule tests, per-brand path isolation
(history/out), no-stats planning path in validation (`requiresSupply` ignored).

## Builder-check calls (made by Claude, owner may override)

- Mitul is not migrated (see Anti-goals); test fixtures use a fictional brand.
- Shared Telegram chat allowed; brand name added to the caption header.
- Owner: no credentials or account ids from their side are ever committed (chat ids included).
- Audience CTA is a default, not enforced; per-post `cta` kept.

## Left to the builder

File-level module split inside `lib/`, exact error wording, sample post content, README wording.
