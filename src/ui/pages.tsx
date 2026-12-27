import { sourceAccessIssue, sourceForRepo, sourceForSession } from './source-access'
import { ThinkGate, LostFeaturesPage } from './lost-features'
import { ModelControlsPage } from './model-controls'
import { interceptModelControl } from '../model-controls'
import { FormatsPage } from './foryou-formats'
import { RemoteProgress } from './remote-progress'
import { OutboxStatus } from './outbox-status'
import { noticeKey, sessionNoticeKey } from '../../shared/notices.ts'
import { dismissNotice } from './notice-store'
import { Notice } from './notice'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Project, Tool } from '../../shared/api.ts'
import { api, type FileContent } from '../api'
import { Icon } from './icons'
import { ContinueHere, terminalPlaceholder } from './continue-here'
import { useApp, type Page } from './app-context'
import { Composer, Line, Messages, StatusChar, sentPhotos, type Attachment } from './bits'
import { held as heldBack } from './convo/thread'
import { SessionArchiveAction } from './session-archive'
import { SessionAgentMark, SessionAgentMode } from './session-agent-mode'
import NM from '../i18n/notices'
import { SessionQuestion } from './session-question'
import { CutBand } from './cut-band'
import { ConversationPage, ConversationsPage, ImportPage } from './convs'
import { Preview, freshSite, guessPreviewUrl, urlsInMessages, usePreviewState } from './preview'
import { modelLine } from './settings'
import { ModelPicker } from './model-controls'
import { ReposPage } from './repos'
import { SoftwarePage, SoftwaresPage } from './softwares'
import { CalmConv, CalmGrid } from './calm'
import { EngineName, sessionEngine } from './engine-label'
import { markSeen } from './seen'
import { dropSeed, mergePending, peekSeed, personalMessage, seedPending, type Pending } from './pending'
import { FootError, Shell, swapPage } from './shell'
import { selfProject } from './recursive-identity'
import { GONE_SOON_MS, GoneBack, useGoneTitle } from './gone'
import { CodeFile } from './codeview'
import { FsFilePage, FsPage, InfraPage, UsagePage } from './infra'
import { RelayPage, SessionRelay } from './relay'
import { ThreadPage, WeevbookPage, threadsOn } from './threads'
import { listFiles } from './repofiles'
import { ConnectionsPage } from './connections'
import { OwnSetupPage } from './own-setup'
import { useThreadAsk } from './askthread'
import { durLong, status, toolName } from './format'
import { useLang, useT } from '../i18n'
import { ENGINE_NAME } from '../../shared/engines.ts'
import { reveal, useFollow } from './follow'
import { FollowDown } from './followdown'
import M from '../i18n/pages'
import PM from '../i18n/plain-steps'
import { MemoryPage } from './memory'
import { RequestsPage } from './requests'
import { AgentKeysPage } from './agent-keys'
import { VersionPage } from './version'
import { ProjectPage } from './project-screen'
import { ForYouPage, MediaPage } from './foryou'
import { AutoPage, AutoRunPage } from './auto-page'
import { PageInApp } from './proposal'
import { ChatCopy } from './chat-copy'
import { WeevilEmpty, useLongWait, WeevilLoading } from './loading'
import { useThread } from './thread-load'
import { useOlderMessages } from './older-messages'
import { ThreadTrouble } from './thread-trouble'



export function PageView({ page }: { page: Page }) {
  const { snap } = useApp()
  switch (page.kind) {
    case 'think': return <ThinkGate />
    case 'lost-features': return <LostFeaturesPage />
    case 'models': return <ModelControlsPage id={page.id}/>
    case 'archived':
      return <ArchivedSessions />
    case 'session':
      // One session view for every install, threads on or off: its tool titles, its questions with their buttons, its
      // photos, the briefs one tap away (Scarville, 2026-11-21). A whole thread, every engine that carried it, stays one tap
      // away in the weevbook (kind 'thread').
      return <SessionPage id={page.id} />
    case 'weevbook':
      return <WeevbookPage projectId={page.projectId} />
    case 'thread':
      return <ThreadPage id={page.id} />
    case 'files':
      return <FilesPage folders={page.folders} projectId={page.projectId} repo={page.repo} dir={page.dir} />
    case 'file':
      return <FilePage projectId={page.projectId} repo={page.repo} path={page.path} line={page.line} />
    case 'connections': return <ConnectionsPage initial={page.initial} />
    case 'own-files':
      return page.dir || page.tech ? <OwnFilesPage dir={page.dir} /> : <OwnSetupPage />
    case 'own-file':
      return <OwnFilePage path={page.path} />
    case 'project':
      return <ProjectPage projectId={page.projectId} />
    case 'machine':
      return <InfraPage projectId={page.projectId || undefined} machine={page.machine} />
    case 'fs':
      return <FsPage machine={page.machine} path={page.path} />
    case 'fsfile':
      return <FsFilePage machine={page.machine} path={page.path} />
    case 'usage':
      return <UsagePage />
    case 'relay':
      // Threads on: no relay; an old link to its page opens the weevbook.
      return threadsOn(snap) ? <WeevbookPage /> : <RelayPage />
    case 'new':
      return <NewSessionPage projectId={page.projectId} />
    case 'conversations':
      return <ConversationsPage projectId={page.projectId} />
    case 'conversation':
      return <ConversationPage id={page.id} />
    case 'import':
      return <ImportPage />
    case 'repos':
      return <ReposPage />
    case 'softwares':
      return <SoftwaresPage />
    case 'software':
      return <SoftwarePage id={page.id} />
    case 'calm':
      return <CalmGrid />
    case 'calmconv':
      return <CalmConv id={page.id} />
    case 'memory':
      return <MemoryPage />
    case 'requests':
      return <RequestsPage />
    case 'agent-keys':
      return <AgentKeysPage />
    case 'version':
      return <VersionPage />
    case 'formats':
      return <FormatsPage />
    case 'foryou':
      return <ForYouPage who={page.who} />
    case 'media':
      return <MediaPage url={page.url} type={page.type} name={page.name} set={page.set} />
    case 'auto':
      return <AutoPage id={page.id} />
    case 'autorun':
      return <AutoRunPage id={page.id} at={page.at} />
    case 'chat':
      return <ChatCopy id={page.id} title={page.title} />
    case 'webpage':
      // A proposal is drawn here, any other page in its frame (src/ui/proposal.tsx).
      return <PageInApp path={page.path} title={page.title} pageKind={page.pageKind} />
  }
}

function ArchivedSessions() {
  const { snap, push } = useApp()
  const t = useT(NM)
  const list = snap.sessions.filter((s) => s.archived)
  return <Shell slot="agent" kicker="weevils" title={t.archived}>
    {!list.length && <WeevilEmpty label={t.empty} />}
    {list.map((s) => <div key={s.id} className="in archive-entry">
      <button type="button" className="link" onClick={() => push({ kind: 'session', id: s.id })}>{s.title}</button>
      <div className="meta">{toolName(s.tool)} · {status[s.status].label}</div>
      <SessionArchiveAction session={s} />
    </div>)}
  </Shell>
}

function Missing() {
  const gone = useGoneTitle()
  return (
    <Shell slot="agent" kicker="weevils" title={gone}>
      <GoneBack />
    </Shell>
  )
}

function ErrorBand({ text }: { text: string }) {
  return (
    <Notice eventId={noticeKey("page-error", location.pathname, text)} className="band tone calm-note" role="alert">
      <div className="in meta" style={{ paddingBlock: 12 }}>
        {text}
      </div>
    </Notice>
  )
}

// ---------------------------------------------------------------------------
// Session : le fil et ses bandes d'état.

/** Set around a session page by the one that holds it (next's page studio, next/src/pages.tsx): what sits with the
 *  thread instead of the app's preview (always shown), the word of its back button, and keys of its own in the head
 *  (a page's delete). */
export const SessionSide = createContext<{ side: ReactNode; kicker: string; slot?: string; actions?: ReactNode } | null>(null)
/** Set by weevils next (next/src/side-talk.tsx SessionTalkControls): its side talks' entry, in the header's row before
 *  the model line. */
export const SessionTalkSlot = createContext<ReactNode>(null)
/** Set by weevils next (next/src/side-talk.tsx sessionTalkEdge): the session's shrunk side talks, down the thread's left
 *  edge. */
export const SessionTalkEdge = createContext<((session: string) => ReactNode) | null>(null)

/** A session on a machine that is offline: read only, named by the machine's name, never its raw id (a machine that
 *  left the list since). */
export const offlinePlaceholder = (t: { offlineOn: (m: string) => string; offlineGone: string }, name: string | undefined) =>
  name ? t.offlineOn(name) : t.offlineGone

function SessionPage({ id }: { id: string }) {
  const appLang = useLang()
  const { snap, now, replace, colors } = useApp()
  const t = useT(M)
  const tp = useT(PM)
  const notices = useT(NM)
  const [showActions, setShowActions] = useState(false)
  const gone = useGoneTitle()
  // Le fil : celui que cet appareil a gardé s'ouvre tout de suite, le frais le remplace dès qu'il arrive ; un chargement
  // raté ou trop long garde ce qui est montré, le dit en une ligne et réessaie seul (thread-load.ts : jamais un fil vide).
  // Le détail suit chaque nouvelle version annoncée par le serveur : une demande à la fois, puis une de plus si ça a
  // bougé entre-temps, et chaque réponse s'affiche (newest.ts : sinon un weevils occupé ne montrait jamais le fil).
  const { detail, fresh, failed: missing, notFound } = useThread(id, `${snap.version}:${appLang}`, (d) => {
    if (d.session.id !== id) replace({ kind: 'session', id: d.session.id })
  })
  // weevils itself answering that it has no such conversation (a deleted session's link) says so after a short wait;
  // a network miss keeps the long one (it reads « syncing… » meanwhile, never a breakdown).
  const goneForGood = useLongWait(missing && !snap.sessions.some((x) => x.id === id), notFound ? GONE_SOON_MS : undefined)
  const [err, setErr] = useState<string | null>(null)
  // Le premier message d'une session qu'on vient de lancer est déjà là (pending.ts : seedPending).
  const [pending, setPending] = useState<Pending[]>(() => peekSeed(id))
  useEffect(() => dropSeed(id), [id])
  const [preview, setPreview] = usePreviewState(id)
  const [showSettings, setShowSettings] = useState(false)
  const held = useContext(SessionSide)
  const talkSlot = useContext(SessionTalkSlot)
  const talkEdge = useContext(SessionTalkEdge)
  /** Whether the header pill shows its phrase whole (not cut with « … » on a narrow screen). */



  const s = snap.sessions.find((x) => x.id === id) ?? detail?.session
  // Ouverte : tout ce qu'elle a dit jusqu'ici est lu.
  useEffect(() => {
    if (s) markSeen(s.id, s.lastActivityAt)
  }, [s, s?.id, s?.lastActivityAt])
  // Its closing report read here is a result seen, on every device (shared/results.ts): weevboss won't bring it again.
  useEffect(() => {
    if (s?.id && s.status !== 'working') api.resultsSeen?.({ session: s.id })?.catch(() => undefined)
  }, [s?.id, s?.status, s?.lastActivityAt])
  // Scrolling back brings what came before the server's window, page by page (older-messages.ts).
  const { messages: thread, older } = useOlderMessages(detail?.session.id ?? id, detail?.messages ?? null)
  // After the thread, what its agent's own queue holds (SessionDetail.waiting): received while it works, not read
  // yet. A stand-in gives its place to the server's copy, in the queue or in the thread, whichever comes first.
  const queue = useMemo(() => heldBack(detail?.waiting?.filter(m =>
    personalMessage(m) || m.role === 'orchestrator')), [detail?.waiting])
  const messages = useMemo(() => mergePending(queue.length ? [...(thread ?? []), ...queue] : thread ?? [], pending), [thread, queue, pending])
  const body = useRef<HTMLDivElement>(null)
  const sp = snap.projects.find((p) => p.id === s?.projectId)
  const th = useThreadAsk(messages, { selectionOnly: true, session: id, title: s?.title ?? '', tool: s?.tool ?? 'claude', project: sp?.name, projectId: s?.projectId, repo: s?.repo ?? undefined, machine: s?.machineId })
  // La fin du fil : déjà là à l'ouverture, suivie pendant que la réponse s'écrit, sauf si on remonte relire (src/ui/follow.ts).
  // Un mot sélectionné (ou une question dictée) et sa réponse sous un message : le suivi attend, rien ne les pousse hors de l'écran.
  const last = messages.at(-1)
  const hold = th.hold
  const follow = useFollow(body, messages.length > 0, 80, `${messages.length}:${last?.id}:${last?.text.length}:${s?.status}:${s?.progress?.state}:${s?.progress?.completed}:${s?.progress?.label}:${s?.progress?.detail}`, hold)
  const suggestions = useMemo(() => urlsInMessages(messages, snap.config), [messages])
  // Ce qui arrive pendant qu'une sélection tient le fil est signalé (behind) et rejoint en glissant au relâché (useFollow).
  const toEnd = follow.toEnd


  // Introuvable : le même cadre (le conteneur suivi reste le même s'il apparaît ensuite). « Partie » seulement après une
  // longue attente (gone) : un raté du réseau ou une session pas encore listée se lit « synchronisation… », jamais une panne.
  if (!s)
    return (
      <Shell slot={held?.slot ?? 'agent'} kicker={held?.kicker ?? 'weevils'} title={goneForGood && !pending.length ? gone : ''} bodyRef={body} side={held?.side}>
        {/* A session just launched (its first message is on its way) is not gone, only not listed yet. */}
        {goneForGood && !pending.length ? <GoneBack /> : !pending.length && <WeevilLoading />}
      </Shell>
    )

  const project = snap.projects.find((p) => p.id === s.projectId)
  const sourceIssue = sourceAccessIssue(sourceForSession(snap.projects, s))
  const st = status[s.status]
  const engine = sessionEngine(snap, s)
  const previewUrl = freshSite(preview.url ?? guessPreviewUrl(messages, s, project, snap.config), snap.config.siteKey)


  const send = async (text: string, files: Attachment[] = []) => {
    if(interceptModelControl(id,text,files.length))return
    if (sourceIssue) throw new Error(sourceIssue)
    setErr(null)
    // Its photos show in the bubble at once, as the server's copy will show them; only other files are a word.
    const photos = sentPhotos(files)
    const others = files.length - photos.length
    const shown = others ? `${text ? `${text} ` : ''}(${t.files(others)})` : text
    const tmp: Pending = { id: `pending-${Date.now()}`, role: 'user', text: shown, at: Date.now(), typed: text, ...((s.turnWorking ?? s.status === 'working') ? { behind: true } : {}), ...(photos.length ? { photos } : {}), after: detail?.messages.at(-1)?.id, known: [...(detail?.messages ?? []), ...(detail?.waiting ?? [])].filter((m) => m.role === 'user' || m.role === 'orchestrator').map((m) => m.id) }
    setPending((p) => [...p, tmp])
    toEnd()
    try {
      const r: { id: string; delivery?: { messageId?: string } } = files.length ? await api.attach(s.id, text, files) : await api.send(s.id, text)
      // The server has it: the bubble says « received », even while the agent is busy (r59).
      setPending((p) => p.map((x) => (x.id === tmp.id ? { ...x, accepted: true, ...(r.delivery?.messageId ? { messageId: r.delivery.messageId } : {}) } : x)))
      if (s.status === 'needs_user' || s.status === 'interrupted') dismissNotice(sessionNoticeKey(s))
      if (r.id !== id) replace({ kind: 'session', id: r.id })
    } catch (e) {
      setPending((p) => p.filter((x) => x.id !== tmp.id))
      setErr((e as Error).message)
      throw e
    }
  }

  return (
    <Shell
      slot={held?.slot ?? colors[s.projectId] ?? 'agent'}
      identity={!held && !!project && selfProject(project)}
      kicker={held?.kicker ?? project?.name ?? t.sessionsKicker}
      title={s.title}
      scrollHeading
      sessionLayout
      headerControls={<>{talkSlot}<button className="link inline" onClick={() => { setShowSettings((v) => !v); setShowActions(false) }} aria-label={t.changeModel} aria-pressed={showSettings} aria-controls="session-settings">
            {/* Which subscription carries it, in the same quiet line as its model (src/ui/engine-label.tsx). */}
            {engine && <><EngineName tool={engine} />{' · '}</>}
            {modelLine(s.settings?.model, s.settings?.effort) || t.model}
          </button>
          <button className="ch" aria-label={notices.actions(s.title)} aria-expanded={showActions} aria-controls="session-actions" onClick={() => { setShowActions(v => !v); setShowSettings(false) }}><Icon name="more" /></button></>}
      underHeader={<>
        {showSettings && <div id="session-settings">
          <ModelPicker key={s.id} id={s.id} onPicked={() => setShowSettings(false)} />
        </div>}
        {showActions && <div id="session-actions" className="in inline-actions">
          <button className="link living lk-do" onClick={() => setPreview({ open: !preview.open })} aria-pressed={!!preview.open}>
            {preview.open ? t.closeApp : t.seeApp}
          </button>
          <SessionArchiveAction key={s.id} session={s} />
          {!s.agentLocked && !s.offline && <SessionAgentMode key={`mode-${s.id}`} session={s} />}
        </div>}
      </>}

      meta={
          <>
          {/* One plain line: the state in words a non-developer reads, and for how long it has worked. */}
          <StatusChar s={s.status} /> {s.startup ?? (s.status === 'needs_user' ? tp.liveWaiting : s.status === 'idle' ? tp.liveIdle : s.status === 'done' ? tp.liveDone : st.label)}
          {s.status === 'working' && s.workStartedAt != null && <> · {durLong(now - s.workStartedAt)}</>}
          <SessionAgentMark session={s} onOpen={() => { setShowActions(true); setShowSettings(false) }} />
        </>
      }
      float={<FollowDown show={follow.behind} urgent={s.status === 'needs_user'} body={body} toEnd={toEnd} />}
      bodyRef={body}
      edge={talkEdge?.(s.id)}
      actions={held?.actions}
      side={held ? held.side : preview.open ? <Preview session={s} project={project} url={previewUrl} suggestions={suggestions} onUrl={(url) => setPreview({ url })} onClose={() => setPreview({ open: false, full: false })} full={preview.full} onFull={(full) => setPreview({ full })} /> : undefined}
      foot={
        <>
          <FootError text={err} />
          {sourceIssue && <div className="in meta" role="status">{sourceIssue}</div>}
          <Composer
            draftKey={`session:${s.id}`}
            placeholder={sourceIssue ? '' : s.offline ? offlinePlaceholder(t, snap.machines.find((m) => m.id === s.machineId)?.name) : s.controllable ? (s.live ? t.writeTo(toolName(s.tool)) : t.resumeWith(toolName(s.tool))) : terminalPlaceholder(t, s, snap.machines)}
            label={t.composerLabel(s.title)}
            onSend={send}
            onAttach={send}
            captureTo={{ to: s.id, feedback: !!project && selfProject(project) }}
            voice
            disabled={!s.controllable || !!sourceIssue}
            tools={s.watchOnly && !s.offline && !sourceIssue ? <ContinueHere session={s} onError={setErr} /> : undefined}
            onStop={s.status === 'working' && s.controllable && !sourceIssue ? () => api.key(s.id, 'esc').then(() => undefined) : undefined}
          />
        </>
      }
    >
      <div ref={th.ref} className="ask-thread session-thread">
        {/* Monté avec le fil chargé : la session s'ouvre posée sur son dernier message, sans tout dérouler. Avant, seulement
            s'il y a déjà une bulle (premier message d'une session lancée) ; remonté au chargement pour que le lot arrive sans
            se dérouler lui non plus. */}
        {messages.length > 0 || fresh ? (
          <Messages session plain sessionId={s.id} key={detail || missing ? 'loaded' : 'early'} messages={messages} author={s.tool} working={s.turnWorking ?? (s.status === 'working' && !s.background)} after={th.after} older={older} queued={queue.some(m => m.queued && personalMessage(m))} since={s.workStartedAt}
            onNow={s.status === 'working' && s.controllable && !sourceIssue ? () => api.key(s.id, 'esc') : undefined} />
        ) : (
          // Nothing to show yet: the weevil says it is on its way, never a blank thread under the title.
          !missing && !s.startup && !s.attention && <WeevilLoading inline />
        )}
        {missing && <ThreadTrouble shown={messages.length > 0} last={s.lastMessage} />}
      </div>

      <OutboxStatus scope={`/api/sessions/${encodeURIComponent(id)}/`} seen={messages} />

      {/* Les bandes d'état (question, travail, coupure) arrivent avec le fil : posées avant lui sur une page vide, elles
          seraient ensuite repoussées d'un coup vers le bas par les messages (ouverture depuis une notification). */}
      {(detail || missing) && (
        <>
        {s.progress && <RemoteProgress progress={s.progress} />}

        <SessionQuestion session={s} onError={setErr} />

        {/* No helpers row here. The line at work is the thread's own foot (bits.tsx Messages, docs/conversation-life.md):
            its place is kept while nobody works, so a turn that starts or ends moves nothing. */}

        <SessionRelay session={s} onError={setErr} />

        <CutBand session={s} onError={setErr} />
        </>
      )}

    </Shell>
  )
}

// ---------------------------------------------------------------------------
// Explorateur de fichiers : un dossier par page, la liste du repo est gardée en cache.

/** Le nom d'une machine, seulement quand il y en a plusieurs à distinguer : jamais son id. */
const machineName = (machines: { id: string; name: string }[], id?: string) => (machines.length > 1 && id ? machines.find((m) => m.id === id)?.name : undefined)

/** Un dossier trop long s'affiche par tranches. */
const FILES_STEP = 500

/** Préchargement discret (à l'ouverture d'une bande) : l'explorateur s'ouvre ensuite sans attente. */
export const prefetchRepo = (repo: string, machine: string) => void listFiles(repo, machine).catch(() => undefined)

function FilesPage({ projectId, folders, repo, dir = '' }: { projectId: string; folders?: string[]; repo?: string; dir?: string }) {
  const { snap, push, colors } = useApp()
  const t = useT(M)
  const active = snap.projects.find((p) => p.id === projectId)
  // The sidebar can open Files without visiting Projects first. Look up inactive siblings there too.
  const [local, setLocal] = useState<string[]>([])
  const here = snap.machines[0]?.id
  const lookup = !folders && !repo && active && !selfProject(active)
  useEffect(() => {
    if (!lookup || !here) return
    let cancelled = false
    void api.repos(here).then((r) => {
      if (!cancelled) setLocal(r.mothers?.find((m) => m.id === projectId)?.repos ?? [])
    }, () => {})
    return () => { cancelled = true }
  }, [lookup, here, projectId])
  const repos = [...new Set([...(active?.repos ?? []), ...(folders ?? local)])]
  const project = active ?? (repo || repos.length ? { id: projectId, name: repo ?? projectId, where: {} as Record<string, string> } : undefined)
  const theRepo = repo ?? (repos.length === 1 ? repos[0] : undefined)
  const machine = (theRepo && project?.where[theRepo]) || (snap.machines[0]?.id ?? '')
  const [files, setFiles] = useState<string[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (!theRepo) return
    let off = false
    listFiles(theRepo, machine)
      .then((f) => !off && setFiles(f))
      .catch((e) => !off && setErr((e as Error).message))
    return () => {
      off = true
    }
  }, [theRepo, machine])

  if (!project) return <Missing />
  const slot = colors[projectId] ?? 'agent'

  if (!theRepo) {
    return (
      <Shell slot={slot} kicker={project.name} title={t.folders}>
        {repos.map((r) => (
          <Line key={r} ch="/" meta={machineName(snap.machines, project.where[r])} onClick={() => push({ kind: 'files', projectId, repo: r })}>
            {r}
          </Line>
        ))}
      </Shell>
    )
  }

  return (
    <FileTree
      files={files}
      dir={dir}
      err={err}
      slot={slot}
      kicker={dir ? (dir.split('/').at(-2) ?? theRepo) : project.name}
      title={dir ? (dir.split('/').pop() ?? theRepo) : theRepo}
      folder={(d) => push({ kind: 'files', projectId, repo: theRepo, dir: d })}
      file={(path) => push({ kind: 'file', projectId, repo: theRepo, path })}
    />
  )
}

/** One folder of a flat list of files, the explorer of a repo and of the person's own files alike: its folders first
 *  (with how many files each holds), then its files, a long folder in slices. */
function FileTree({ files, dir, err, slot, kicker, title, folder, file, intro }: {
  files: string[] | null; dir: string; err: string | null; slot: string; kicker: string; title: string
  folder: (dir: string) => void; file: (path: string) => void; intro?: ReactNode
}) {
  const t = useT(M)
  const [shown, setShown] = useState(FILES_STEP)
  useEffect(() => setShown(FILES_STEP), [dir])
  const entries = useMemo(() => {
    if (!files) return null
    const prefix = dir ? `${dir}/` : ''
    const folders = new Map<string, number>()
    const leaves: string[] = []
    for (const f of files) {
      if (!f.startsWith(prefix)) continue
      const rest = f.slice(prefix.length)
      const slash = rest.indexOf('/')
      if (slash >= 0) folders.set(rest.slice(0, slash), (folders.get(rest.slice(0, slash)) ?? 0) + 1)
      else leaves.push(rest)
    }
    return { folders: [...folders].sort((a, b) => a[0].localeCompare(b[0])), leaves: leaves.sort((a, b) => a.localeCompare(b)) }
  }, [files, dir])
  return (
    <Shell slot={slot} kicker={kicker} title={title} meta={files?.length ? t.files(files.length) : null}>
      {intro}
      {err && <ErrorBand text={err} />}
      {!entries && !err && <WeevilLoading inline />}
      {entries?.folders.map(([name, count]) => (
        <Line key={name} ch="/" meta={t.files(count)} onClick={() => folder(dir ? `${dir}/${name}` : name)}>
          <span className="strong">{name}</span>
        </Line>
      ))}
      {entries?.leaves.slice(0, shown).map((name) => (
        <Line key={name} ch="·" onClick={() => file(dir ? `${dir}/${name}` : name)}>
          {name}
        </Line>
      ))}
      {entries && entries.leaves.length > shown && (
        <Line ch="+" go={null} onClick={() => setShown((n) => n + FILES_STEP)}>
          <span className="meta">{t.moreFiles(Math.min(FILES_STEP, entries.leaves.length - shown))}</span>
        </Line>
      )}
      {entries && entries.folders.length + entries.leaves.length === 0 && <WeevilEmpty inline label={t.emptyDir} />}
    </Shell>
  )
}

/** The person's own files (server/own-files.ts), opened from their column: their config folder and their layer, in
 *  the repos' explorer. The server decides what opens: settings with their names only, keys by their name only. */
function OwnFilesPage({ dir = '' }: { dir?: string }) {
  const { snap, push } = useApp()
  const t = useT(M)
  const [files, setFiles] = useState<string[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    let off = false
    api.ownFiles()
      .then((r) => !off && setFiles(r.files))
      .catch((e) => !off && setErr((e as Error).message))
    return () => {
      off = true
    }
  }, [])
  const name = snap.config?.own?.name || t.ownFiles
  return (
    <FileTree
      files={files}
      dir={dir}
      err={err}
      slot="agent"
      kicker={dir ? (dir.split('/').at(-2) ?? t.ownFiles) : name}
      title={dir ? (dir.split('/').pop() ?? t.ownFiles) : t.ownFiles}
      intro={dir ? undefined : <div className="in meta">{snap.config?.author ? t.ownFilesIntro : t.ownFilesCodeIntro}</div>}
      folder={(d) => push({ kind: 'own-files', dir: d, tech: true })}
      file={(path) => push({ kind: 'own-file', path })}
    />
  )
}

function OwnFilePage({ path }: { path: string }) {
  const t = useT(M)
  const [file, setFile] = useState<FileContent | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    let off = false
    setFile(null)
    setErr(null)
    api.ownFile(path)
      .then((f) => !off && setFile(f))
      .catch((e) => !off && setErr((e as Error).message))
    return () => {
      off = true
    }
  }, [path])
  return <CodeFile key={path} projectId="" repo="" path={path} machine="" file={file} err={err} kicker={path.split('/').at(-2) ?? t.ownFiles} />
}

function FilePage({ projectId, repo, path, line }: { projectId: string; repo: string; path: string; line?: number }) {
  const { snap } = useApp()
  const machine = snap.projects.find((p) => p.id === projectId)?.where[repo] ?? snap.machines[0]?.id ?? ''
  const identity = `${machine}:${repo}:${path}`
  const currentIdentity = useRef(identity)
  currentIdentity.current = identity
  const [file, setFile] = useState<FileContent | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    let off = false
    setFile(null)
    setErr(null)
    api.file(repo, path, machine)
      .then((f) => !off && setFile(f))
      .catch((e) => !off && setErr((e as Error).message))
    return () => {
      off = true
    }
  }, [repo, path, machine])
  return <CodeFile key={`${machine}:${repo}:${path}`} projectId={projectId} repo={repo} path={path} machine={machine} line={line} file={file} err={err} onSaved={saved => { if (currentIdentity.current === identity) setFile(saved) }} />
}

// ---------------------------------------------------------------------------

/** Les outils par leur nom, pas leur id. */
const TOOL_NAME: Record<Tool, string> = ENGINE_NAME

/** A conversation with no repo (the reserved « divers » id, server/projects.ts MISC), started from the person's own
 *  column (next/src/main.tsx OwnGroup): its page all the same before the first one exists, under their column's name. */
function noRepoProject(id: string, name?: string): Project | undefined {
  return id === 'divers' ? { id, name: name || 'weevils', kind: 'invented', repos: [], where: {}, lastActivityAt: 0 } : undefined
}

function NewSessionPage({ projectId }: { projectId: string }) {
  const { snap, replace, colors } = useApp()
  const t = useT(M)
  const any = projectId === '__any'
  const [machine, setMachine] = useState(snap.machines[0]?.id ?? '')
  const [allRepos, setAllRepos] = useState<string[] | null>(null)
  const project = any
    ? { id: '__any', name: t.newSession, kind: 'repo' as const, repos: allRepos ?? [], where: Object.fromEntries((allRepos ?? []).map((r) => [r, machine])), lastActivityAt: 0 }
    : snap.projects.find((p) => p.id === projectId) ?? noRepoProject(projectId, snap.config?.own?.name)
  const [tool, setTool] = useState<Tool>(snap.setup?.provider ?? 'claude')
  const [repo, setRepo] = useState<string | undefined>(any ? undefined : project?.repos[0])
  const [err, setErr] = useState<string | null>(null)
  const created = useRef(false)
  const repoLabel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!any) return
    setAllRepos(null)
    api
      .repos(machine)
      .then((r) => setAllRepos(r.repos))
      .catch((e) => setErr((e as Error).message))
  }, [any, machine])
  if (!project) return <Missing />
  const sourceIssue = sourceAccessIssue(project.kind === 'installation' ? project : sourceForRepo(snap.projects, repo, any ? machine : repo ? project.where[repo] : undefined))
  const create = async (text: string) => {
    if (sourceIssue) { setErr(sourceIssue); throw new Error(sourceIssue) }
    if (created.current) return
    if (any && !repo) {
      setErr(t.pickRepoFirst)
      // Le choix qui manque est amené sous les yeux.
      reveal(repoLabel.current, { block: 'start' })
      throw new Error(t.pickRepoFirst)
    }
    created.current = true
    setErr(null)
    try {
      // No machine sent: the server takes the least busy connected machine that holds the repo (server/machine-pick.ts).
      const r = await api.create({ projectId: any ? (repo ?? '') : projectId, repo, tool, text })
      seedPending(r.id, text)
      swapPage()
      replace({ kind: 'session', id: r.id })
    } catch (e) {
      created.current = false
      setErr((e as Error).message)
      throw e
    }
  }
  return (
    <Shell
      slot={colors[projectId] ?? 'agent'}
      kicker={any ? 'weevils' : project.name}
      title={t.newSessionTitle}
      foot={
        <>
          <FootError text={err} />
          <Composer placeholder={sourceIssue ?? t.firstMessage} label={t.firstMessageLabel} onSend={create} disabled={!!sourceIssue} autoFocus={!sourceIssue} />
        </>
      }
    >
      {sourceIssue && <div className="in meta" role="status">{sourceIssue}</div>}
      <div className="in label">{t.tool}</div>
      {(['claude', 'codex'] as Tool[]).map((x) => (
        <Line key={x} className={tool === x ? 'invert' : ''} ch={tool === x ? '>' : ' '} go={null} onClick={() => setTool(x)} label={`${TOOL_NAME[x]}${tool === x ? t.chosen : ''}`}>
          {TOOL_NAME[x]}
        </Line>
      ))}
      {any && snap.machines.length > 1 && (
        <>
          <div className="in label">{t.machine}</div>
          {snap.machines.map((m) => (
            <Line
              key={m.id}
              className={machine === m.id ? 'invert' : ''}
              ch={machine === m.id ? '>' : '@'}
              go={null}
              disabled={m.online === false}
              meta={m.online === false ? t.offline : undefined}
              onClick={() => {
                setMachine(m.id)
                setRepo(undefined)
              }}
            >
              {m.name}
            </Line>
          ))}
        </>
      )}
      {(project.repos.length > 1 || any) && (
        <>
          <div ref={repoLabel} className="in label">
            {t.project}
          </div>
          {any && !allRepos && <WeevilLoading inline />}
          {project.repos.map((r) => (
            <Line key={r} className={repo === r ? 'invert' : ''} ch={repo === r ? '>' : '/'} go={null} meta={any ? undefined : machineName(snap.machines, project.where[r])} onClick={() => setRepo(r)}>
              {r}
            </Line>
          ))}
        </>
      )}
    </Shell>
  )
}
