// The one moment weevboss's thread says its engine changed (2026-12-07): Claude at its limit, Codex carries on
// (or Claude is back, or the person moved weevboss in its picker). No « switching… », no status line, no notice: above
// the first reply of the new engine, a short flat line draws itself and the engine's name fades in, in the meta ink.
// Then it stays as a quiet marker, and the replies just go on. Never on every reply; nothing to tap, so no link colour.
import { motion } from 'motion/react'
import type { Tool } from '../../shared/api.ts'
import { ENGINE_NAME } from '../../shared/engines.ts'

export { handovers } from '../../shared/engines.ts'

export function EngineHandover({ tool }: { tool: Tool }) {
  return (
    <div className="engine-handover" aria-label={ENGINE_NAME[tool]}>
      <motion.span className="eh-line" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }} />
      <motion.span className="eh-name" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.4, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
        {ENGINE_NAME[tool]}
      </motion.span>
    </div>
  )
}
