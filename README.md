# insta-studio

A weekly Instagram post pipeline for several brands. In Claude Code, `/insta <brand>` researches the
week, writes the copy, generates pictures (Cloudflare Workers AI, free tier) and renders branded
1080×1350 PNGs with captions. You review them, delete the ones you don't want, and Claude sends the
rest to your Telegram and records them so topics don't repeat for 8 weeks. You post from your phone.

Everything brand-specific lives in `brands/<id>/`; the engine is shared. Design:
`docs/specs/2026-12-03-insta-studio-design.md`.

## Getting started

1. Clone this repo and `cd` into it (Node ≥ 22).
2. `npm install`
3. `npx playwright install chromium`
4. Open Claude Code in the repo and run `/setup` (or `/setup my-brand`).
5. Answer the interview; get the four keys when it asks (it walks you through each and you paste them
   into `.env` yourself); look at the sample posts it renders.
6. Every week: `/insta my-brand`.

## Manual setup

`/setup` writes these files for you; you can also write or edit them by hand. `node check.mjs <id>`
tells you what's wrong, by field name.

### `brands/<id>/brand.json`

`<id>` is lower-case letters, digits and `-`, and equals the folder name.

| Field | Required | What it is |
|---|---|---|
| `id` | yes | Brand id, `[a-z0-9-]+`, same as the folder name |
| `name` | yes | Brand name (Telegram caption header, setup messages) |
| `website` | no | Website URL (string or `null`) |
| `language` | yes | Language of the posts, BCP 47 (e.g. `es-ES`); also the HTML `lang` |
| `locale` | yes | Where the brand works, e.g. `Valencia, Spain` (research, local angles) |
| `wordmark` | yes | Text shown in the post footer |
| `logo` | no | File name of a logo inside `brands/<id>/` (svg/png), shown before the wordmark; `null` for none |
| `colors` | yes | Object with 7 `#rrggbb` colours: `primary`, `primaryDeep`, `background`, `muted`, `accent`, `accentSoft`, `onPrimary` |
| `fonts` | yes | `{ "heading": "<font>", "body": "<font>" }`; letters, digits and spaces only; each needs `npm i @fontsource/<slug>` (slug = lower-case, spaces → `-`) and must ship weights 600/700 (heading) or 400/600/700 (body). Sora and Inter are preinstalled |
| `audiences` | yes | Non-empty array of `{ id, count, goal, cta, requiresSupply? }`: `id` `[a-z0-9-]+`, unique; `count` posts per week (integer ≥ 1; batch size = sum); `goal` what the brand wants from them; `cta` default call to action; `requiresSupply` (boolean, optional) never send this audience to a category with 0 supply in stats |
| `categories` | no | Non-empty array of unique strings; when present, a post's `category` must be one of them |
| `forbidden` | no | Array of `{ pattern, flags?, reason }`: a JavaScript regex (and flags, e.g. `"i"`) checked on headline, subline, items, cta, caption and hashtags; `render.mjs` refuses a match and prints the `reason` |
| `limits` | no | Any of `headline` (60), `subline` (90), `item` (40), `itemsMin` (3), `itemsMax` (5), `tagsMin` (8), `tagsMax` (15): positive integers; defaults in brackets |
| `imageStyle` | yes | One English sentence describing the pictures (setting, people, light) |

Never put a Telegram chat id (or any key) in `brand.json`; it is rejected. Example:
`test/fixtures/brands/acme/brand.json`.

Colours: `primary` main brand colour (panels), `primaryDeep` darker shade (gradients), `background`
light page colour, `muted` soft tone for sublines on dark panels, `accent` second colour, `accentSoft`
very light tint of the accent, `onPrimary` text on `primary`.

### `brands/<id>/brief.md`

Prose Claude reads every week; code never parses it. Headings:

- `## Who we are` — what, where, for whom.
- `## Voice` — language register (tú/usted…), tone, emoji use.
- `## Topics per audience` — angles and example CTAs per audience id.
- `## Seasonal hooks` — dates and themes for the locale through the year.
- `## Prices` — how prices may be stated.
- `## Never say` — claims to avoid (the `forbidden` regexes are the code-side guard).
- `## Research hints` — what and where to search each week.

### Optional files

- `brands/<id>/stats.json` (static) or `brands/<id>/stats.mjs <dir>` (writes `<dir>/stats.json`):
  `{ "demand": [{ "category", "count" }], "supply": [{ "category", "count" }] }`. Used to pick categories
  and for `requiresSupply`. A stats script owns its own dependencies and credentials.
- `brands/<id>/history.json` — written by `history.mjs add`; committed.
- `brands/<id>/out/<date>/` — batches; gitignored.

### `.env`

At the repo root, gitignored. Create it with `cp .env.example .env` and fill in:

| Key | What |
|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | dash.cloudflare.com → Workers & Pages → Account ID (also in the dashboard URL) |
| `CLOUDFLARE_API_TOKEN` | My Profile → API Tokens → Create Token → Workers AI (Read + Edit) |
| `TELEGRAM_BOT_TOKEN` | Telegram @BotFather → `/newbot`; one bot for all brands |
| `TELEGRAM_CHAT_ID` | Default chat: message your bot, then `node telegram.mjs <id> chat-id` |
| `TELEGRAM_CHAT_ID_<ID>` | Optional per-brand chat; `<ID>` = brand id upper-cased, `-` → `_` (e.g. `TELEGRAM_CHAT_ID_HORNO_LUZ`) |

The first three keys are required, plus a chat: `TELEGRAM_CHAT_ID`, or the brand's own `TELEGRAM_CHAT_ID_<ID>` (which wins when both are set). Never commit
`.env` or put these values in any tracked file; a test fails if you do.

## Weekly use

In Claude Code, from the repo root: `/insta <id>` (optionally `/insta <id> focus on summer`). Claude
checks the brand, reads its brief and stats, researches, writes `brands/<id>/out/<next Monday>/posts.json`,
renders, and shows you the posts. Delete the PNGs you don't want, then tell Claude to record the batch:
it sends the kept posts to Telegram (each PNG as a file, caption attached, headed with the brand name)
and adds them to `brands/<id>/history.json`. Post them to Instagram from your phone.

To redo one post: edit `posts.json` and rerun `render.mjs` (cached pictures in `raw/` are reused);
delete `raw/NN.jpg` to get a new picture.

## Commands

| Command | What it does |
|---|---|
| `/setup [id]` | Claude interviews you, writes `brand.json` + `brief.md`, checks keys, renders a sample, commits |
| `/insta <id> [steer]` | This week's batch for a brand |
| `node check.mjs <id>` | Brand config, fonts, keys, live Cloudflare + Telegram check (sends a "connected" message) |
| `node sample.mjs <id>` | One sample post per template → `brands/<id>/out/sample/` |
| `node render.mjs <id> <dir>` | Validates `<dir>/posts.json`, makes pictures, composes PNGs + captions |
| `node telegram.mjs <id> <dir>` | Sends kept PNGs + captions to the brand's Telegram chat |
| `node telegram.mjs <id> chat-id` | Lists chats that messaged your bot (to find a chat id) |
| `node history.mjs <id> recent [date]` | Topics used in the last 8 weeks |
| `node history.mjs <id> add <dir>` | Records a reviewed batch (posts whose PNG still exists) |
| `npm test` | Unit + render tests |

## Rolling tokens

Cloudflare: dashboard → My Profile → API Tokens → *Roll* on the token → put the new value into
`CLOUDFLARE_API_TOKEN` in `.env`. Telegram: @BotFather → `/revoke` → choose the bot → new token into
`TELEGRAM_BOT_TOKEN`. Then `node check.mjs <id>`.
