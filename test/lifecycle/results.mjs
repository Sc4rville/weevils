#!/usr/bin/env node
// Merges lifecycle results (the JSON test/lifecycle/lib.sh writes: {platform, arch, startedAt, endedAt, steps}) of
// several machines into one file of the same shape, one entry per machine × step, and its markdown table.
//
//   node test/lifecycle/results.mjs <out.json> <out.md> <machine>=<file.json>[+<file.json>…] …
//
// A machine whose file is missing or unreadable (its run was stopped before it wrote anything) gets one blocked
// step that says so: a result never disappears silently.
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'

export const RESULTS = ['pass', 'fail', 'blocked']

/** One step as it goes in the merged file; anything malformed is kept, as a failure that says why. */
export function normalizeStep(step, container) {
  const s = step && typeof step === 'object' ? step : {}
  const id = typeof s.id === 'string' && s.id ? s.id : 'unknown'
  const ok = RESULTS.includes(s.result)
  const seconds = Number.isFinite(Number(s.seconds)) && Number(s.seconds) >= 0 ? Math.round(Number(s.seconds)) : 0
  const detail = typeof s.detail === 'string' ? s.detail : ''
  return {
    container,
    id,
    title: typeof s.title === 'string' ? s.title : id,
    result: ok ? s.result : 'fail',
    seconds,
    detail: ok ? detail : `malformed result ${JSON.stringify(s.result ?? null)}${detail ? `; ${detail}` : ''}`,
  }
}

/**
 * @param {{container: string, data?: any, missing?: string}[]} runs  each machine's parsed results (several files of
 *   one machine: several runs with the same container, in order)
 */
export function mergeRuns(runs) {
  const steps = []
  const platforms = new Set()
  const arches = new Set()
  let startedAt = ''
  let endedAt = ''
  for (const r of runs) {
    const d = r.data
    if (!d || !Array.isArray(d.steps)) {
      steps.push({ container: r.container, id: 'results', title: 'results of this machine', result: 'blocked', seconds: 0, detail: `no results: ${r.missing || 'not a results file'}` })
      continue
    }
    if (d.platform) platforms.add(String(d.platform))
    if (d.arch) arches.add(String(d.arch))
    if (d.startedAt && (!startedAt || d.startedAt < startedAt)) startedAt = d.startedAt
    if (d.endedAt && (!endedAt || d.endedAt > endedAt)) endedAt = d.endedAt
    for (const s of d.steps) steps.push(normalizeStep(s, r.container))
  }
  const totals = { pass: 0, fail: 0, blocked: 0 }
  for (const s of steps) totals[s.result]++
  return { platform: [...platforms].join(',') || 'unknown', arch: [...arches].join(',') || 'unknown', startedAt, endedAt, steps, totals }
}

const cell = (s) => String(s).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|')
const mark = { pass: 'PASS', fail: '**FAIL**', blocked: '**BLOCKED**' }

export function toMarkdown(merged, heading = 'weevils lifecycle') {
  const t = merged.totals
  const lines = [
    `## ${heading}`,
    '',
    `${merged.platform} ${merged.arch}, ${merged.startedAt || '?'} → ${merged.endedAt || '?'}: ${t.pass} passed, ${t.fail} failed, ${t.blocked} blocked.`,
    '',
    '| machine | step | result | seconds | detail |',
    '|---|---|---|---|---|',
    ...merged.steps.map((s) => `| ${cell(s.container)} | ${cell(s.id)} · ${cell(s.title)} | ${mark[s.result]} | ${s.seconds} | ${cell(s.detail)} |`),
  ]
  return lines.join('\n') + '\n'
}

/** `<machine>=<file>[+<file>…]` arguments → runs (files read here; a missing one is a run that says so). */
export function readRuns(args, read = (f) => fs.readFileSync(f, 'utf8')) {
  const runs = []
  for (const a of args) {
    const at = a.indexOf('=')
    if (at < 1) throw new Error(`not <machine>=<file>: ${a}`)
    const container = a.slice(0, at)
    for (const f of a.slice(at + 1).split('+')) {
      try {
        runs.push({ container, data: JSON.parse(read(f)) })
      } catch (e) {
        runs.push({ container, missing: e?.code === 'ENOENT' ? `${f} was never written` : `${f}: ${e?.message || e}` })
      }
    }
  }
  return runs
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [outJson, outMd, ...args] = process.argv.slice(2)
  if (!outJson || !outMd || !args.length) {
    console.error('usage: results.mjs <out.json> <out.md> <machine>=<file.json>[+<file.json>…] …')
    process.exit(2)
  }
  const merged = mergeRuns(readRuns(args))
  fs.writeFileSync(outJson, JSON.stringify(merged, null, 2) + '\n')
  fs.writeFileSync(outMd, toMarkdown(merged, process.env.WVLC_HEADING || 'weevils lifecycle'))
  console.log(`${merged.totals.pass} passed, ${merged.totals.fail} failed, ${merged.totals.blocked} blocked`)
}
