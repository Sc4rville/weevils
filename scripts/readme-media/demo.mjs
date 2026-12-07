// Demo data for the README captures: a made-up person with a small online shop. Nothing here comes from a real install.
const M = 60_000
export function demo(themeArg) {
  const now = Date.now()
  const t = (min) => now - min * M
  const machines = [
    { id: 'laptop', name: 'laptop', online: true, claude: { installed: true, logged: true }, talks: true },
    { id: 'vps', name: 'vps', online: true, claude: { installed: true, logged: true }, talks: true },
    { id: 'studio', name: 'studio', online: true, claude: { installed: true, logged: true }, talks: true },
  ]
  const P = (id, where) => ({ id, name: id, kind: 'repo', repos: [id], where: { [id]: where }, lastActivityAt: t(1) })
  const projects = [P('shop-app', 'laptop'), P('newsletter', 'vps'), P('blog', 'vps'), P('budget-app', 'studio')]
  const S = (o) => ({
    projectId: o.repo, cwd: `/home/user/projects/${o.repo}`, openedAt: t(o.age ?? 30), lastActivityAt: t(o.last ?? 0),
    workStartedAt: o.status === 'working' ? t(o.ran ?? 6) : null, origin: 'weevils', controllable: true,
    live: o.status !== 'done', hasScreen: o.status !== 'done', subagents: [], background: 0, messageCount: o.count ?? 12,
    queued: 0, turnWorking: o.status === 'working', settings: { model: o.tool === 'codex' ? 'gpt-5.5' : 'claude-opus-5-5', effort: 'high' },
    branch: o.branch, ...o,
  })
  const sessions = [
    S({ id: 'a1000000-0000-4000-8000-000000000001', repo: 'shop-app', machineId: 'laptop', tool: 'claude', title: 'Faster checkout', status: 'working', now: 'running the payment tests', lastMessage: 'Card payments now go through in one step. Running the payment tests…', ran: 9, count: 24, branch: 'faster-checkout' }),
    S({ id: 'a1000000-0000-4000-8000-000000000002', repo: 'shop-app', machineId: 'vps', tool: 'codex', title: 'Black Friday banner', status: 'working', now: 'checking the banner on a phone', lastMessage: 'The banner is in. Checking it on a phone screen…', ran: 4, count: 15 }),
    S({ id: 'a1000000-0000-4000-8000-000000000003', repo: 'shop-app', machineId: 'studio', tool: 'claude', title: 'Load test, 2,000 shoppers', status: 'needs_user', attention: 'Run the load test against the staging shop?', choices: [{ id: '1', label: 'Yes, run it' }, { id: '2', label: 'Not now' }], lastMessage: 'Ready to send 2,000 pretend shoppers to staging.', count: 9 }),
    S({ id: 'a1000000-0000-4000-8000-000000000004', repo: 'newsletter', machineId: 'vps', tool: 'claude', title: "This week's newsletter", status: 'working', now: 'writing the intro from the changelog', lastMessage: 'Three stories this week: the new checkout, the sale, the faster pages.', ran: 2, count: 7 }),
    S({ id: 'a1000000-0000-4000-8000-000000000005', repo: 'blog', machineId: 'vps', tool: 'codex', title: 'Fix the RSS feed', status: 'done', lastMessage: 'Fixed: the feed had a broken date on two posts. It validates again.', last: 50, age: 90 }),
    S({ id: 'a1000000-0000-4000-8000-000000000006', repo: 'budget-app', machineId: 'studio', tool: 'claude', title: 'Dark mode for the charts', status: 'done', lastMessage: 'Done. The charts follow the phone’s dark mode, and the colours pass contrast checks.', last: 120, age: 200 }),
  ]
  const s = (n) => `/#s=a1000000-0000-4000-8000-00000000000${n}`
  const main = [
    { id: 'u1', role: 'user', text: 'Get the shop ready for the Black Friday sale.', at: t(42), reaction: '✅' },
    { id: 'b1', role: 'assistant', replyTo: { id: 'u1' }, at: t(41), text: `On it. I split it in three, on three machines:\n\n- [Faster checkout](${s(1)}) on your laptop, with Claude\n- [the sale banner](${s(2)}) on the VPS, with ChatGPT\n- [a load test](${s(3)}) on the studio PC, once the checkout is in\n\nI'll post each result in [For you](/#foryou).` },
    { id: 'u2', role: 'user', text: 'Also write this week’s newsletter from the changelog.', at: t(6), reaction: '👀' },
    { id: 'b2', role: 'assistant', replyTo: { id: 'u2' }, at: t(5), text: `Started [the newsletter](${s(4)}) on the VPS. The checkout is in its last tests, and the load test only needs your go: [one tap](${s(3)}).` },
  ]
  const snapshot = {
    version: 1000, now, machines, projects, sessions, h24: [], conversations: [],
    conversationCounts: { total: 0, pending: 0, byProject: {} }, classifier: { running: false, queued: 0 },
    main, mainWorking: false, sideTalks: [], stops: true, sessionTalks: [], mainSettings: { model: 'claude-opus-5-5', effort: 'high' },
    mainHasScreen: true, mainQueued: 0, devil: { enabled: false, working: false },
    setup: { provider: 'claude', ready: true, providers: { claude: true, codex: true }, codex: true, claude: true, voice: true, dictation: true, github: true, welcomed: true, syncing: false },
    engines: ['claude', 'codex'], connectedEngines: ['claude', 'codex'],
    pinnedRepos: ['shop-app', 'newsletter', 'blog', 'budget-app'], hiddenProjects: [], sideDrawers: { pages: true, autonomous: false, settings: true }, pinnedSessions: [],
    memoryCount: 12, asksOpen: 3, asksWaiting: 1, optimizers: [],
    autoMachine: { load: 0.6, cpus: 4, freeGb: 9.9, wait: 'ready' }, autoRound: {}, sleep: { on: false, since: null },
    theme: themeArg || 'light', agents: { ask: false },
    pageBand: [
      { slug: 'black-friday-plan', title: 'Black Friday plan', kind: 'report', path: '/p/report/black-friday-plan' },
      { slug: 'sale-banner-options', title: 'Sale banner: pick one', kind: 'proposal', path: '/p/proposal/sale-banner-options' },
    ],
    config: { userName: 'Alex', authors: [{ id: 'weevboss', name: 'weevboss', color: '' }], autoUpdate: true, threads: true },
    foryou: { rev: 7, unseen: 2 },
  }
  const details = {}
  for (const x of sessions) details[x.id] = { session: x, messages: thread(x, t) }
  const foryou = {
    rev: 7,
    pulse: { working: 3, waiting: 1, delivered: 5, auto: 0 },
    items: [
      { id: 'fy-banner', kind: 'media', tone: 'result', at: t(3), who: 'session', projectId: 'shop-app', sessionId: sessions[1].id, tool: 'codex',
        title: 'The Black Friday banner is on the shop, and it fits a phone screen.', text: '', reply: 'session', open: { page: 'session', id: sessions[1].id },
        media: [{ id: 'banner', type: 'image', url: '/api/foryou/media/banner', name: 'banner.png', bytes: 120000, w: 780, h: 1688 }],
        evidence: { level: 'demonstrated', where: 'on the staging shop, phone size', limits: ['not checked on a real iPhone yet'] } },
      { id: 'fy-load', kind: 'session', tone: 'question', at: t(2), who: 'session', projectId: 'shop-app', sessionId: sessions[2].id, tool: 'claude',
        title: 'Load test, 2,000 shoppers', text: 'Ready to send 2,000 pretend shoppers to the staging shop. It takes about ten minutes.', reply: 'session', open: { page: 'session', id: sessions[2].id } },
      { id: 'fy-rss', kind: 'session', tone: 'result', at: t(50), who: 'session', projectId: 'blog', sessionId: sessions[4].id, tool: 'codex',
        title: 'Fix the RSS feed', text: 'Fixed: two posts had a broken date. The feed validates again.', reply: 'session', open: { page: 'session', id: sessions[4].id }, seen: true },
      { id: 'fy-plan', kind: 'boss', tone: 'neutral', at: t(40), who: 'weevboss', title: 'Black Friday plan', text: 'The whole plan on one page: what runs where, and what is left for you.',
        link: { url: '/p/report/black-friday-plan', label: 'Black Friday plan' }, open: { page: 'page', path: '/p/report/black-friday-plan', title: 'Black Friday plan', kind: 'report' }, reply: 'boss', seen: true },
      { id: 'fy-dark', kind: 'session', tone: 'result', at: t(120), who: 'session', projectId: 'budget-app', sessionId: sessions[5].id, tool: 'claude',
        title: 'Dark mode for the charts', text: 'The charts follow the phone’s dark mode, and every colour passes the contrast check.', reply: 'session', open: { page: 'session', id: sessions[5].id }, seen: true },
    ],
  }
  return { snapshot, details, foryou }
}

function thread(x, t) {
  const ev = (id, text, at) => ({ id, role: 'event', text, at })
  if (x.id.endsWith('1')) return [
    { id: 'm1', role: 'user', at: t(40), text: 'Make the checkout faster: one page, card payment in one step. Keep the tests green.' },
    { id: 'm2', role: 'assistant', at: t(39), text: 'I’ll merge the address and payment steps into one page, keep the cart summary on the side, and add a test for each payment path.' },
    ev('m3', 'Read · src/checkout/CheckoutPage.tsx', t(38)),
    ev('m4', 'Edit · src/checkout/CheckoutPage.tsx', t(30)),
    ev('m5', 'Edit · src/checkout/payment.ts', t(24)),
    { id: 'm6', role: 'assistant', at: t(12), text: 'Checkout is now **one page**:\n\n- address and card on the same screen\n- Apple Pay and Google Pay shown first on phones\n- the order is confirmed in about **1.8 s** (it was 4.1 s)' },
    ev('m7', 'Bash · Run the payment tests', t(9)),
    { id: 'm8', role: 'assistant', at: t(1), text: 'Card payments now go through in one step. Running the payment tests…' },
  ]
  if (x.id.endsWith('2')) return [
    { id: 'k1', role: 'user', at: t(30), text: 'Add a Black Friday banner to the shop: 30% off everything until Monday. It has to look right on phones.' },
    { id: 'k2', role: 'assistant', at: t(28), text: 'I’ll put a slim bar above the menu and a big sale block at the top of the home page, with the old prices struck through.' },
    ev('k3', 'Edit · src/components/SaleBanner.tsx', t(20)),
    ev('k4', 'Edit · src/pages/Home.tsx', t(14)),
    { id: 'k5', role: 'assistant', at: t(4), text: 'The banner is in. Checking it on a phone screen…' },
  ]
  if (x.id.endsWith('3')) return [
    { id: 'l1', role: 'user', at: t(30), text: 'Once the new checkout is in, run a load test on staging: 2,000 shoppers at once. Ask me before you start.' },
    { id: 'l2', role: 'assistant', at: t(26), text: 'I wrote the test: 2,000 pretend shoppers browse, fill a cart and pay, over ten minutes. It only touches the staging shop.' },
    ev('l3', 'Write · load/shoppers.js', t(22)),
    ev('l4', 'Bash · Dry run with 20 shoppers', t(12)),
    { id: 'l5', role: 'assistant', at: t(3), text: 'The dry run passed (20 shoppers, no errors). Ready to send 2,000 pretend shoppers to staging.' },
  ]
  return [
    { id: 'n1', role: 'user', at: t(30), text: x.title },
    { id: 'n2', role: 'assistant', at: t(2), text: x.lastMessage || '' },
  ]
}
