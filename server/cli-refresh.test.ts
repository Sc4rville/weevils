import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { refreshCommands, withPort } from './cli-refresh.ts'

const repo = path.resolve(import.meta.dirname, '..')

describe('the installed commands follow the server', () => {
  it('rewrites a stale copy of this install, with its port, and leaves another install’s alone', () => {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-bin-'))
    fs.writeFileSync(path.join(bin, 'weevils'), '#!/usr/bin/env bash\nbase="http://127.0.0.1:${WEEVILS_PORT:-4179}"\n# old\n')
    fs.writeFileSync(path.join(bin, 'weevils-hook'), '#!/bin/sh\n"http://127.0.0.1:${WEEVILS_HOOK_PORT:-4999}/hook"\n')
    expect(refreshCommands({ repo, port: 4179, hookPort: 4180, binDir: bin })).toEqual(['weevils'])
    const cli = fs.readFileSync(path.join(bin, 'weevils'), 'utf8')
    expect(cli).toBe(fs.readFileSync(path.join(repo, 'server', 'weevils-cli'), 'utf8'))
    expect(cli).toContain('talk')
    expect(fs.statSync(path.join(bin, 'weevils')).mode & 0o111).toBeTruthy()
    expect(fs.readFileSync(path.join(bin, 'weevils-hook'), 'utf8')).toContain('4999') // a test copy's port: not ours
    expect(refreshCommands({ repo, port: 4179, hookPort: 4180, binDir: bin })).toEqual([]) // already up to date
  })
  it('keeps the port the installer wrote, and writes nothing where nothing was installed', () => {
    expect(withPort('a ${WEEVILS_PORT:-4179} b', 'WEEVILS_PORT', 4179, 4300)).toBe('a ${WEEVILS_PORT:-4300} b')
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'wv-bin-'))
    fs.writeFileSync(path.join(bin, 'weevils'), 'x ${WEEVILS_PORT:-4300}\n')
    expect(refreshCommands({ repo, port: 4300, hookPort: 4301, binDir: bin })).toEqual(['weevils'])
    expect(fs.readFileSync(path.join(bin, 'weevils'), 'utf8')).toContain('${WEEVILS_PORT:-4300}')
    expect(fs.existsSync(path.join(bin, 'weevils-hook'))).toBe(false)
  })
})
