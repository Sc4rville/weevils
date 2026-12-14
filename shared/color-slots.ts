// Which colour slot a project wears (--p0…--p15, src/styles.css): one rule for the app, which paints the bands, and for
// the server, which draws a post's cover in its project's hue (server/foryou-covers.ts).

/** Les 16 teintes --p0…--p15 sont rangées par teinte : deux emplacements voisins se ressemblent, deux emplacements à ≥ 2 d'écart non. */
const SLOTS = 16
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

/**
 * Couleur stable par projet (tirée de son id, sur la liste triée : l'ordre d'affichage ne change rien).
 * Jusqu'à 8 projets, les emplacements utilisés sont espacés d'au moins 2 (45° de teinte, 90° jusqu'à 4 projets) : deux projets
 * quelconques, donc deux bandes voisines quel que soit l'ordre, n'ont jamais la même teinte ni une teinte proche. Au-delà, toutes
 * différentes tant qu'il y en a au plus 16.
 */
export function colorSlots(ids: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  const sorted = [...ids].sort()
  // Le plus grand pas (jusqu'à 4 emplacements = 90° de teinte) qui laisse assez d'emplacements pour tous les projets.
  let stride = 4
  while (stride > 1 && Math.floor(SLOTS / stride) < sorted.length) stride--
  const n = Math.floor(SLOTS / stride)
  const taken = new Set<number>()
  let last = -1
  for (const id of sorted) {
    let k = hash(id) % n
    if (taken.size < n) while (taken.has(k)) k = (k + 1) % n
    taken.add(k)
    last = k * stride
    out[id] = `p${last}`
  }
  out.__foot = `p${(last + 5) % SLOTS}`
  return out
}

/** The hue of each slot: --pN is oklch(L C SLOT_HUES[N]) in every theme (src/styles.css). */
export const SLOT_HUES = [5, 27.5, 50, 72.5, 95, 117.5, 140, 162.5, 185, 207.5, 230, 252.5, 275, 297.5, 320, 342.5] as const

/** The hue of a slot name (« p7 »), or undefined for a name that is not a project slot. */
export function slotHue(slot: string | undefined): number | undefined {
  const m = /^p(\d{1,2})$/.exec(slot ?? '')
  return m && Number(m[1]) < SLOTS ? SLOT_HUES[Number(m[1])] : undefined
}
