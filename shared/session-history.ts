import type { Message, SessionDetail } from './api.ts'

/** Reopening a thread can restore its history, never a live queue or its controls. */
export function historyOnly({ session, messages }: SessionDetail): SessionDetail {
  return { session, messages }
}

/** A verified author or receipt may arrive after the text, without a new last message. */
export function inputSignature(messages: Message[]) {
  return JSON.stringify(messages.filter(m => m.role === 'user' || m.role === 'orchestrator')
    .map(m => [m.id, m.role, m.author, m.sourceThreadId, m.coordination, m.deliveryId]))
}
