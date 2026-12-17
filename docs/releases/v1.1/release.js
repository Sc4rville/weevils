// weevils 1.1 release page: the few things you can touch. Uses page.js (the pages kit's sandbox-safe helpers).
;(() => {
  const $ = (s, r = document) => r.querySelector(s)
  const $$ = (s, r = document) => [...r.querySelectorAll(s)]

  // The opening: the phones come up once.
  requestAnimationFrame(() => setTimeout(() => $('.fan')?.classList.add('in'), 120))

  // Chapter index: follows the scroll, and keeps the current chip in view on a phone.
  const chips = new Map($$('.index a').map((a) => [a.getAttribute('href').slice(1), a]))
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue
      chips.forEach((a, id) => a.setAttribute('aria-current', String(id === e.target.id)))
      const a = chips.get(e.target.id)
      a?.parentElement?.scrollTo({ left: a.offsetLeft - 16, behavior: page.reduced() ? 'auto' : 'smooth' })
    }
  }, { rootMargin: '-45% 0px -50% 0px' })
  $$('.chapter').forEach((s) => seen.observe(s))
  // Back at the top, no chapter is current.
  new IntersectionObserver(([e]) => { if (e.isIntersecting) chips.forEach((a) => a.setAttribute('aria-current', 'false')) }, { rootMargin: '0px 0px -60% 0px' }).observe($('.hero'))

  // Updates: the two ways an install ends.
  const flow = $('.flow')
  page.choice($('.flow .seg'), ([v]) => flow.setAttribute('data-flow', v), { single: true })

  // Sending: your messages wait behind the turn; « Send now » stops it and sends them.
  const thread = $('.thread')
  const queue = $('.t-queue', thread)
  const agent = $('.t-agent', thread)
  const now = $('[data-act=now]', thread)
  const write = $('[data-act=write]', thread)
  const lines = ['Also check which one has backups.', 'And their prices for a year.', 'Keep it short, please.']
  let n = 0
  let resetTimer
  write.addEventListener('click', () => {
    clearTimeout(resetTimer)
    thread.classList.remove('idle')
    const m = document.createElement('div')
    m.className = 't-msg t-me waiting'
    m.textContent = lines[n % lines.length]
    n++
    queue.append(m)
    now.hidden = false
    if (queue.children.length >= 3) write.hidden = true
  })
  now.addEventListener('click', () => {
    $$('.t-me', queue).forEach((m) => m.classList.remove('waiting'))
    now.hidden = true
    write.hidden = true
    thread.classList.add('idle')
    agent.firstChild.textContent = 'Stopped there. Reading your messages now'
    resetTimer = setTimeout(() => {
      queue.replaceChildren()
      agent.firstChild.textContent = 'Comparing the three hosting plans for you'
      thread.classList.remove('idle')
      write.hidden = false
      n = 0
    }, 4200)
  })

  // Codex: the meter decides who answers.
  const relay = $('.relay')
  const range = $('input', relay)
  const pct = $('[data-pct]', relay)
  const setPct = () => {
    const v = Number(range.value)
    relay.style.setProperty('--pct', `${v}%`)
    $('.bar > span', relay).style.width = `${v}%`
    pct.textContent = `${v}%`
    relay.setAttribute('data-engine', v >= 100 ? 'codex' : 'claude')
  }
  range.addEventListener('input', setPct)
  setPct()

  // Looks: the chapter wears the theme in the middle of the rail.
  const looks = $('.looks')
  const rail = $('.rail')
  const items = $$('li', rail)
  const wear = (li) => {
    items.forEach((x) => x.classList.toggle('current', x === li))
    looks.style.setProperty('--look', li.dataset.bg)
    looks.classList.toggle('on-dark', li.hasAttribute('data-dark'))
  }
  const middle = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) wear(e.target)
  }, { root: rail, rootMargin: '0px -45% 0px -45%' })
  items.forEach((li) => middle.observe(li))
  wear(items[0])
  $$('.rail-nav button').forEach((b) => b.addEventListener('click', () => {
    const i = items.findIndex((x) => x.classList.contains('current'))
    const next = items[Math.max(0, Math.min(items.length - 1, i + Number(b.dataset.step)))]
    rail.scrollTo({ left: next.offsetLeft - (rail.clientWidth - next.clientWidth) / 2, behavior: page.reduced() ? 'auto' : 'smooth' })
  }))
  items.forEach((li) => li.addEventListener('click', () => rail.scrollTo({ left: li.offsetLeft - (rail.clientWidth - li.clientWidth) / 2, behavior: page.reduced() ? 'auto' : 'smooth' })))
})()
