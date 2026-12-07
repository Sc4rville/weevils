// The person's own layer, shared by the server (server/custom-layer.ts, server/weevbook/vault-custom.ts) and the apps
// (src/custom-layer.ts): docs/updates.md, « The person's own layer ».

/** A theme of the person's own: « my- » and the shape of any theme id (server/theme-pref.ts isThemeId), so it never
 *  takes the place of one of weevils' own themes. */
export const OWN_THEME = /^my-[a-z0-9][a-z0-9-]{0,20}$/
export const isOwnTheme = (v: unknown): v is `my-${string}` => typeof v === 'string' && OWN_THEME.test(v)
/** A file's size cap in the layer (bytes). */
export const LAYER_MAX_BYTES = 64 * 1024

export interface OwnThemeInfo { id: string; name: string; color?: string }
/** What the snapshot carries of the layer (Snapshot.config.custom): every device reloads it when `rev` changes. */
export interface CustomConfig { rev: string; themes: OwnThemeInfo[]; style: boolean }
