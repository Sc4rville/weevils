// Access only. Refreshing a copied subscription can log out its owner.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { parseEnv } from 'node:util'

function setupToken() {
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN) return process.env.CLAUDE_CODE_OAUTH_TOKEN
  try { return parseEnv(readFileSync(homedir() + '/.config/weevils/env', 'utf8')).CLAUDE_CODE_OAUTH_TOKEN }
  catch { return undefined }
}

export function subscriptions(read = p => JSON.parse(readFileSync(homedir() + '/' + p)), token = setupToken()) {
  const { accessToken, expiresAt, scopes, subscriptionType } = token ? {} : read('.claude/.credentials.json').claudeAiOauth
  const { auth_mode, tokens, last_refresh } = read('.codex/auth.json')
  const { access_token, id_token, account_id } = tokens
  const minimum = Date.now() + 15 * 60_000
  if (token ? !/^[A-Za-z0-9._-]+$/.test(token) : !accessToken || !(expiresAt > minimum) || !subscriptionType) throw Error('Claude subscription unavailable')
  if (auth_mode !== 'chatgpt' || !id_token || !account_id ||
      !(JSON.parse(Buffer.from(access_token.split('.')[1], 'base64url')).exp * 1000 > minimum))
    throw Error('ChatGPT subscription unavailable')
  return {
    ...(token ? { token } : { claude: { claudeAiOauth: { accessToken, expiresAt, scopes, subscriptionType } } }),
    codex: { auth_mode, tokens: { access_token, id_token, account_id, refresh_token: '' }, last_refresh },
  }
}
