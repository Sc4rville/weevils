// The French words of a secret, for the catalogs of both sides (server/i18n/setup.ts, src/i18n/setup.ts).
import { secretBrand } from './setup.ts'

/** Les mots français d'un secret : le nom (clé, jeton, secret), et s'il est masculin (accords, le/la, ton/ta). */
export const secretFr = (name: string): { brand: string; w: string; m: boolean } => {
  const { brand, noun } = secretBrand(name)
  return { brand, w: noun === 'key' ? 'clé' : noun === 'token' ? 'jeton' : 'secret', m: noun !== 'key' }
}
