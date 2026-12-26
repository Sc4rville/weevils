import fs from 'node:fs'
import path from 'node:path'
import { homedir } from 'node:os'
export const area = path.join(homedir(), '.local/share/weevils/journey')
export const names = ['welcome','claude','codex','thread','question','reply','task','dispatched','feed','sidebar','settings','session','failure']
export const roles = ['mac','mobile','fr']
export const views = ['phone','desktop']
export function save(dir, raw) {
  fs.mkdirSync(dir, {recursive:true, mode:0o700})
  const files = JSON.parse(raw)
  for (const [file, text] of Object.entries(files)) {
    if (!/^(?:(?:phone|desktop)-[a-z]+\.png|(?:checks|timings|probes|working|trust|site|newcomer|designer)\.json|reference-(?:ChatGPT|Claude|Linear|Notion)\.(?:png|jpg)|routes\.json|(?:ceo|clicks|design|compare|skim)(?:-\d\d\.png|\.json)|(?:phone|desktop)-fields\.json|(?:fr|mobile|mac)(?:-\d\d\.png|\.jsonl|\.status))$/.test(file)) continue
    const bytes = Buffer.from(text, 'base64')
    if (bytes.length > 3e6 || (file.endsWith('.png') && bytes.toString('hex',0,8) !== '89504e470d0a1a0a')) continue
    if (file.endsWith('.jpg') && bytes.toString('hex',0,3) !== 'ffd8ff') continue
    fs.writeFileSync(path.join(dir, file), bytes, {mode:0o600})
  }
}
export function read(file, fallback = '') {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : fallback
}
export function complete(dir) {
  const checks = JSON.parse(read(dir + '/checks.json','{}'))
  if (!views.every(v => names.slice(0,-1).every(n => checks[v+'-'+n] === 'ok' && fs.existsSync(dir+'/'+v+'-'+n+'.png'))) ||
      Object.values(checks).some(x => x !== 'ok')) return 'browser check incomplete'
  if (roles.some(r => !['found','blocked'].includes(read(dir+'/'+r+'.status')))) return 'Opus check incomplete'
  if (roles.some(r => read(dir+'/'+r+'.status') === 'blocked')) return 'Opus tester blocked'
  return ''
}

// An error message from a dependency may contain credentials. Only the exact
// progress vocabulary used by phone.mjs can reach a post or the test log.
const checkpoints = new Set([
  '1 app login','1 device signed in',
  '2 connecting claude','2 connecting codex','2 claude connected','2 codex connected',
  '3 sending to weevboss','3 waiting for Claude reply','3 weevboss needs input','3 Claude answered correctly',
  '4 requesting dispatch','4 waiting for Codex session','4 waiting for Codex result',
  '4 Codex finished, waiting for For you','4 Codex result in For you',
])
export function knownMark(line) {
  if (checkpoints.has(line)) return true
  if (typeof line !== 'string' || !line.startsWith('FAIL ')) return false
  const base = line.slice(5).replace(/ (?:after \d{1,3}s|HTTP \d{3}|delivery failed|install failed|sign-in required)$/, '')
  return checkpoints.has(base) || /^4 For you detail lost (?:batch|order|condition)(?:, (?:batch|order|condition)){0,2}$/.test(base)
}
