import './messageSpace.css'

import Chip from '@mui/material/Chip'
import Box from '@mui/system/Box'
import { type Ref, useEffect, useRef, useState } from 'react'

import ElementRenderer from '../elementRenderer/elementRenderer'
import { getCombinedMessages, isReplyMessage } from '../helper'
import Icon from '../icon/icon'
import { type MessageAnchorProps, useMessageAnchor } from '../messageAnchor'
import MessageCanvas, {
  type MessageContainerProps,
} from '../messageCanvas/messageCanvas'
import {
  getItemKey,
  getListItems,
  type MessageGroupingProps,
} from '../messageGroups'
import type { ComponentMap, Message, Sender, WebSocketClient } from '../types'

export interface MessageSpaceProps
  extends MessageContainerProps, MessageAnchorProps, MessageGroupingProps {
  /** WebSocket connection to send and receive messages to and from a backend. This can be useful for component interactions, for example, to send filter conditions, user location, etc. */
  ws: WebSocketClient
  /** Current user. This can be useful for component interactions, where current user id may be required. */
  sender: Sender
  /** A component map contains message formats as keys and their corresponding React components as values. */
  supportedElements: ComponentMap
  /** Messages received before the component was mounted. These messages are rendered along with new messages received from the websocket. */
  receivedMessages?: Message[]
  /** Accessible label for the scroll down button. Default value is 'Scroll down'. */
  scrollDownLabel?: string
  /** Text shown on the scroll down button when messages arrive while the user is scrolled up. Default value is 'New messages'. */
  newMessagesLabel?: string
  /** If true, disables auto-scroll functionality */
  disableAutoScroll?: boolean
  /** If true, disables the scroll down button */
  disableScrollButton?: boolean
}

function usePrevious(value: number) {
  const ref = useRef<number>(0)
  useEffect(() => {
    ref.current = value
  })
  return ref.current
}

/**
 The `MessageSpace` component uses `MessageCanvas` and `ElementRenderer` to render a list of messages. It serves as a
 container for individual message items, each encapsulated within a `MessageCanvas` for consistent styling and layout.
 It can receive and process messages to dynamically update the displayed content.

 The `MessageSpace` component can combine update messages with the original message and render them as a single message.
 For this to work, the `updateId` of the update message must match the `updateId` of the original message, and the
 format of such messages should be prefixed with `update`.
 The messages other than the first, which have the updated data must also specify the updateType - append or replace.

 For example, if the format for plain text messages is configured as `TextFormat` in supportedElements, then for
 streaming text messages, the format to set would be `updateTextFormat`.

 Not all components support updates. Currently, only Text, MarkedMarkdown and VegaLiteViz support it.
 We are working to add support for others and welcome contributions.

 Note: For more information about the `getActionsComponent` and `getProfileComponent` fields, refer to the
 [MessageCanvas' docs](https://rustic-ai.github.io/rustic-ui-components/?path=/docs/rustic-ui-message-canvas-message-canvas--docs).
*/

export default function MessageSpace({
  scrollDownLabel = 'Scroll down',
  newMessagesLabel = 'New messages',
  disableAutoScroll = false,
  disableScrollButton = false,
  ...props
}: MessageSpaceProps) {
  const scrollEndRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const timeoutRef = useRef<NodeJS.Timeout>(undefined)

  //set default value as true to avoid showing scroll down button when there's no message in the message space
  const [isScrolledToBottom, setIsScrolledToBottom] = useState(true)
  const [isScrollButtonHidden, setIsScrollButtonHidden] =
    useState(!disableAutoScroll)
  const [areVideosLoaded, setAreVideosLoaded] = useState(false)
  // Messages that arrived below the visible area while the user was scrolled up.
  const [hasUnseenMessages, setHasUnseenMessages] = useState(false)
  // The button stays out of the way while the user is scrolling.
  const [isScrolling, setIsScrolling] = useState(false)
  const scrollingTimeoutRef = useRef<NodeJS.Timeout>(undefined)
  const [chatMessages, setChatMessages] = useState<{
    [messageId: string]: Message[]
  }>({})

  const listItems = getListItems(chatMessages, props.groupMessages)
  // Items, not messages: a message that joins a group is not new to the reader, and does not scroll the list.
  const currentMessagesLength = listItems.length
  const previousMessagesLength = usePrevious(currentMessagesLength)
  const { holdsInitialScroll } = useMessageAnchor(
    containerRef,
    props,
    currentMessagesLength > 0,
    () => scrollDown()
  )
  const hideScrollButtonDuration = 2000
  const scrollSettleDuration = 600

  function hideScrollButton() {
    setIsScrollButtonHidden(true)
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
    }
    timeoutRef.current = setTimeout(() => {
      setIsScrollButtonHidden(false)
    }, hideScrollButtonDuration)
  }

  function getVideoStatus() {
    const videos = containerRef.current?.querySelectorAll('video')
    if (!videos || videos.length === 0) {
      return true
    }
    return Array.from(videos).every((video) => video.readyState >= 1)
  }

  function checkIntersection() {
    const container = containerRef.current
    const lastMessage = scrollEndRef.current
    if (container && lastMessage) {
      const containerBottom = container.getBoundingClientRect().bottom
      const targetBottom = lastMessage.getBoundingClientRect().bottom
      //targetBottom is slightly larger than containerBottom when it's scrolled to bottom. But the difference is always less than 1.
      const bottomDistanceTolerance = 1
      const atBottom = targetBottom - bottomDistanceTolerance <= containerBottom
      setIsScrolledToBottom(atBottom)
      if (atBottom) {
        setHasUnseenMessages(false)
      }
    }
  }

  useEffect(
    () => () => {
      if (scrollingTimeoutRef.current) {
        clearTimeout(scrollingTimeoutRef.current)
      }
    },
    []
  )

  function handleScroll() {
    checkIntersection()
    setIsScrolling(true)
    if (scrollingTimeoutRef.current) {
      clearTimeout(scrollingTimeoutRef.current)
    }
    scrollingTimeoutRef.current = setTimeout(
      () => setIsScrolling(false),
      scrollSettleDuration
    )
  }

  useEffect(() => {
    const container = containerRef.current

    if (container && (!disableScrollButton || !disableAutoScroll)) {
      checkIntersection()

      container.addEventListener('scroll', handleScroll)
      window.addEventListener('resize', checkIntersection)

      return () => {
        container.removeEventListener('scroll', handleScroll)
        window.removeEventListener('resize', checkIntersection)
      }
    }
  }, [disableScrollButton, isScrolledToBottom])

  function scrollDown() {
    if (getVideoStatus()) {
      const container = containerRef.current
      setAreVideosLoaded(true)
      if (container) {
        // Use setTimeout to delay smooth scrolling so that it can scroll to bottom
        setTimeout(() => {
          hideScrollButton()
          container.scrollTop = container.scrollHeight
        }, 0)
      }
    } else {
      setTimeout(scrollDown, 1)
    }
  }

  useEffect(() => {
    if (!disableAutoScroll && !holdsInitialScroll()) {
      scrollDown()
    }
  }, [areVideosLoaded, disableAutoScroll])

  useEffect(() => {
    const hasNewMessage =
      previousMessagesLength !== 0 &&
      currentMessagesLength > previousMessagesLength

    if (isScrolledToBottom && hasNewMessage && !disableAutoScroll) {
      hideScrollButton()
      scrollDown()
    } else if (!isScrolledToBottom && hasNewMessage) {
      setHasUnseenMessages(true)
    }
  }, [isScrolledToBottom, currentMessagesLength, disableAutoScroll])

  useEffect(() => {
    let messageDict: { [messageId: string]: Message[] } = {}

    props.receivedMessages?.forEach((message) => {
      const newMessageDict = getCombinedMessages(messageDict, message)
      messageDict = newMessageDict
    })

    setChatMessages(messageDict)
  }, [props.receivedMessages?.length])

  function handleIncomingMessage(message: Message) {
    setChatMessages((prevMessages) =>
      getCombinedMessages(prevMessages, message)
    )
  }

  useEffect(() => {
    if (props.ws.onReceive) {
      props.ws.onReceive(handleIncomingMessage)
    }
  }, [])

  // From the last message shown on its own, so a message that joins a group after them leaves the prompts in place.
  function renderBottomPrompts() {
    const lastKey = listItems.findLast((item) => typeof item === 'string')
    const lastEntry = lastKey ? chatMessages[lastKey] : []
    const lastMessage = lastEntry[lastEntry.length - 1]
    if (
      lastMessage?.format.toLowerCase().startsWith('prompts') &&
      lastMessage?.data?.position !== 'inConversation'
    ) {
      return (
        <ElementRenderer
          ws={props.ws}
          sender={props.sender}
          messages={[lastMessage]}
          supportedElements={props.supportedElements}
        />
      )
    }
    return null
  }

  function renderMessage(key: string, ref: Ref<HTMLDivElement> | null) {
    const messages = chatMessages[key]
    const latestMessage = messages[messages.length - 1]
    // The card is headed by the group's first message. A reply, if the group holds one, is named in the footer.
    const firstMessage = messages[0]
    const lastReply = messages.findLast(isReplyMessage)
    const inReplyTo = lastReply && {
      inReplyTo: firstMessage,
    }
    if (!latestMessage.format.toLowerCase().startsWith('prompts')) {
      return (
        <MessageCanvas
          key={key}
          message={lastReply ?? firstMessage}
          {...inReplyTo}
          getActionsComponent={props.getActionsComponent}
          getProfileComponent={props.getProfileComponent}
          ref={ref}
        >
          <ElementRenderer
            ws={props.ws}
            sender={props.sender}
            messages={messages}
            supportedElements={props.supportedElements}
          />
        </MessageCanvas>
      )
    } else if (latestMessage.data?.position === 'inConversation') {
      return (
        <div key={key} ref={ref}>
          <ElementRenderer
            ws={props.ws}
            sender={props.sender}
            messages={messages}
            supportedElements={props.supportedElements}
          />
        </div>
      )
    }
    return null
  }

  return (
    <Box className="rustic-message-space" data-cy="message-space">
      <Box
        ref={containerRef}
        className="rustic-message-container"
        data-cy="message-container"
      >
        {listItems.map((item, index) => {
          const ref = index === currentMessagesLength - 1 ? scrollEndRef : null
          if (typeof item === 'string') {
            return renderMessage(item, ref)
          }
          const renderedMessages = item.messageKeys.map((key) =>
            renderMessage(key, null)
          )
          return (
            <div
              key={getItemKey(item)}
              id={item.key}
              className="rustic-message-group"
              ref={ref}
            >
              {props.renderGroup
                ? props.renderGroup(item, renderedMessages)
                : renderedMessages}
            </div>
          )
        })}
        {!isScrolledToBottom &&
          !isScrollButtonHidden &&
          !isScrolling &&
          !disableScrollButton && (
            <Chip
              data-cy="scroll-down-button"
              color="secondary"
              className={`rustic-scroll-down-button${
                hasUnseenMessages ? '' : ' rustic-scroll-down-button-compact'
              }`}
              size="medium"
              onClick={scrollDown}
              aria-label={hasUnseenMessages ? undefined : scrollDownLabel}
              title={hasUnseenMessages ? undefined : scrollDownLabel}
              label={
                hasUnseenMessages ? (
                  <>
                    {newMessagesLabel}
                    <Icon name="arrow_downward" />
                  </>
                ) : (
                  <Icon name="arrow_downward" />
                )
              }
            />
          )}
      </Box>
      {renderBottomPrompts()}
    </Box>
  )
}
