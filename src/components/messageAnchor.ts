import { type RefObject, useEffect, useRef } from 'react'

/** Props a message list takes to tell where the reader is, and to return them there. */
export interface MessageAnchorProps {
  /** Called with the id of the message at the top of the visible area when the list is scrolled. A page can keep it, and pass it back as `initialAnchorMessageId` when the user returns. */
  onTopMessageChange?: (messageId: string) => void
  /** Once the messages have loaded, scroll so this message is at the top of the visible area instead of scrolling to the bottom. If the message is not in the list, the list scrolls to the bottom as usual. */
  initialAnchorMessageId?: string
}

/** A message that starts above the view counts as the top one when it fills this share of the view. */
const longMessageShare = 0.5

// By class, not data-cy: the production build strips data-cy attributes. A group counts as one item, known by its key.
function messageElements(container: HTMLElement) {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      ':scope > .rustic-message-canvas, :scope > .rustic-message-group'
    )
  )
}

/**
 The id of the message at the top of the container: the first that starts in view, unless one that starts above the
 top fills at least half the view (a long message being read). A sliver of the previous message does not count.
*/
export function topVisibleMessageId(container: HTMLElement) {
  const { top, height } = container.getBoundingClientRect()
  const messages = messageElements(container)
  const straddling = messages.find((element) => {
    const box = element.getBoundingClientRect()
    return box.top < top && box.bottom > top
  })
  if (straddling) {
    const visible = straddling.getBoundingClientRect().bottom - top
    if (visible >= height * longMessageShare) {
      return straddling.id || undefined
    }
  }
  const first = messages.find(
    (element) => element.getBoundingClientRect().top >= top - 1
  )
  return (first ?? straddling)?.id || undefined
}

/** Scrolls the container so the message is at its top. Returns false when the message is not in the list. */
export function scrollToMessage(container: HTMLElement, messageId: string) {
  const element = messageElements(container).find(
    (candidate) => candidate.id === messageId
  )
  if (!element) {
    return false
  }
  container.scrollTop +=
    element.getBoundingClientRect().top - container.getBoundingClientRect().top
  return true
}

/**
 Tracks the message at the top of the visible area, and applies an initial anchor once the messages have loaded.
 `isLoaded` says the list holds its messages; `scrollToBottom` is the list's usual initial scroll. While the anchor
 is pending or once it has been applied, `holdsInitialScroll()` is true and the list must not make its own initial
 scroll to the bottom.
*/
export function useMessageAnchor(
  containerRef: RefObject<HTMLDivElement | null>,
  props: MessageAnchorProps,
  isLoaded: boolean,
  scrollToBottom: () => void
) {
  const pending = useRef(!!props.initialAnchorMessageId)
  const applied = useRef(false)
  const onTopMessageChange = useRef(props.onTopMessageChange)
  onTopMessageChange.current = props.onTopMessageChange

  useEffect(() => {
    const container = containerRef.current
    if (!pending.current || !isLoaded || !container) {
      return
    }
    pending.current = false
    applied.current = scrollToMessage(container, props.initialAnchorMessageId!)
    if (!applied.current) {
      scrollToBottom()
    }
  }, [isLoaded])

  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }
    function reportTop() {
      const id = container && topVisibleMessageId(container)
      if (id && onTopMessageChange.current) {
        onTopMessageChange.current(id)
      }
    }
    container.addEventListener('scroll', reportTop)
    return () => container.removeEventListener('scroll', reportTop)
    // The container may render only once the messages have loaded.
  }, [isLoaded])

  return { holdsInitialScroll: () => pending.current || applied.current }
}
