# Cairn

Chrome extension (prototype). Copies the page you're on as a Roam Research block: clean link, title, description and tags.

First step of the bookmark app. Plan and ideas: Obsidian `Tech/App - Browser ext for better bookmarking.md`

```
- [Understanding RAID](https://example.com/raid) #bookmark #performance #linux
    - How performance scales from one disk to eight.
```

## Use
- Load `dist/` as an unpacked extension: `chrome://extensions` → Developer mode → Load unpacked → pick `dist/`
  - `dist/`, not `src/` (kept forgetting this with `crxjs-bookmark`)
- `Alt+Shift+R` (or the toolbar icon) opens the popup. Change the shortcut at `chrome://extensions/shortcuts`
- `Enter` copies and closes. `Esc` closes. `Shift+Enter` for a new line in the description, `Cmd+Enter` copies from there
- Title, tags and description are editable before copying

## What it does
- Title: `og:title`, then `twitter:title`, then `<title>`. Trailing site names stripped (`| Ars Technica`, `- YouTube`)
- Description: meta description, then `og:description`, then `twitter:description`. Cut at 300 chars
- URL: tracking removed (`utm_*`, `fbclid`, `gclid`, Mailchimp/HubSpot ids, YouTube `si`, Amazon `/ref=`, `#:~:text=` fragments). Popup shows what was removed
- Tags, rule based (instant): `#bookmark`, domain (`github.com` = `github`), code block languages, tech words in title/description/headings/text, short meta keywords. Max 6
  - Lists to edit: `src/lib/tags.ts` (`DEFAULT_TAGS`, `DOMAIN_TAGS`, `VOCABULARY`)
- Tags, AI (optional): Gemini Nano through Chrome's Prompt API, added a second or so later. Gets my most used tags in the prompt so it reuses them
  - Skipped if I've already edited the tags field
  - "Download AI model" link shows if the model isn't on the machine yet
  - Toggle off with the "AI tags" checkbox
- Tags used on copy are counted in `chrome.storage.local`, most used go to the AI prompt
- Roam tags: one word = `#tag`, otherwise `#[[tag]]`

## Dev
```bash
pnpm install
pnpm dev        # Vite + CRXJS with hot reload, load dist/ unpacked
pnpm test       # Vitest
pnpm build      # typecheck + build to dist/
```

Stack: CRXJS 3, Vite 8, TypeScript 7 (strict), Vitest 5 + happy-dom. Node from `mise.toml`.

## Files
- `manifest.config.ts`: manifest (permissions: `activeTab`, `scripting`, `storage`, `clipboardWrite`)
- `src/popup/`: popup UI
- `src/lib/page-data.ts`: `getPageData()` runs inside the page via `chrome.scripting.executeScript`. Must stay self-contained (no imports)
- `src/lib/clean-url.ts`, `title.ts`, `tags.ts`, `roam.ts`: pure functions, tested in `test/`
- `src/lib/ai-tags.ts`: Prompt API. Types in `src/types/language-model.d.ts`

## Not tested yet
- Pasting the description-as-child-block format into Roam. If it doesn't nest, untick "Description as child block"
- The popup in real Chrome (built and unit tested only, Nov 2026)
- The model download button

## Ideas
- Use `<link rel="canonical">` when it's cleaner than the tab URL
- Save to Chrome bookmarks (Inbox folder) at the same time
- Send straight to Roam via its API (see `../bookmarkit`, `../crxjs-bookmark/src/app/roam.ts`)
