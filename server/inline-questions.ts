// Conservative automatic routing. Any action-shaped or uncertain utterance stays with the main owner.
export function inlineQuestion(text: string): boolean {
  const q = text.normalize('NFKC').replace(/[’‘]/g, "'").trim().toLowerCase()
  if (!q || q.length > 700 || /[\n;⟦⟧]|\[from:|https?:|```/.test(q)) return false
  if (/\b(?:please|should|could|would|won.t|don.t|ne .* pas|fais|faire|dois|can you|could you|would you|will you|should we|shall we|let.?s|do it|go ahead|stop|cancel|instead|actually|correction|approve|approved|yes|no|clean|save|move|rename|download|upload|connect|disconnect|rotate|sign in|log in|answer|respond|authorize|allow|must|never|only|uniquement|seulement|réponds|applique|ajoute|crée|écris|mets|vérifie|apply|patch|create|build|add|set|start|write|update|enable|disable|open|check|test|review|analyse|analyze|explain|tell|show|give|help|make|change|edit|fix|implement|install|deploy|publish|send|delete|remove|restart|commit|push|merge|run|execute|use|switch|continue|remember|peux.tu|pourrais.tu|tu peux|on peut|vas.y|arrête|annule|plutôt|corrige|modifie|installe|déploie|publie|envoie|supprime|relance|utilise|reprends|retiens|oui|non)\b/.test(q)) return false
  if(/\b(?:and|then|also|et|puis|ensuite)\b/.test(q.replace(/^(?:and|but|et|mais)\s+/,''))||/\b(?:with|avec) (?:claude|codex)\b/.test(q))return false
  return /^(?:(?:and|but|et|mais)\s+)?(?:what (?:is|are|does|do|did|was|were|happens|about)|what's|what do you mean|c quoi|c koi|why (?:is|are|does|do|did|was|were)|why[ ?]*$|how (?:does|do|did|is|are|many|much|long)|where (?:is|are|does|do)|when (?:is|are|does|do)|which (?:one|of)|who (?:is|are)|is (?:it|this|that|there)|are (?:they|these|those|there)|c'est quoi|ça veut dire quoi|qu.est.ce que|pourquoi|comment (?:ça|cela|fonctionne)|où (?:en est|en sont|est|sont)|combien|quelle? est|quelles? sont|est.ce que)/.test(q)
}

/** An unambiguous short follow-up attaches only to the latest inline exchange. */
export function inlineFollowup(text: string): boolean {
  if(/\b(?:and|then|also|et|puis|ensuite)\b/.test(q.replace(/^(?:and|but|et|mais)\s+/,''))||/\b(?:with|avec) (?:claude|codex)\b/.test(q))return false
  return /^(?:and |but |et |mais )?(?:why|why is that|what does that mean|how so|what about that|pourquoi|pourquoi ça|ça veut dire quoi|comment ça)[ ?.!]*$/i.test(text.trim())
}
