// The only export from the machine. Never copy a directory, trace, cookies,
// terminal output, a browser profile or a provider response to the report.
import fs from 'node:fs'
import { out, disposable } from './live.mjs'
disposable()
const safe = /^(?:(?:phone|desktop)-[a-z]+\.png|(?:checks|timings|probes|working|trust|site|newcomer|designer)\.json|reference-(?:ChatGPT|Claude|Linear|Notion)\.(?:png|jpg)|routes\.json|(?:ceo|clicks|design|compare|skim)(?:-\d\d\.png|\.json)|mac\.json|(?:phone|desktop)-fields\.json|(?:fr|mobile|mac)(?:-\d\d\.png|\.jsonl|\.status))$/
const files = {}
for (const name of fs.readdirSync(out)) {
  const path = out + '/' + name
  if (!safe.test(name) || !fs.lstatSync(path).isFile() || fs.statSync(path).size > 3e6) continue
  files[name] = fs.readFileSync(path).toString('base64')
}
process.stdout.write(JSON.stringify(files))
