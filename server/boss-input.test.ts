import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { expect, it } from 'vitest'
import { bossInput } from './boss-input.ts'
it('passes full context as one literal argument without executing user shell syntax',()=>{
 const dir=fs.mkdtempSync(path.join(process.env.HOME!,'input-'))
 const text='Original user words\n'+ 'context '.repeat(8000)+'$(exit 9) `exit 8` " quoted'
 const args=bossInput([process.execPath,'-e','process.stdout.write(process.argv[1])',text],dir)
 expect(args.join(' ').length).toBeLessThan(2000)
 expect(execFileSync(args[0],args.slice(1),{encoding:'utf8'})).toBe(text)
 expect(fs.statSync(args[4]).mode&0o777).toBe(0o600)
})
