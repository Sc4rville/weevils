// Conservative automatic routing. Any action-shaped or uncertain utterance stays with the main owner.
export function inlineQuestion(text: string): boolean {
  const q = text.normalize('NFKC').replace(/[’‘]/g, "'").trim().toLowerCase()
  if (!q || q.length > 700 || /[\n;⟦⟧]|\[from:|https?:|```/.test(q)) return false
  // An action word used as a clear noun is still a question ("what is a commit", "why is the build slow").
  // Mask only that grammatical use; an appended imperative remains visible to the rejection rules.
  const intent=q.replace(/\b(a|an|the|this|that|my|your|our|le|la|les|un|une|ce|cette) (?:commit|build|test|review|deploy|patch|merge|update|change|clone|copy|release)\b(?=\s*(?:$|[?.!]|(?:in|of|for|from|on|with|without|about|is|are|was|were|does|do|did|works?|fails?|slow|fast|different|taking|running|broken|case|command|en|de|du|est|fonctionne)\b))/g,'$1 concept')
  if (/\b(?:pause|resume|hold|halt|abort|undo|revert|restore|discard|post|notify|email|message|launch|prepare|schedule|replace|adjust|modify|rebuild|rebase|clone|copy|translate|wait|grant|accept|reject|deny|drop|abandon|suspend|attends|stoppe|abandonne|lance|prépare|planifie|remplace|rétablis|copie|traduis|retire|accepte|refuse|révoque|please|should|could|would|won.t|don.t|ne .* pas|fais|faire|dois|can you|could you|would you|will you|should we|shall we|let.?s|do it|go ahead|stop|cancel|instead|actually|correction|approve|approved|yes|no|clean|save|move|rename|download|upload|connect|disconnect|rotate|sign in|log in|answer|respond|authorize|allow|must|never|only|uniquement|seulement|réponds|applique|ajoute|crée|écris|mets|vérifie|apply|patch|create|build|add|set|start|write|update|enable|disable|open|check|test|review|analyse|analyze|explain|tell|show|give|help|make|change|edit|fix|implement|install|deploy|publish|send|delete|remove|restart|commit|push|merge|run|execute|use|switch|continue|remember|peux.tu|pourrais.tu|tu peux|on peut|vas.y|arrête|annule|plutôt|corrige|modifie|installe|déploie|publie|envoie|supprime|relance|utilise|reprends|retiens|oui|non)\b/.test(intent)) return false
  if(/\b(?:and|then|also|et|puis|ensuite)\b/.test(q.replace(/^(?:and|but|et|mais)\s+/,''))||/\b(?:with|avec) (?:claude|codex)\b/.test(q))return false
  return /^(?:(?:and|but|et|mais)\s+)?(?:what (?:is|are|does|do|did|was|were|happens|about)|what's|what do you mean|c quoi|c koi|why (?:is|are|does|do|did|was|were)|why[ ?]*$|how (?:does|do|did|is|are|many|much|long)|where (?:is|are|does|do)|when (?:is|are|does|do)|which (?:one|of)|who (?:is|are)|is (?:it|this|that|there|the|my|our|a|an)\b|are (?:they|these|those|there|the|my|our)\b|c'est quoi|ça veut dire quoi|qu.est.ce que|pourquoi|comment (?:ça|cela|fonctionne)|où (?:en est|en sont|est|sont)|combien|quelle? est|quelles? sont|est.ce que)/.test(q)
}

/** An unambiguous short follow-up attaches only to the latest inline exchange. */
export function inlineFollowup(text: string): boolean {
  return /^(?:and |but |et |mais )?(?:why|why is that|what does that mean|how so|what about that|pourquoi|pourquoi ça|ça veut dire quoi|comment ça)[ ?.!]*$/i.test(text.trim())
}
