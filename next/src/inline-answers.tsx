import { inlineAnswerId, inlineStreaming } from './inline-data.ts'
import { useContext } from 'react'
import { Ctx } from '../../src/ui/app-context.tsx'
import { Prose } from '../../src/ui/bits.tsx'
import { StreamedDraft } from '../../src/ui/convo/thread.tsx'
import { Presence } from '../../src/ui/convo/presence.tsx'
import { useT } from '../../src/i18n/index.ts'
import TM from '../../src/i18n/thread.ts'

/** Each operation's partial attempts and active stream stay under the request they actually answer. */
export function InlineAnswers({ root }: { root: string }) {
  const talk = useContext(Ctx)?.snap.sideTalks?.find((x) => x.inline?.root === root)
  const t = useT(TM)
  if (!talk) return null
  const operations=talk.inlineOperations??[]
  const active=operations.find(o=>o.id===talk.inlineActive)??operations.find(o=>o.state==='running')??operations.find(o=>o.state==='pending')
  return <div className="nx-inline-answers" data-inline-root={root}>
    {operations.map((op,i)=>{
      const answer=talk.turns.find(turn=>turn.operation===op.id&&turn.who==='boss')
      const question=op.requests.at(-1),isActive=active?.id===op.id
      return <div key={op.id} data-inline-question={question?.key}>
        {i>0&&<div className="nx-inline-turn you" data-mid={question?.key}><Prose text={op.requests.map(q=>q.text).join('\n\n')} /></div>}
        {op.attempts.filter(a=>a.partial&&['quota','uncertain','revoked'].includes(a.state)&&a.partial!==answer?.text).map(a=><div key={a.id} className="nx-inline-turn boss"><span className="who">{t.inlinePartial}</span><Prose text={a.partial}/></div>)}
        {op.state==='uncertain'&&!answer&&<span className="who">{t.inlineUncertain}</span>}
        {op.state==='revoked'&&!answer&&<span className="who">{t.stoppedHere}</span>}
        {answer&&<div className="nx-inline-turn boss" data-mid={inlineAnswerId(op.id)}>{answer.kind==='failed'&&<span className="who">{t.inlineFailed}</span>}<Prose text={answer.text}/></div>}
        {isActive&&talk.inlinePending&&op.state!=='uncertain'&&<span role="status" className="who">{talk.wait ? t.sideWait(talk.wait) : t.inlinePending}</span>}
        {isActive&&talk.working&&!answer&&op.state!=='completed'&&inlineStreaming(op)&&<>
          <StreamedDraft k={`side:${talk.id}`} snap={talk.draft} conv={`side:${talk.id}`} frame={words=><div className="nx-inline-turn boss">{words}</div>}>{part=><Prose text={part}/>}</StreamedDraft>
          {!talk.draft&&<Presence author="weevboss"/>}
        </>}
      </div>
    })}
  </div>
}
