// `weevils looks [--days 14] [--json]`: what the person really looked at in For you, read from this machine's own file
// (server/foryou-looks.ts). Nothing is sent anywhere; the file is never read by anything else.
import { isLang, type Lang } from '../shared/i18n.ts'
import { looksOff, readLooks, renderLooks, summarize, thisMachineFile } from './foryou-looks.ts'
import W from './i18n/foryou-looks.ts'
import { hourOf } from './user-time.ts'

const lang: Lang = isLang(process.env.WEEVILS_LANG) ? process.env.WEEVILS_LANG : 'en'
const m = W[lang]
const args = process.argv.slice(2)
let days = 14
let asJson = false
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--json') asJson = true
  else if (args[i] === '--days' && Number(args[i + 1]) >= 1) days = Math.min(60, Math.round(Number(args[++i])))
  else {
    console.error(m.usage)
    process.exit(2)
  }
}
const s = summarize(readLooks(thisMachineFile(), Date.now() - days * 86_400_000), { days, hourOf: (at) => hourOf(at) })
console.log(asJson ? JSON.stringify({ ...s, off: looksOff() }, null, 2) : renderLooks(s, m, looksOff()))
