#!/usr/bin/env node
// Reads a Roam Research markdown export and writes the tags I use, with counts,
// to src/data/roam-tags.json. Cairn uses them to pick and rank tags.
//
// Usage: node scripts/import-roam-tags.mjs ~/Downloads/Roam-Export-folder
//

import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const OUTPUT = new URL('../src/data/roam-tags.json', import.meta.url)
const MIN_COUNT = 2

// Typos and one-offs that shouldn't be suggested
//
const IGNORE = new Set(['softare', 'artical', 'eocnomics', 'tectlink', 'page - work'])

function markdownFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return markdownFiles(path)
    return name.endsWith('.md') ? [path] : []
  })
}

// #tag and #[[multi word]]. Skips URL anchors (/#x) and hex colours (#3F51B5)
//
function tagsIn(line) {
  const withoutUrls = line.replace(/\]\([^)]*\)/g, '](')
  return [...withoutUrls.matchAll(/(?<![\w/&])#(?:\[\[([^\]]+)\]\]|([A-Za-z][\w-]*))/g)]
    .map((match) => (match[1] ?? match[2] ?? '').replace(/[.-]+$/, ''))
    .filter((tag) => tag && !/^[0-9a-f]{6,8}$/i.test(tag))
}

function main() {
  const dir = process.argv[2]
  if (!dir) {
    console.error('Usage: node scripts/import-roam-tags.mjs <roam-export-folder>')
    process.exit(1)
  }

  // Keep the most used spelling of each tag (aiSkills, not aiskills)
  //
  const counts = new Map()
  const spellings = new Map()
  for (const file of markdownFiles(dir)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      for (const tag of tagsIn(line)) {
        const key = tag.toLowerCase()
        counts.set(key, (counts.get(key) ?? 0) + 1)
        const forms = spellings.get(key) ?? new Map()
        forms.set(tag, (forms.get(tag) ?? 0) + 1)
        spellings.set(key, forms)
      }
    }
  }

  const tags = Object.fromEntries(
    [...counts.entries()]
      .filter(([key, count]) => count >= MIN_COUNT && !IGNORE.has(key))
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => [[...spellings.get(key).entries()].sort((a, b) => b[1] - a[1])[0][0], count]),
  )

  writeFileSync(OUTPUT, `${JSON.stringify(tags, null, 2)}\n`)
  console.log(`Wrote ${Object.keys(tags).length} tags to ${OUTPUT.pathname}`)
}

main()
