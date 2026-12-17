// The lens of weevboss's reply suggestions, picked from the bulb left of the box's « + » (server/reply-suggestions.ts,
// src/ui/suggest-lens.tsx): auto (a cofounder's next moves), entrepreneur (the business side), learner (understanding
// what is built), off (none). In the order the menu shows them.
export type SuggestMode = 'off' | 'auto' | 'entrepreneur' | 'learner'
export const SUGGEST_MODES: readonly SuggestMode[] = ['auto', 'entrepreneur', 'learner', 'off']
