import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { CalmBoundary } from './ui/calm-boundary'
import { updateIsBusy } from './update-guard'
import { installOutLinks } from './ui/out-link'
import './styles.css'
import './ui/dress.css'
import './ui/worlds.css'
import './ui/y2003/y2003.css'

// Service worker : notifications et mise à jour (aucun cache). À chaque ouverture et à chaque retour au premier plan, on
// revérifie sw.js sans cache HTTP : après un build, le nouveau service worker recharge les pages restées sur l'ancien
// bundle (public/sw.js). Il demande à chaque page son bundle : celui-ci, qui contient ce module.
const BUILD = new URL(import.meta.url).pathname.split('/').pop()
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type !== 'build?') return
    e.ports[0]?.postMessage({ build: BUILD, editing: updateIsBusy(), safeToReload: !updateIsBusy() })
  })
  const check = () =>
    void navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then(async (r) => {
        await r.update()
        // An already-active worker does not activate again on foreground/bfcache restore.
        ;(r.active ?? navigator.serviceWorker.controller)?.postMessage({ type: 'check-build' })
      })
      .catch(() => undefined)
  check()
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
  window.addEventListener('pageshow', check)
}

// Links to other sites open from an iPhone's home-screen app too (ui/out-link.ts).
installOutLinks()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CalmBoundary>
      <App />
    </CalmBoundary>
  </StrictMode>,
)
