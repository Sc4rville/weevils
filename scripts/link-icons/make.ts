// Brand marks for links (shared/link-brands.ts): writes public/link-icons/<slug>.svg from a Simple Icons package
// (CC0, https://simpleicons.org). Run once when a brand is added:
//   npm pack simple-icons --pack-destination /tmp/si && tar xzf /tmp/si/simple-icons-*.tgz -C /tmp/si
//   npx tsx scripts/link-icons/make.ts /tmp/si/package
// The marks are drawn as masks in the link's own colour (src/ui/link-mark.css): only their shape counts.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { BRAND_SLUGS } from '../../shared/link-brands.ts'

const pkg = process.argv[2]
if (!pkg) throw new Error('usage: make.ts <simple-icons package folder>')
const icons = createRequire(import.meta.url)(path.resolve(pkg, 'index.js')) as Record<string, { slug: string; title: string; path: string }>
const bySlug = new Map(Object.values(icons).map((i) => [i.slug, i]))
const out = path.join(import.meta.dirname, '../../public/link-icons')
fs.mkdirSync(out, { recursive: true })
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
for (const slug of BRAND_SLUGS) {
  const i = bySlug.get(slug)
  if (!i) throw new Error(`no Simple Icons mark for ${slug}`)
  fs.writeFileSync(path.join(out, `${slug}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><title>${esc(i.title)}</title><path d="${i.path}"/></svg>\n`)
}
console.log(`${BRAND_SLUGS.length} marks in ${out}`)
