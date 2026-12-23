// A throwaway leader for the single-line install test, no personal GitHub or SSH.
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { execFileSync } from 'node:child_process'
import { Join, joinRoute } from '../../server/join.ts'
import { VaultWitness, location } from '../../server/lead-vault.ts'
import { newKey, writeKey } from '../../server/weevbook/vault.ts'

const root = path.resolve(process.argv[3])
const conf = path.join(root, '.config/weevils')
const remote = path.join(root, 'vault.git')
if (process.argv[2] === 'seed') {
  fs.mkdirSync(conf, { recursive: true })
  writeKey(path.join(conf, 'vault.key'), newKey())
  fs.writeFileSync(path.join(conf, 'vault.json'), JSON.stringify({remote}))
  fs.writeFileSync(path.join(conf, 'env'), 'WEEVILS_LANG=en\n')
  fs.writeFileSync(path.join(conf, 'secret'), 'test-only')
  const git = (...args) => execFileSync('git', args, {cwd:root, stdio:'ignore'})
  git('init','--bare',remote)
  git('init','projects/example')
  git('-C','projects/example','remote','add','origin','https://github.com/example/shop.git')
  fs.writeFileSync(path.join(root,'projects/example/README.md'),'project ready')
  git('-C','projects/example','add','README.md')
  git('-C','projects/example','-c','user.name=example','-c','user.email=user@example.com','commit','-m','initial')
  const w = new VaultWitness(location(root))
  const t = await w.seed()
  await w.publish(t,'first',t.state,true)
} else {
  const join = new Join({ file:path.join(root,'join.json'), fleet:true, authorizedKeys:path.join(root,'unused'), service:'unused', remotes:()=>'', machineIds:()=>['first'] })
  const server = http.createServer((req,res)=>joinRoute(req,res,req.url,{
    join,machine:'first',lang:'en',onJoined:()=>{throw new Error('unexpected tunnel')},
    vault:async()=>({remote,key:fs.readFileSync(path.join(conf,'vault.key'),'utf8').trim()}),
  }))
  server.listen(0,'127.0.0.1',()=>fs.writeFileSync(path.join(root,'line'),server.address().port+' '+join.create('member@example.test')+'\n'))
  // Keep the witness moving after the package manager installed git.
  let busy = false
  setInterval(async()=>{
    if (busy) return
    busy = true
    try {
      const w = new VaultWitness({...location(root),remote})
      const t = await w.read(true)
      if (t.holder === 'first') await w.publish(t,'first',t.state)
    } catch { /* no git yet */ }
    finally { busy = false }
  },5000)
}
