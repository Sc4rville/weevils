// A throwaway leader for the single-line install test, no personal GitHub or SSH.
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { execFileSync } from 'node:child_process'
import { Join, joinRoute } from '../../server/join.ts'
import { startLinkRelay } from '../../server/link-relay.ts'
import { StableLink } from '../../server/stable-link.ts'
import { firstMember, VaultFleet } from '../../server/lead-vault.ts'
import { newKey, writeKey } from '../../server/weevbook/vault.ts'

const root = path.resolve(process.argv[3])
const conf = path.join(root, '.config/weevils')
const remote = path.join(root, 'vault.git')
if (process.argv[2] === 'init') {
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
} else {
  if (path.resolve(process.env.HOME) !== root) throw new Error('fixture home required')
  // The host initialized the empty Git remote before the Ubuntu image had git.
  // Its mount point inside the test container can be different.
  fs.writeFileSync(path.join(conf,'vault.json'), JSON.stringify({remote}))
  const relay = startLinkRelay({ domain:'example.test', port:0, dataFile:path.join(root,'relay.json') })
  const port = await relay.ready
  const url = 'http://127.0.0.1:' + port
  const token = relay.store.claim('mobile')
  const persist = changes => {
    fs.appendFileSync(path.join(conf,'env'), Object.entries(changes).map(([k,v])=>k+'='+v+'\n').join(''))
  }
  persist({ WEEVILS_LINK_RELAY:url, WEEVILS_LINK_HANDLE:'mobile', WEEVILS_LINK_TOKEN:token, WEEVILS_PUBLIC_URL:'https://mobile.example.test' })
  const data = path.join(root,'.local/share/weevils/boss')
  fs.mkdirSync(data, {recursive:true})
  fs.writeFileSync(path.join(data,'proof'),'violet')
  let fleet, timer
  const activate = firstMember('first', persist, ticket => {
    fleet = new VaultFleet(ticket)
    timer = setInterval(()=>void fleet.renew(),5000)
    return fleet
  }, () => relay.sessions.has('mobile'))
  const join = new Join({ file:path.join(root,'join.json'), fleet:true, authorizedKeys:path.join(root,'unused'), service:'unused', remotes:()=>'', machineIds:()=>['first'] })
  const server = http.createServer((req,res)=>{
    if (req.url === '/api/lead/door') return res.end(JSON.stringify({leading:fleet?.valid()}))
    void joinRoute(req,res,req.url,{
      join,activate,machine:'first',lang:'en',onJoined:()=>{throw new Error('unexpected tunnel')},
      vault:async()=>({remote,key:fs.readFileSync(path.join(conf,'vault.key'),'utf8').trim()}),
    })
  })
  server.listen(0,'127.0.0.1',()=>{
    const local = server.address().port
    const link = new StableLink({relay:url,port:local,handle:'mobile',token}).start()
    fs.writeFileSync(path.join(root,'line'),local+' '+join.create('member@example.test')+' '+port+'\n')
    process.once('SIGUSR2',()=>{
      clearInterval(timer)
      fleet.stop()
      link.stop()
      server.close()
    })
  })
}
