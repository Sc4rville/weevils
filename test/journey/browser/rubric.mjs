// The same cause gets one key across roles, viewports and versions. Exposure
// is an explicit assumption about use, never a count of model votes.
export const personas = {
  ceo: 'Busy CEO. Zero patience, nontechnical. Why am I being told this? Why care? Why this much reading? Why can I not act instantly? Focus on decisions, responsibility and wasted attention.',
  clicks: 'Click counter. Audit the measured paths for send, result, session, theme and AI connection. Flag EVERY completed route above two taps and propose the one-tap path. Do not invent counts or confuse scrolling with tapping. State where the measurement starts. Explain extra work beyond taps.',
  design: 'Designer with exacting taste. Find visually ugly or unfinished details, spacing, sizes, colour, alignment, density, clipping and overflow. Pinpoint pixels precisely, include both edges for a misalignment. Inspect desktop as carefully as phone.',
  compare: 'Product comparator. Use benchmarks to put each supplied reference alongside the matching weevils frame. For every reference give one grounded comparison: weevils better, equal or worse, and what specific treatment they use that we lack. Judge only visible UI. No claims about unseen flows or live competitor use. Use the specified phone frame for each comparison.',
  skim: 'Confused newcomer who skims and might leave in seconds. Name the word, jargon, icon, instruction or choice that made you hesitate or quit. Assume no knowledge of coding or AI tools.'
}
export const exposure = {
  // 3 = each request or result, 2 = navigating work, 1 = setup or preferences.
  'composer-discovery':3,'send-control':3,'reply-legibility':3,'reply-actions':3,
  'result-buried':3,'result-content':3,'status-conflict':3,'status-jargon':3,
  'task-link':3,'next-action':3,'too-much-copy':3,'thread-spacing':3,
  'navigation-labels':2,'session-route':2,'session-hierarchy':2,'menu-density':2,
  'small-targets':2,'alignment':2,'contrast':2,'overflow':2,'empty-space':2,
  'theme-route':1,'connection-route':1,'setup-jargon':1,'setup-priority':1,
  'settings-density':1,'initial-guidance':1
}
export const severity = {'would-quit':3, annoying:2, cosmetic:1}
export const groups = {
  start:['welcome','claude','codex','thread','question','reply'],
  work:['task','dispatched','feed','sidebar','settings','session','themes','failure']
}
export const textSafe = s => typeof s === 'string' && s.trim().length >= 5 && s.length <= 240 &&
  !/[\r\n<>@]|https?:|#k=|sk-ant-|sk-proj-|[\w-]{35,}/i.test(s)
export function valid(issue) {
  return issue && Object.hasOwn(exposure,issue.cause) && Object.hasOwn(severity,issue.severity) &&
    textSafe(issue.why) && textSafe(issue.fix) && Array.isArray(issue.box) && issue.box.length===4 &&
    issue.box.every(n=>Number.isInteger(n) && n>=0 && n<=1000) &&
    issue.box[2]-issue.box[0]>=8 && issue.box[3]-issue.box[1]>=8
}
