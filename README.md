# Cairn

Chrome extension (prototype). Copies the page you're on as a Roam Research block: short title, clean link and the tags I'd use.

First step of the bookmark app. Plan and ideas: Obsidian `Tech/App - Browser ext for better bookmarking.md`

```
- #security #ukraine #russia [Businesses supporting Ukraine told to 'act now'](https://www.bbc.co.uk/news/articles/ckpdw4d0z2dwo)
    - An alert issued on Tuesday warns of an increased risk of sabotage attacks such as arson and threats to staff.
```

Pasting that into Roam gives a block with the description nested under it (checked Nov 2026).

## Use
- Build first, `dist/` isn't in git: `pnpm install && pnpm build`
- Load `dist/` as an unpacked extension: `chrome://extensions` → Developer mode → Load unpacked → pick `dist/`
  - `dist/`, not `src/` (kept forgetting this with `crxjs-bookmark`)
  - After changes: `pnpm build`, then the reload icon on the extension in `chrome://extensions`. Or `pnpm dev` for hot reload
- `Alt+Shift+R` (or the toolbar icon) opens the popup. Change the shortcut at `chrome://extensions/shortcuts`
- The popup shows the tags field, then rows of tag chips, then the text to copy. Title, description and settings are folded under "Edit title, description and settings". Click a chip to add or remove a tag
- Chip rows, each labelled: **Page** (found on the page), **AI** (new tags from the AI), **Recent**, **Flag** (workflow tags). Rows keep their place: the AI row is held open ("thinking…") while the AI works, so nothing moves under the pointer when it finishes

Keys in the popup:
- `Enter` copies and closes
- Tags field: commas or `#tags` with spaces (`css, web design` or `#css #grid`). `Tab` takes the first matching tag
- `1`–`9` toggle the numbered Page and AI chips (the number is on the chip). Not while typing in a field; focus starts on Copy, so they work straight away
- `Alt+1` / `Alt+2` / `Alt+3` toggle `#interesting` / `#investigate` / `#notRead`
- `Alt+R` adds the most recent tag not already in the field. Again for the one before it
- `Shift+Enter` new line in the description, `Cmd+Enter` copies from there
- `Esc` closes

## What it does
Based on my Roam notes (export, Nov 2026): tags first in 58% of entries, 1 or 2 tags per entry, link text short (median 7 chars)

- Title: `og:title`, then `twitter:title`, then `<title>`, then host + path (`example.com/docs/setup`). Site names stripped (`| Ars Technica`, `- YouTube`). Cut to 50 chars at a colon or a word, no dangling "to"/"of" or comma (one long word: cut with `…`). Full title one click away
- Sites that change page without reloading (YouTube's next video) leave the first page's `og:title`, description and keywords in `<head>`. When the canonical link or `og:url` names another page on the same site, Cairn ignores those and uses the tab title (checked on YouTube, Nov 2026: canonical updates, `og:*` and keywords don't)
- Description: meta description, then `og:description`, then `twitter:description`. Cut at 300 chars. `[[`, `((`, `{{` and `::` are broken up so they don't become Roam links, embeds or attributes. `#hashtags` and `__dunder__` words go in `code`, `**`/`^^`/`~~` markers are removed
- URL: tracking removed (`utm_*`, `fbclid`, `gclid`, BBC `at_*`, Mailchimp/HubSpot ids, YouTube `si`, Amazon `/ref=` on any Amazon site, Medium `source`, Reddit `share_id`, Facebook `mibextid`, `ref` (`?ref=sidebar`; kept on GitHub, GitLab, Bitbucket, Codeberg and sourcehut, where it's a branch), Google search `ved`/`ei`/`oq`, `#:~:text=` fragments). Everything else in the URL is left exactly as it was. Popup shows what was removed
- After copying, the icon shows a green `✓` (tooltip "already copied this page") until the tab goes to another page. It beats the AI badges: the AI finishing later doesn't hide it
- "Already copied today at 20:12" / "Already copied on …" shows if I've copied the same link before (last 2000 links), and puts the `✓` back on the icon. `www.`, a trailing `/` and http/https don't count as different
  - The icon can't show it before I open Cairn on a page: that would need the `tabs` permission (Chrome warns "Read your browsing history")
- Tags (rules, instant): up to 3, using my tag names (`js` not `javascript`, `mac` not `macos`, `dotnet` for C#)
  - `#youtube` for YouTube links, `#github`, `#wiki`
  - Places and organisations: `#ukraine`, `#russia`, `#uk`, `#nz`, `#apple`...
  - Words with an everyday meaning only match as the tech: `React`, `Rust`, `Apple` with a capital (not "markets react"), `aws lambda` not `lambda`. Plain "game", "map", "design", "terminal" aren't matched. Limit: a capitalised word at the start of a headline ("Rust on the old ship") still matches
  - Any tag I've used at least twice, from `src/data/roam-tags.json` plus tags used in Cairn. So after adding `#kubernetes` twice, it gets picked up on pages. Twice so typos don't spread
- Autocomplete: typing in the tags field shows my tags that start with it, most used first. `Tab` takes the first
  - Code block languages
  - No `#bookmark`. Vague tags (`web`, `software`, `article`) are never picked automatically
  - Weaker matches and meta keywords show as chips under the tags field
  - Meta keywords and AI tags use my spelling: `JavaScript` → `#js`, `macOS` → `#mac` (`SYNONYMS`)
- Selection as tag (toggle, on by default): select 1 to 3 words on the page before opening Cairn and they become the first tag, in my format (`Web Design` → `#webDesign`, `Ukraine's` → `#ukraine`, `C#` → `#[[c#]]`). More than 3 words is ignored. Works for text selected in a text box too (not password fields). Not inside iframes
- Workflow chips: `#interesting`, `#investigate`, `#notRead`. Never picked automatically
- Recent chips: the last 8 tags I copied with, newest first, minus ones already in the Page row. Click to add or remove, `Alt+R` for the next one
- AI (optional): Gemini Nano through Chrome's Prompt API, JSON output in English. German, Spanish, French and Japanese pages are declared as input languages
  - Suggests a short title, a one-sentence description and up to 3 tags. Gets my 80 most used tags so it reuses them
  - AI description is used unless I've edited the description; the page's own is one click away ("Page:")
  - AI tags not already shown go in the AI row (up to 3, with number keys). A Page or Recent chip the AI also suggested gets a small ✨ in its corner. AI tags only fill the tags field when the rules found nothing and I haven't edited the tags
  - AI title (shortened like any title) replaces a title that had to be cut, unless I've edited it
  - "Download AI model" link shows if the model isn't on the machine yet
  - Runs in the background service worker, so it keeps going if the popup closes (switching tabs, clicking away). Status says "AI… (safe to close)"
  - My edits (typed or clicked tags, my own title or description) are kept for the tab until I copy or the tab goes to another page, so reopening the popup after the AI finished doesn't lose them (`src/lib/draft.ts`)
  - Icon badge for the tab: `…` working, blue `AI` ready, `!` failed. Reopen the popup and the result is there, no second model call
  - If I've switched to another tab, the page title gets `✨` (ready) or `⚠️` (failed) in front, so it shows in the tab strip. Goes when I go back to the tab or open Cairn, or the page changes. Stays on if the site rewrites its title. Not on pages Cairn can't script (`chrome://`)
  - Result and badge clear when the tab goes to a new page (also for in-page navigation, like YouTube's next video). A result that finishes after the tab moved on is dropped
  - Model not ready, or a reply with nothing usable: `!` and "AI failed: …", not an empty `✓`
  - A job still "running" after 90s was lost (Chrome stopped the worker): reopening the popup runs it again
  - Falls back to running in the popup if the background can't reach the Prompt API (then closing the popup stops it)
- Tag format: `#tag`, camelCase for two words (`#aiSkills`), `#[[c#]]` for odd characters
- Settings (checkboxes, remembered, under the fold): tags first, selection tag, description (as child block), AI

## When something goes wrong
- The status shows a short reason, e.g. `AI failed: TimeoutError`
- A "Copy log" link appears next to it. It copies a text log to paste to Claude: Cairn and Chrome versions, settings, page URL, the output, then each step with timings (page read, tags, AI availability, AI prompt and reply) and every warning or error with its name and stack
- "Copy debug log" under the fold copies the same log any time
- Lines marked `[background]` come from the service worker during the AI job (session timings, the model's reply, the real error)
- Uncaught errors and unhandled promise rejections are caught into the log too
- Also in the popup's console: right-click the popup → Inspect

AI failures handled:
- Chrome rejects JSON output (`responseConstraint`): retries asking for JSON in the prompt
- Slow model (CPU only): status adds "· still working" after 8s, gives up after 60s

## Lists to edit
- `src/lib/tags.ts`: `ALIASES` (my tag -> words on a page; a capital letter = case-sensitive), `SYNONYMS` (other spellings of my tags, for AI and meta keywords), `NOT_MATCHED`, `DOMAIN_TAGS`, `WORKFLOW_TAGS`
- `src/lib/clean-url.ts`: `TRACKING_PARAMS`, `TRACKING_PREFIXES`, `SITE_PARAMS` (per-site tracking)
- `src/data/roam-tags.json`: regenerate from a fresh Roam export (Markdown):

```bash
node scripts/import-roam-tags.mjs ~/Downloads/Roam-Export-folder
```

## Dev
```bash
pnpm install
pnpm dev        # Vite + CRXJS with hot reload, load dist/ unpacked
pnpm test       # Vitest
pnpm build      # typecheck + build to dist/
```

Stack: CRXJS 3, Vite 8, TypeScript 7 (strict), Vitest 5 + happy-dom. Node from `mise.toml`.

## Files
- `manifest.config.ts`: manifest (permissions: `activeTab`, `scripting`, `storage`)
- `src/popup/`: popup UI
- `src/lib/page-data.ts`: `getPageData()` runs inside the page via `chrome.scripting.executeScript`. Must stay self-contained (no imports)
- `src/lib/clean-url.ts`, `title.ts`, `tags.ts`, `roam.ts`: pure functions, tested in `test/`
- `src/lib/ai.ts`: Prompt API. Types in `src/types/language-model.d.ts`
- `src/background.ts` + `src/lib/ai-jobs.ts`: background AI jobs, one per tab in `chrome.storage.session`, icon badge
- `src/lib/storage.ts`: settings, tag counts and copy history in `chrome.storage.local`
- `src/lib/log.ts`: debug log and `describeError()`

## Testing
- `pnpm test`: unit tests (Vitest)
- Nov 2026: the built extension was also loaded into headless Chromium (Playwright) with a fake Gemini Nano in the service worker, to check the background flow and badge
- 25 Nov 2026, same setup: lost job rerun, navigating mid-run, model not ready, empty reply, `[background]` log lines, `#css #grid`, slow status, AI toggled quickly, a BBC-style page (no `#react`, site name stripped, tracking removed, "already copied" with a trailing `/`)

## Not tested yet
- This version in real Chrome. Unit tested, and the built popup was driven in headless Chrome with the extension APIs and Gemini Nano stubbed (Nov 2026)
- The model download button
- Background AI with the real Gemini Nano, and a run over 30s (keep-alive)

## Ideas
- Use `<link rel="canonical">` when it's cleaner than the tab URL
- Save to Chrome bookmarks (Inbox folder) at the same time
- Send straight to Roam via its API (see `../bookmarkit`, `../crxjs-bookmark/src/app/roam.ts`)
