// Links that leave weevils for another site, in an iPhone's home-screen app (2026-12-14, « wtf pk les liens click
// pas »): a link written with target="_blank" asks for a new window, and an iOS home-screen web app has none to give,
// so the tap did nothing (the click came, the page never opened). What iOS does open is the same link followed in
// place: a site outside the app's own address opens in Safari's sheet over the app, « Done » brings the app back
// (Apple: « links outside the scope open in Safari View Controller »). So there, and only there, a tap on such a
// link drops its target just before the browser follows it; window.open is replaced the same way. A browser tab, a
// computer's installed app and Android keep their new tab.

type Nav = Pick<Navigator, 'userAgent' | 'maxTouchPoints'> & { standalone?: boolean }

/** An iPhone or iPad running weevils from its home screen (navigator.standalone is Apple's alone). */
export function iosHomeScreen(w: { navigator: Nav; matchMedia?: (q: string) => MediaQueryList } = window): boolean {
  const n = w.navigator
  if (n.standalone === true) return true
  const apple = /iPhone|iPad|iPod/.test(n.userAgent) || (/Macintosh/.test(n.userAgent) && n.maxTouchPoints > 1)
  return apple && !!w.matchMedia?.('(display-mode: standalone)').matches
}

/** A link to another site (not this weevils' own address), the kind iOS opens in its sheet. */
export function leavesApp(href: string, here: string = location.href): boolean {
  try {
    const u = new URL(href, here)
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.origin !== new URL(here).origin
  } catch {
    return false
  }
}

/** Open another site from a tap's own handler: a new tab where there are tabs, Safari's sheet in an iPhone's app. */
export function openOut(url: string, features = 'noopener'): void {
  if (!iosHomeScreen() || !leavesApp(url)) return void window.open(url, '_blank', features)
  const a = document.createElement('a')
  a.href = url
  a.rel = features.split(',').map((x) => x.trim()).join(' ')
  a.style.display = 'none'
  document.body.append(a)
  a.click()
  a.remove()
}

const watched = new WeakSet<Window>()
/** Once, at the app's start: every link out (messages, For you, pages, sites) opens on an iPhone's home screen too. */
export function installOutLinks(w: Window = window): () => void {
  if (watched.has(w) || !iosHomeScreen(w)) return () => undefined
  watched.add(w)
  // Capture, so it runs before any handler that stops the click on its way up (messages' links do).
  const tap = (e: MouseEvent) => {
    const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href][target]')
    if (!a || a.target.toLowerCase() !== '_blank' || a.hasAttribute('download')) return
    if (leavesApp(a.href, w.location.href)) a.removeAttribute('target')
  }
  w.addEventListener('click', tap, true)
  return () => {
    w.removeEventListener('click', tap, true)
    watched.delete(w)
  }
}
