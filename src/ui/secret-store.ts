// Secrets an older server still sends in clear (shared/secrets.ts): masked by the app itself, as the server's marker,
// their value kept in memory for the copy control only (src/ui/secret.tsx).
import { replaceSecrets } from '../../shared/secrets.ts'

const local = new Map<string, string>()

/** A local id: « l » and a short hash of the value (the same value, the same id). */
function localId(value: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 0x01000193)
  const id = `l${(h >>> 0).toString(36)}${value.length.toString(36)}`
  local.set(id, value)
  return id
}

/** A text with each secret still in clear turned into the server's marker, so it is drawn the same way. */
export const markSecrets = (text: string): string => replaceSecrets(text, (v) => `[[secret:${localId(v)}]]`)

/** The value of a secret this app masked itself, if it is one. */
export const localSecret = (id: string): string | undefined => local.get(id)
