import type { SearchActivity } from '../shared/api.ts'
import { redactToolText, literalCalls } from './codex-command-details.ts'

/** Only recorded, named search tools. Never infer a query from prose or execute wrapper code. */
export function searchQueries(name: string, input: unknown): string[] {
  const obj = input && typeof input === 'object' ? input as Record<string, any> : {}
  const leaf = name.split('.').at(-1) ?? name
  let raw: unknown[] = []
  if (leaf === 'exec') return literalCalls(input).flatMap(c => searchQueries(c.name, c.input))
  if (['WebSearch', 'Grep', 'Glob'].includes(leaf)) raw = [obj.query ?? obj.pattern]
  else if (['web_search_call', 'web_search'].includes(leaf)) raw = obj.queries ?? [obj.query]
  else if (['web__run', 'web.run', 'run'].includes(leaf)) raw = [...(Array.isArray(obj.search_query) ? obj.search_query : []), ...(Array.isArray(obj.image_query) ? obj.image_query : [])].map(x => x?.q)
  return [...new Set(raw.filter((q): q is string => typeof q === 'string' && !!q.trim()).map(q => redactToolText(q, Infinity).replace(/([#?&](?:k|code|access_code)=)[^\s&#]+/gi, '$1[redacted]').replace(/\s+/g, ' ').trim().slice(0, 300)))].slice(0, 4)
}

export function currentSearch(t: { id: string; tool: SearchActivity['engine']; phase: string; searches?: SearchActivity[] } | undefined, working: boolean): SearchActivity | undefined {
  return working && t?.phase === 'working' ? t.searches?.at(-1) : undefined
}
