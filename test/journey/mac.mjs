// Disabled until the protected job is installed and approved. No secret goes
// through gh here. Decrypt the artifact locally, in memory, then filter it.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { complete, save, knownMark } from './evidence.mjs'

const repo = 'Sc4rville/weevils'
export function dispatch(run, identity) {
  if (!existsSync(identity) || run(['age','--version']).status !== 0) return ''
  try {
    const env = JSON.parse(run(['gh','api','repos/'+repo+'/environments/journey']).stdout)
    if (!env.deployment_branch_policy?.custom_branch_policies ||
        !env.protection_rules.some(rule => rule.type === 'required_reviewers' && rule.reviewers.length)) return ''
    const rules = JSON.parse(run(['gh','api','repos/'+repo+'/environments/journey/deployment-branch-policies']).stdout)
    if (rules.total_count !== 1 || rules.branch_policies[0]?.name !== 'next' || rules.branch_policies[0]?.type !== 'branch') return ''
    const call = run(['gh','workflow','run','mac-install.yml','-R',repo,'--ref','next','-f','journey=true'])
    if (call.status !== 0) return ''
    return call.stdout.match(/\/actions\/runs\/(\d+)/)?.[1] || ''
  } catch { return '' }
}
export function collectMac(run, id, folder, identity) {
  const versions = ['release','next']
  const result = []
  if (id) run(['gh','run','watch',id,'-R',repo,'--interval','30'],undefined,3600)
  for (const c of versions) {
    const dir = folder+'/mac-'+c
    const download = dir+'/archive'
    mkdirSync(dir,{recursive:true})
    let record = {version:c, marks:[], step:1, passed:false, reason:'protected Mac run unavailable'}
    try {
      if (!id) throw Error()
      const artifact = run(['gh','run','download',id,'-R',repo,'-n','screens-'+c,'-D',download])
      if (artifact.status !== 0) throw Error()
      const decrypted = run(['age','-d','-i',identity,download+'/screens.age'])
      if (decrypted.status !== 0) throw Error()
      const files = JSON.parse(decrypted.stdout)
      const {revision, marks, code} = JSON.parse(Buffer.from(files['mac.json'],'base64'))
      if (!/^[0-9a-f]{7,40}$/.test(revision) || !Array.isArray(marks) || !marks.every(knownMark)) throw Error()
      save(dir,decrypted.stdout)
      const last = marks.at(-1) || ''
      const failure = /^FAIL ([1-4]) ([A-Za-z0-9 ,_-]{1,110})$/.exec(last)
      const reason = code === 0 && last === '4 Codex result in For you' ? complete(dir) : failure?.[2] || 'Mac checks interrupted'
      record = {version:c,revision,marks,step:Number(failure?.[1] || 4),auth:'setup',passed:!reason,reason}
    } catch { /* Missing or encrypted evidence is never a pass. */ }
    finally { rmSync(download,{recursive:true,force:true}) }
    writeFileSync(dir+'/run.json',JSON.stringify(record))
    if (!record.passed) process.exitCode = 1
    result.push('Mac '+c+(record.passed?' ✓':' ✗ step '+record.step+' · '+record.reason))
  }
  return result.join(' / ')
}
