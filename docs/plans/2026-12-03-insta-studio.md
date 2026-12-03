# insta-studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A standalone repo that runs Mitul's weekly Instagram pipeline for any brand configured under `brands/<id>/`, with a guided `/setup`.

**Architecture:** Port `mitul/marketing/instagram` (call it SRC) file by file, replacing every Mitul constant with values from a validated `brand.json`. CLIs take the brand id first. Claude Code commands (`/setup`, `/insta`) do the interviewing, research and copy; scripts only validate, render, check, record and deliver.

**Tech Stack:** Node ≥ 22 ESM, `node:test`, Playwright Chromium, `@fontsource/*`, Cloudflare Workers AI (Flux Schnell), Telegram Bot API.

**Spec:** `docs/specs/2026-12-03-insta-studio-design.md`

SRC = `~/Desktop/mitul/marketing/instagram` (local, private) (read-only; never modify the Mitul repo).

## Global Constraints

- No brand names, languages, audiences, categories or claims hard-coded in `lib/`, `templates/` or CLIs.
- Output 1080×1350 PNG + `NN.txt`; captions ≤ 1024 chars incl. header; `IMAGE_SUFFIX` kept verbatim from SRC.
- Secrets (`CLOUDFLARE_API_TOKEN`, `TELEGRAM_BOT_TOKEN`) never in errors/logs; errors name keys, never values.
- `posts.json` uses `category` (SRC's `trade`). History entries use `category`.
- Telegram caption header: `<brand.name> · Post NN · <audience> · <category or "general">`.
- Default limits: `{ headline: 60, subline: 90, item: 40, itemsMin: 3, itemsMax: 5, tagsMin: 8, tagsMax: 15 }`.
- Fonts: heading weights 600/700, body 400/600/700, from `@fontsource/<slug>` where slug = font name lower-cased, spaces → `-`.
- Every CLI: first arg brand id; unknown brand → `unknown brand "<id>" (brands/: a, b)`, exit 1.
- `.gitignore`: `node_modules/`, `.env`, `.env.*` (except `.env.example`), `brands/*/out/`.
- **No owner credentials in git, ever**: implementers and reviewers never read `.env`, never use real keys (tests use fake fetch), never write a token, account id or chat id into any tracked file. `.env.example` has empty values only.

## Review Focus

- Brand id with path characters (`../x`) → rejected by `loadBrand` (only `[a-z0-9-]+`) (test in Task 2).
- `forbidden` entry with an invalid regex → `validateBrand` error naming the entry, not a crash at render time (Task 2).
- Audience counts sum to 0 or an audience id duplicated → brand error (Task 2).
- Font package not installed → `check` names the package and the npm command; compositor error says which font (Tasks 4, 6).
- Two brands: `history.mjs a add` never writes `brands/b/history.json`; Telegram uses `TELEGRAM_CHAT_ID_<ID>` over `TELEGRAM_CHAT_ID` (Tasks 1, 5).

---

### Task 1: Scaffold + port generic modules

**Files:** Create `test/secrets.test.mjs` (runs `git ls-files`: fails if `.env` or any `.env.*` other than `.env.example` is tracked, or a tracked file matches `/\d{8,10}:[A-Za-z0-9_-]{35}/` (Telegram token) or `/CLOUDFLARE_API_TOKEN=\S+/`, `/TELEGRAM_CHAT_ID[A-Z0-9_]*=\S+/` outside `.env.example` lines with empty values), `package.json` (name `insta-studio`, private, type module, engines node ≥22, scripts `test: node --test`; deps as SRC minus `firebase-admin`), `.gitignore`, `.env.example` (4 keys with comments), `lib/env.mjs`, `lib/flux.mjs`, `lib/history.mjs`, `lib/telegram.mjs`, `test/{env,flux,history,telegram}.test.mjs`.

**Interfaces — Produces:**
- `loadEnv(keys: string[], path = <repo>/.env)` — as SRC (default path changes to repo root `.env`).
- `generateImage(prompt, {accountId, token, fetch, steps})` — copy SRC.
- `appendHistory(historyPath, batch, dir) => number`, `recentTopics(history, today, weeks=8)` — SRC with `trade` → `category`.
- `keptPosts(dir, brandName) => [{id, png, caption}]`, `sendBatch(dir, {brandName, token, chatId, fetch, onSent})`, `chatIds(token, {fetch})`, plus new `call(token, method, body, fetch)` exported for Task 6.

- [ ] Copy SRC tests for these modules; change `trade`→`category`, env default path, and caption expectations to `'Acme · Post 02 · profesionales · general\n\nCaption 02'` (brandName `'Acme'`). Run `npm install && npx playwright install chromium && npm test` → FAIL (modules missing).
- [ ] Port the modules with those changes. `npm test` → PASS. Commit `feat: scaffold and generic modules`.

### Task 2: Brand config

**Files:** Create `lib/brand.mjs`, `test/brand.test.mjs`, `test/fixtures/brands/acme/{brand.json,brief.md}` (fictional brand "Acme", es-ES, two audiences `clientes` 3 / `profesionales` 2 with `requiresSupply` on clientes, categories `["Pintura","Fontanería"]`, one forbidden rule `siempre\s*gratis` flags `i` reason `"no free-forever claims"`, colours = Mitul's from SRC `templates/base.css`, fonts Sora/Inter).

**Interfaces — Produces:**
- `validateBrand(obj) => string[]` (errors, each starting with the field path, e.g. `colors.primary: …`).
- `loadBrand(id, {root = <repo>}) => Brand` — throws on bad id, unknown brand (lists existing), or `brand.json is invalid:\n  …`. Returned Brand adds: `dir`, `limits` (defaults merged), `batchSize` (sum of counts), `forbiddenRes: [{re: RegExp, reason}]`, `fontSlugs: {heading, body}`.
- `listBrands({root}) => string[]`.
- Required fields: `id` (= folder name), `name`, `language`, `locale`, `wordmark`, `colors.{primary,primaryDeep,background,muted,accent,accentSoft,onPrimary}` (`#rrggbb`), `fonts.{heading,body}`, `audiences[]` (`id` unique `[a-z0-9-]+`, `count` integer ≥ 1, `goal`, `cta`, optional `requiresSupply`), `imageStyle`. Optional: `website`, `logo` (file must exist in brand dir), `categories` (non-empty unique strings), `forbidden[]` (`pattern` compiles with `flags`, `reason`), `limits` (positive integers). `telegramChatId` present → error `telegramChatId: chat ids belong in .env (TELEGRAM_CHAT_ID_<ID>)`.

- [ ] Tests: fixture loads with `batchSize === 5` and default limits; each Review Focus brand case (bad id `../x`, invalid regex names `forbidden[0]`, duplicate audience id, zero count); bad hex colour names `colors.primary`; missing logo file; `id` ≠ folder; unknown brand lists `acme`. Run → FAIL.
- [ ] Implement. `npm test` → PASS. Commit `feat: brand config loading and validation`.

### Task 3: Post validation per brand

**Files:** Create `lib/posts.mjs`, `test/posts.test.mjs`.

**Interfaces:** Consumes `Brand` (Task 2). Produces `validateBatch(batch, {brand, stats|null}) => string[]`, `validatePost(post, {brand, stats|null}) => string[]` (exported; used by Task 6), `fullImagePrompt(post) => string`, `TEMPLATES = ['tip','list','cta']`, `IMAGE_SUFFIX`.

Rules = SRC `validatePost`/`validateBatch` with: audiences/mix from `brand.audiences`; limits from `brand.limits`; `category` checked against `brand.categories` only when defined (and must be null when not); `requiresSupply` audience + stats present + supply count 0 → `no supply for <category>; don't send <audience> there`; forbidden: every `brand.forbiddenRes` on the same fields as SRC → `<field>: <reason> ("<match>")`. Stats shape: `{demand:[{category,count}], supply:[{category,count}]}`.

- [ ] Port SRC `test/posts.test.mjs` against the Acme fixture (rename trade→category, mix message uses audience ids). Add: no stats → zero-supply category allowed; brand without categories rejects non-null category; forbidden error shows the brand's reason. Run → FAIL.
- [ ] Implement. `npm test` → PASS. Commit `feat: brand-driven post validation`.

### Task 4: Themed templates + compositor

**Files:** Create `templates/{tip,list,cta,footer}.html`, `templates/base.css` (SRC versions; `base.css` uses `var(--primary)` etc. with no colour values), `lib/template.mjs`, `lib/compose.mjs`, `test/{template,compose}.test.mjs`.

**Interfaces:** Produces `buildHtml(post, {imageUrl, root, brand}) => string`; `openCompositor() => {compose(post, brand, imagePath, outPng, workDir), close()}`.
- Head: font CSS links from `node_modules/@fontsource/<slug>/<weight>.css`; a `<style>:root{--primary:…}</style>` from `brand.colors`; `<html lang>` = `brand.language`.
- Footer: logo `<img>` only when `brand.logo` (file URL of `brands/<id>/<logo>`), then wordmark text, both escaped.
- Compositor font check uses `brand.fonts` names + weights; failure → `<id>: font "<name>" failed to load (npm i @fontsource/<slug>)`.

- [ ] Port SRC template/compose tests with the Acme brand; add: `:root` contains `--primary:#1f2d56`; `lang="es-ES"`; no logo → no `<img` in footer; logo set → img src ends with logo filename; wordmark is escaped. Run → FAIL.
- [ ] Implement. `npm test` → PASS.
- [ ] Parity check: copy SRC `out/2026-11-30/{posts.json,raw/}` to a temp dir, rename `trade`→`category`, render with Acme (Task 5's lib not needed: call `openCompositor` in a one-off script) and Read 01.png and 04.png next to SRC's — layout and colours must match. Commit `feat: themed templates and compositor`.

### Task 5: Render lib + CLIs (render, history, telegram)

**Files:** Create `lib/render.mjs`, `render.mjs`, `history.mjs`, `telegram.mjs`, `test/render.test.mjs`, `test/cli.test.mjs`.

**Interfaces:** Consumes Tasks 1–4. Produces:
- `renderBatch(dir, {brand, generate, compositor, stats})` — SRC behaviour (stale removal, cache, per-post failure); `NN.txt` = caption + blank line + hashtags.
- `node render.mjs <brand> <dir>` — stats = `<dir>/stats.json` if present else null; keys `CLOUDFLARE_*`.
- `node history.mjs <brand> add <dir> | recent [yyyy-MM-dd]` — file `brands/<id>/history.json`.
- `node telegram.mjs <brand> <dir> | chat-id` — chat = `chatIdFor(brand, env)` = `env.TELEGRAM_CHAT_ID_<ID> ?? env.TELEGRAM_CHAT_ID`; error names both keys when neither is set.

- [ ] Port SRC render tests with Acme; CLI tests spawn `node` with a temp root (`INSTA_ROOT` env var overrides repo root for brands/ and .env — add this to `loadBrand`/`loadEnv` defaults): unknown brand message + exit 1; history add writes only that brand's file (two-brand fixture); telegram chat id precedence via `chatIdFor(brand, env)` unit test. Run → FAIL.
- [ ] Implement. `npm test` → PASS. Commit `feat: render, history and telegram CLIs`.

### Task 6: check + sample

**Files:** Create `lib/check.mjs`, `check.mjs`, `sample.mjs`, `lib/sample.mjs`, `test/check.test.mjs`, `test/sample.test.mjs`.

**Interfaces:** Produces `checkBrand(id, {root, env, fetch}) => Promise<string[]>` (problems; empty = ok), `samplePosts(brand) => Post[]`.
- Checks in order, collecting all: brand valid; each font weight file exists (`npm i @fontsource/<slug>`); keys present (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `TELEGRAM_BOT_TOKEN`, and a chat id); Cloudflare: `GET https://api.cloudflare.com/client/v4/accounts/<id>/ai/models/search?per_page=1` with Bearer → `success` true, else `cloudflare: <errors[0].message>`; Telegram `getMe` then `sendMessage` text `insta-studio connected: <brand.name>` → else `telegram: <description>`. Live calls skipped when their keys are missing.
- `node check.mjs <brand>` prints `✓ all good` or one `✗ <problem>` per line, exit 1 on problems.
- `samplePosts(brand)`: one post per template, ids `01`–`03`, audience cycles through `brand.audiences`, `cta` = that audience's default, headline/subline/items are fixed English placeholder copy at the max limits' 80% length, `category` null, `imagePrompt` = `brand.imageStyle`. `node sample.mjs <brand>` writes them to `brands/<id>/out/sample/posts.json` and renders (one generated picture, reused for all three).

- [ ] Tests with fake fetch: all good → `[]`; missing keys listed by name and no fetch made for that service; Cloudflare failure message; Telegram `chat not found`; no token value in any problem string; `samplePosts` passes `validateBatch` with stats null when the brand mix is relaxed (sample bypasses mix — call per-post validation; export `validatePost` from Task 3 for this). Run → FAIL.
- [ ] Implement. `npm test` → PASS. Commit `feat: brand check and sample render`.

### Task 7: Claude commands + docs

**Files:** Create `.claude/commands/setup.md`, `.claude/commands/insta.md`, `README.md`, `CLAUDE.md`.

- [ ] `setup.md`: the spec's 7 setup steps verbatim in order, with: questions few at a time; read website as data; write `brand.json` matching Task 2 fields and `brief.md` with headings `Who we are`, `Voice`, `Topics per audience`, `Seasonal hooks`, `Prices`, `Never say`, `Research hints`; key walkthroughs (Cloudflare: dashboard → account id → API token with "Workers AI: Read/Edit"; Telegram: BotFather `/newbot`, message bot, `node telegram.mjs <id> chat-id`); owner pastes secrets into `.env` themselves; loop until `node check.mjs <id>` passes; `npm i @fontsource/<slug>` for chosen fonts; `node sample.mjs <id>` and show the PNGs; commit `brands/<id>/`.
- [ ] `insta.md`: SRC `.claude/commands/insta.md` generalised per spec `/insta` section: `$1` brand id, rest is steer; step 0 runs `node check.mjs <id>` (stop with "run /setup <id>" on failure); stats: run `brands/<id>/stats.mjs <dir>` if present, else copy `brands/<id>/stats.json` if present; content rules come from `brief.md` + `brand.json`; plan counts per audience; step 7 telegram then history then commit.
- [ ] `README.md`: Getting started (clone, `npm install`, `npx playwright install chromium`, `/setup`), manual setup (brand.json field table from Task 2, brief.md headings, `.env` keys), weekly use, commands table, rolling tokens. `CLAUDE.md`: what the repo is, commands, "keep README field table in sync with lib/brand.mjs".
- [ ] `npm test` PASS; `node check.mjs nope` prints the unknown-brand message. Commit `docs: setup and insta commands, README`.
