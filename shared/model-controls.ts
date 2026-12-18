export interface AvailableModel {
 id: string
 label: string
 efforts: string[]
 defaultEffort?: string
}
/** Confirmed thread configuration, not telemetry of a turn already in progress. */
export interface ModelControls {
 threadId: string
 tool: 'codex' | 'claude'
 models: AvailableModel[]
 selected: { model?: string; effort?: string }
 active: boolean
 appliesTo: 'next-turn'
 /** weevboss only: explicit manual settings take precedence until adaptive reasoning is chosen. */
 reasoningMode?: 'adaptive' | 'manual'
 /** Why there is nothing to pick here, in a plain sentence: shown instead of the rows, never a « Try again ». */
 note?: string
}
export interface ModelSelection { model: string; effort: string; reasoningMode?: 'adaptive' | 'manual'; /** weevboss future settings only; never changes the active engine. */ engine?: 'claude' | 'codex' }
export const isModelControl = (text: string) => /^\/(?:model|effort)\s*$/i.test(text.trim())
