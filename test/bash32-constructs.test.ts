// macOS runs weevils' shell scripts with its own bash, 3.2, which cannot parse some constructs newer bash accepts. A
// script that does not parse never runs at all there (2026-12-07: server/weevils-update, so no Mac updated). The full
// check is a parse under bash 3.2 (test/lifecycle/linux-public-line.sh, the Mac CI); this one catches the construct
// that broke it, anywhere a Mac runs: a « $( { … } ) » inside « ${VAR:-…} ».
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.join(import.meta.dirname, '..')
const MAC_RUN = ['install.sh', 'get/bootstrap.sh', 'server/install.sh', 'server/weevils-update', 'server/weevils-service', 'server/weevilsd', 'server/weevils-cli', 'server/wv', 'server/tmux-guard', 'server/join.sh', 'server/bring.sh', 'test/lifecycle/after-install.sh', 'test/lifecycle/lib.sh']

describe('scripts a Mac runs', () => {
  it.each(MAC_RUN)('%s: no « $( { … } ) » inside « ${…:-…} » (bash 3.2 cannot parse it)', (f) => {
    const bad = fs.readFileSync(path.join(root, f), 'utf8').split('\n').map((l, i) => [i + 1, l] as const).filter(([, l]) => /\$\{[A-Za-z_][A-Za-z0-9_]*:?[-=+?]\$\(\s*\{/.test(l))
    expect(bad).toEqual([])
  })
})
