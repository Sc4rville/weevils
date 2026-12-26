// Access only. Refreshing a copied subscription can log out its owner.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'

export function subscriptions(read = p => JSON.parse(readFileSync(homedir() + '/' + p))) {
  const { accessToken, expiresAt, scopes, subscriptionType } = read('.claude/.credentials.json').claudeAiOauth
  const { auth_mode, tokens, last_refresh } = read('.codex/auth.json')
  const { access_token, id_token, account_id } = tokens
  const minimum = Date.now() + 15 * 60_000
  if (!accessToken || !(expiresAt > minimum) || !subscriptionType) throw Error('Claude subscription unavailable')
  if (auth_mode !== 'chatgpt' || !id_token || !account_id ||
      !(JSON.parse(Buffer.from(access_token.split('.')[1], 'base64url')).exp * 1000 > minimum))
    throw Error('ChatGPT subscription unavailable')
  return {
    claude: { claudeAiOauth: { accessToken, expiresAt, scopes, subscriptionType } },
    codex: { auth_mode, tokens: { access_token, id_token, account_id, refresh_token: '' }, last_refresh },
  }
}
