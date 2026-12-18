import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { captureBossBinding, sameBossBinding } from './boss-bindings.ts'
const dirs:string[]=[]
afterEach(()=>{for(const dir of dirs.splice(0))fs.rmSync(dir,{recursive:true,force:true})})
it('captures the exact Claude config and Codex launch home without exporting credentials',()=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'boss-binding-'));dirs.push(home)
 const config=path.join(home,'other'),codexHome=path.join(home,'codex');fs.mkdirSync(config);fs.mkdirSync(codexHome)
 fs.writeFileSync(path.join(home,'.claude.json'),JSON.stringify({oauthAccount:{accountUuid:'MAIN'}}))
 fs.writeFileSync(path.join(config,'.claude.json'),JSON.stringify({oauthAccount:{accountUuid:'OTHER'}}))
 fs.writeFileSync(path.join(codexHome,'auth.json'),JSON.stringify({tokens:{account_id:'CODEX',access_token:'PRIVATE_SENTINEL'}}))
 let slot='other'
 const sources={home,codexHome,machine:'local',accounts:{bindingSnapshot:()=>({slotId:slot,configDir:config,accountKey:'opaque-other',revision:slot,readRevision:'fixture'})},bootEpoch:'boot-one'}
 const a=captureBossBinding('claude',sources)!,b=captureBossBinding('codex',sources)!
 expect(a.env).toEqual({CLAUDE_CONFIG_DIR:config});expect(a.ownerSlot).toBe('other')
 expect(b.env).toEqual({CODEX_HOME:codexHome})
 expect(JSON.stringify([a,b])).not.toContain('PRIVATE_SENTINEL')
 expect(sameBossBinding(a,captureBossBinding('claude',sources))).toBe(true)
 slot='changed';expect(sameBossBinding(a,captureBossBinding('claude',sources))).toBe(false)
 fs.writeFileSync(path.join(codexHome,'auth.json'),JSON.stringify({tokens:{account_id:'NEW'}}))
 expect(sameBossBinding(b,captureBossBinding('codex',sources))).toBe(false)
 expect(captureBossBinding('codex',{...sources,codexHome:path.join(codexHome,'sessions')})).toBeNull()
})
