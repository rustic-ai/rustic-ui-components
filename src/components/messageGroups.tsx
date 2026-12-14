import type { ReactNode } from 'react'

import type { Message } from './types'

/** A message as a message list holds it: the message and its updates, in the order they arrived. */
export interface MessageEntry {
  /** The key the list holds the message under: the id of its first part. */
  key: string
  /** The message and its updates. */
  messages: Message[]
}

/** Messages a page shows together, for example a fold. */
export interface MessageGroup {
  /** A stable key for the group. */
  key: string
  /** The keys of the messages the group holds, in the order they are shown. */
  messageKeys: string[]
}

/** One item of a message list: a message key, shown on its own, or a group. */
export type MessageListItem = string | MessageGroup

export interface MessageGroupingProps {
  /** Orders the list and groups its messages. Given every message, in the order they arrived, it returns the list's items in the order they are shown: a message key shows that message on its own; a group is shown by `renderGroup`. A message it leaves out is shown on its own at the end. Without it, every message is shown on its own, in the order it arrived. */
  groupMessages?: (entries: MessageEntry[]) => MessageListItem[]
  /** Shows a group, given its messages already rendered, in order. Without it, a group's messages are shown one after another. */
  renderGroup?: (
    group: MessageGroup,
    renderedMessages: ReactNode[]
  ) => ReactNode
}

/** The list's items, in the order they are shown, each message in exactly one item. */
export function getListItems(
  chatMessages: { [key: string]: Message[] },
  groupMessages?: MessageGroupingProps['groupMessages']
): MessageListItem[] {
  const keys = Object.keys(chatMessages)
  if (!groupMessages) {
    return keys
  }
  const placed = new Set<string>()
  const items: MessageListItem[] = []
  const claim = (key: string) => {
    if (key in chatMessages && !placed.has(key)) {
      placed.add(key)
      return true
    }
    return false
  }
  groupMessages(
    keys.map((key) => ({ key, messages: chatMessages[key] }))
  ).forEach((item) => {
    if (typeof item === 'string') {
      if (claim(item)) {
        items.push(item)
      }
    } else {
      const messageKeys = item.messageKeys.filter(claim)
      if (messageKeys.length > 0) {
        items.push({ ...item, messageKeys })
      }
    }
  })
  keys.filter(claim).forEach((key) => items.push(key))
  return items
}

/** The key React and the anchor know an item by. */
export function getItemKey(item: MessageListItem) {
  return typeof item === 'string' ? item : item.key
}
