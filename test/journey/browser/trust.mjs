import fs from 'node:fs'
import { homedir } from 'node:os'

// Classify every non-empty installer line in order. Never export the input,
// even when an unexpected question interrupts the sequence.
export function prompts(raw){
  const kinds=[
    [/^missing: [\w ]+\. Getting them from your system's own packages, into your home folder \(no root\)$/,'packages'],
    [/^installing weevils: a few minutes\. Everything is written to ~\/weevils-install.log\.$/,'install'],
    [/^… the tools weevils needs$/,'tools'],[/^… getting weevils$/,'download'],
    [/^… saving the language and network settings for weevils$/,'preferences'],
    [/^… building the web app on this machine$/,'build'],
    [/^… setting up weevils to run in the background for your phone$/,'background'],
    [/^… your settings$/,'settings'],[/^… getting it ready$/,'prepare'],
    [/^… the background service$/,'service'],[/^… starting weevils$/,'start'],
    [/^weevils is installed ✓ Open this link on this computer \(it logs you in, keep it to yourself\):$/,'open'],
    [/^https?:\/\/[^\s]+\/#k=[\w-]+$/,'link'],
    [/^Homebrew is missing.*password/,'brew'],[/^git can't run.*password/,'apple'],
    [/^still missing: .*needs your password/,'password'],[/^sudo .*install/,'sudo']
  ]
  return raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map(line=>
    kinds.find(([re])=>re.test(line.replace(/^weevils · /,'')))?.[1]??'unknown')
}

// Observe first paint too. Keep only booleans. A transient claim that disappears
// before the screenshot still counts against a provider that hasn't been chosen.
export function observeConsent(){
  const seen=new Set()
  const shown=el=>el.checkVisibility({visibilityProperty:true,opacityProperty:true})
  const read=()=>{
    const text=document.body?.innerText.replace(/\s+/g,' ')??''
    const together=/(?:codex and claude(?: code)?|claude(?: code)? and codex) are (?:both )?(?:already )?connected/i.test(text)
    return Object.fromEntries(['Claude','Codex'].map(name=>{
      const choice=[...document.querySelectorAll('button,a,[role=button],span')].some(el=>
        shown(el)&&el.innerText?.trim()==='Connect '+name)
      const label=[...document.querySelectorAll('[aria-label]')].some(el=>
        shown(el)&&el.getAttribute('aria-label').startsWith(name+', Connected'))
      if(together||label||new RegExp(name+'(?: Code)?(?: ✓)?(?: is|,)? (?:already )?(?:connected|signed in)\\b','i').test(text))seen.add(name)
      return [name.toLowerCase(),{choice,connected:seen.has(name)}]
    }))
  }
  const observer=new MutationObserver(read)
  observer.observe(document,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label','hidden']})
  window.journeyConsent={read,stop:()=>observer.disconnect()}
}

const tools=['claude','codex']
export function consentAudit(pages,out,capture){
  const home=homedir()
  const data=home+'/.local/share/weevils/'
  const audit={prompts:prompts(fs.readFileSync(home+'/.journey-install','utf8')), taps:{}, stages:{}}
  const save=()=>fs.writeFileSync(out+'/trust.json',JSON.stringify(audit))
  save()
  return {
    tap(tool,ok){audit.taps[tool]=ok;save()},
    async stage(key,setup){
      const recorded=fs.existsSync(data+'ai-consent.json')?JSON.parse(fs.readFileSync(data+'ai-consent.json')).engines:{}
      const step=audit.stages[key]={}
      for(const tool of tools)step[tool]={ready:setup?.[tool],accepted:!!recorded[tool]}
      for(const [view,page] of Object.entries(pages)){
        try {
          await capture(page,out+'/'+view+'-'+key+'.png')
          step[view]=await page.evaluate(()=>window.journeyConsent.read())
          if(tools.every(tool=>audit.taps[tool]))
            await page.evaluate(()=>window.journeyConsent.stop())
        } catch { /* Missing evidence is unverified. */ }
      }
      save()
    }
  }
}
