// A person's running sites, opened inside the app (server/site-proxy.ts, next/src/sites.tsx): GET /api/web/sites.

export interface RunningSite {
  /** The software's id (« <machine>:<key> », server/softwares.ts). */
  id: string
  name: string
  machine: string
  port: number
  /** The project it belongs to, when one of its repos is a project's. */
  projectId?: string
  /** Its address in the app (« /?__wv=… »): a key for this site alone, good for 12 to 24 hours. */
  open: string
  /** Its real public address (https), when the project has one (server/softwares.ts): what a tap on it opens. */
  url?: string
}

export interface RunningSites {
  sites: RunningSite[]
}

/** A site as the machine that runs it reports it (GET /api/web/sites?local=1), before the main machine maps it. */
export interface LocalSite {
  id: string
  name: string
  machine: string
  port: number
  repo: string
  repos: string[]
  /** Its real public address, when it has one. */
  url?: string
}
