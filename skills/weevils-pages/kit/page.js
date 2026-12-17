// weevils pages kit: small helpers that are safe in the sandboxed frame a page runs in (skills/weevils-pages/
// references/technical.md). Copy next to index.html and load with <script src="page.js"></script>; everything hangs
// on window.page. Delete what you don't use.
;(() => {
  document.documentElement.classList.add('js')
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

  // Storage throws in the sandbox: keep state in memory then, so the page works the same, only forgetting on reload.
  const mem = new Map()
  const store = {
    get(key, fallback = null) {
      try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v) } catch { return mem.has(key) ? mem.get(key) : fallback }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)) } catch { mem.set(key, value) }
    },
  }

  // The clipboard may be refused in the sandbox: fall back to a hidden textarea. Resolves true when copied.
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true } catch {}
    const ta = Object.assign(document.createElement('textarea'), { value: text })
    ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none'
    document.body.append(ta)
    ta.select()
    let ok = false
    try { ok = document.execCommand('copy') } catch {}
    ta.remove()
    return ok
  }

  // <button data-copy="text to copy">Copy the reply</button>: says "Copied" for a moment.
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copy]')
    if (!b) return
    const label = b.textContent
    const ok = await copy(b.dataset.copy)
    b.textContent = ok ? b.dataset.copied || 'Copied' : label
    setTimeout(() => (b.textContent = label), 1400)
  })

  // A group of toggle buttons (chips or a segmented control). single: one pressed at a time.
  // page.choice(el, (values) => render(values), { single: true })
  function choice(group, onChange, { single = false } = {}) {
    const buttons = [...group.querySelectorAll('button')]
    const values = () => buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.value || b.textContent.trim())
    group.addEventListener('click', (e) => {
      const b = e.target.closest('button')
      if (!b || !group.contains(b)) return
      if (single) buttons.forEach((x) => x.setAttribute('aria-pressed', String(x === b)))
      else b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'))
      onChange(values())
    })
    return values
  }

  // Before/after sliders: every .ba with a range input.
  function compare(root = document) {
    for (const ba of root.querySelectorAll('.ba')) {
      const input = ba.querySelector('input[type=range]')
      if (!input) continue
      const set = () => ba.style.setProperty('--pos', `${input.value}%`)
      input.min = '0'; input.max = '100'; input.value = input.value || '50'
      input.addEventListener('input', set)
      set()
    }
  }

  // One orchestrated reveal: [data-reveal] elements come in once when they first enter the view (in order, --i).
  function reveal(selector = '[data-reveal]') {
    const els = [...document.querySelectorAll(selector)]
    if (reduced() || !('IntersectionObserver' in window)) return els.forEach((el) => el.classList.add('in'))
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target) }
    }, { rootMargin: '0px 0px -8% 0px' })
    els.forEach((el, i) => { el.style.setProperty('--i', String(i % 6)); io.observe(el) })
  }

  // Plain formatting in the reader's language.
  const lang = document.documentElement.lang || navigator.language
  const fmt = {
    number: (n, o) => new Intl.NumberFormat(lang, o).format(n),
    date: (d, o = { day: 'numeric', month: 'long' }) => new Intl.DateTimeFormat(lang, o).format(new Date(d)),
    ago(d) {
      const s = (new Date(d).getTime() - Date.now()) / 1000
      const rt = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
      for (const [u, n] of [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]])
        if (Math.abs(s) >= n) return rt.format(Math.round(s / n), u)
      return rt.format(Math.round(s), 'second')
    },
  }

  window.page = { store, copy, choice, compare, reveal, fmt, reduced }
})()
