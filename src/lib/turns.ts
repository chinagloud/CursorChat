import type { ParsedMessage } from '../types'

/** 一条用户发言及其后紧随的所有 AI 消息，直到下一条用户 */
export type ConversationTurn =
  | { kind: 'pair'; user: ParsedMessage; assistants: ParsedMessage[] }
  | { kind: 'orphan-assistant'; assistants: ParsedMessage[] }

export function groupIntoTurns(msgs: ParsedMessage[]): ConversationTurn[] {
  const out: ConversationTurn[] = []
  let i = 0
  while (i < msgs.length) {
    const m = msgs[i]
    if (!m) break
    if (m.role === 'user') {
      const user = m
      i++
      const assistants: ParsedMessage[] = []
      while (i < msgs.length && msgs[i].role === 'assistant') {
        assistants.push(msgs[i])
        i++
      }
      out.push({ kind: 'pair', user, assistants })
      continue
    }
    if (m.role === 'assistant') {
      const assistants: ParsedMessage[] = []
      while (i < msgs.length && msgs[i].role === 'assistant') {
        assistants.push(msgs[i])
        i++
      }
      out.push({ kind: 'orphan-assistant', assistants })
      continue
    }
    i++
  }
  return out
}

export function turnAiExpandedKey(turn: ConversationTurn): string {
  if (turn.kind === 'pair') return `u-${turn.user.index}`
  const first = turn.assistants[0]
  return `o-${first?.index ?? 0}`
}
