import './messageArchive.css'

import Alert from '@mui/material/Alert'
import Chip from '@mui/material/Chip'
import CircularProgress from '@mui/material/CircularProgress'
import Box from '@mui/system/Box'
import { type ReactNode, type Ref, useEffect, useRef, useState } from 'react'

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
import type { ComponentMap, Message } from '../types'

export interface MessageArchiveProps
  extends MessageContainerProps, MessageAnchorProps, MessageGroupingProps {
  /** A component map contains message formats as keys and their corresponding React components as values. */
  supportedElements: ComponentMap
  /** A function that can be used to get the historic messages */
  getHistoricMessages: () => Promise<Message[]>
  /** Accessible label and tooltip for the scroll down button. Default value is 'Scroll down'. */
  scrollDownLabel?: string
  /** Info message to display at the top of the message archive */
  infoMessage?: string
  /** Loading icon to display while fetching historic messages. If not provided, a default spinner will be shown */
  loadingIcon?: ReactNode
  /** If true, disables auto-scroll functionality */
  disableAutoScroll?: boolean
  /** If true, disables the scroll down button */
  disableScrollButton?: boolean
}

/**
 The `MessageArchive` component uses `MessageCanvas` and `ElementRenderer` to render a list of messages. It serves as a
 container for individual message items, each encapsulated within a `MessageCanvas` for consistent styling and layout.
 Unlike the `MessageSpace` component, it does not support message sending functionality. Instead, it is designed to
 display archived messages in a read-only format.
 Do not include any components that require a WebSocket connection, such as `Prompts`, in the `supportedElements`.

 The `MessageArchive` component can combine update messages with the original message and render them as a single message.
 For this to work, the `updateId` of the update message must match the `updateId` of the original message, and the
 format of such messages should be prefixed with `update`.
 The messages other than the first, which have the updated data must also specify the `updateType` - append or replace.

 For example, if the format for plain text messages is configured as `TextFormat` in supportedElements, then for
 streaming text messages, the format to set would be `updateTextFormat`.

 Not all components support updates. Currently, only Text, MarkedMarkdown and VegaLiteViz support it.
 We are working to add support for others and welcome contributions.

 Note: For more information about the `getActionsComponent` and `getProfileComponent` fields, refer to the
 [MessageCanvas' docs](https://rustic-ai.github.io/rustic-ui-components/?path=/docs/rustic-ui-message-canvas-message-canvas--docs).
*/

export default function MessageArchive({
  scrollDownLabel = 'Scroll down',
  disableAutoScroll = false,
  disableScrollButton = false,
  ...props
}: MessageArchiveProps) {
  const scrollEndRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const timeoutRef = useRef<NodeJS.Timeout>(undefined)

  const [isScrolledToBottom, setIsScrolledToBottom] = useState(true)
  const [isScrolling, setIsScrolling] = useState(false)
  const scrollingTimeoutRef = useRef<NodeJS.Timeout>(undefined)
  const [isScrollButtonHidden, setIsScrollButtonHidden] =
    useState(!disableAutoScroll)
  const [areVideosLoaded, setAreVideosLoaded] = useState(false)
  const [chatMessages, setChatMessages] = useState<{
    [messageId: string]: Message[]
  }>({})
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string>('')
  const listItems = getListItems(chatMessages, props.groupMessages)
  const currentMessagesLength = listItems.length
  const hideScrollButtonDuration = 2000
  // The button stays hidden while the list is scrolling, and returns this long after it stops.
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

      setIsScrolledToBottom(
        targetBottom - bottomDistanceTolerance <= containerBottom
      )
    }
  }

  useEffect(
    () => () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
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

  function scrollDown() {
    if (getVideoStatus()) {
      const container = containerRef.current
      setAreVideosLoaded(true)
      if (container) {
        // Use setTimeout to delay smooth scrolling so that it can scroll to bottom
        setTimeout(() => {
          hideScrollButton()
          container.scrollTop = container.scrollHeight
          setIsScrolledToBottom(true)
        }, 0)
      }
    } else {
      setTimeout(scrollDown, 1)
    }
  }

  useEffect(() => {
    let messageDict: { [messageId: string]: Message[] } = {}
    props
      .getHistoricMessages()
      .then((messages) => {
        messages.forEach((message) => {
          const newMessageDict = getCombinedMessages(messageDict, message)
          messageDict = newMessageDict
        })
        setChatMessages(messageDict)
        setIsLoading(false)
      })
      .catch((error) => {
        const errorDetail = error.response?.data?.detail || error.response?.data
        setError(errorDetail || 'Failed to load messages')
        setIsLoading(false)
      })
  }, [props.getHistoricMessages])

  const { holdsInitialScroll } = useMessageAnchor(
    containerRef,
    props,
    !isLoading,
    () => scrollDown()
  )

  useEffect(() => {
    if (
      !isLoading &&
      chatMessages &&
      !disableAutoScroll &&
      !holdsInitialScroll()
    ) {
      scrollDown()
    }
  }, [isLoading, chatMessages, disableAutoScroll])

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
  }, [disableScrollButton, chatMessages])

  useEffect(() => {
    if (!disableAutoScroll && !holdsInitialScroll()) {
      scrollDown()
    }
  }, [areVideosLoaded, disableAutoScroll])

  function renderMessage(key: string, ref: Ref<HTMLDivElement> | null) {
    const messages = chatMessages[key]
    // The card is headed by the group's first message. A reply, if the group holds one, is named in the footer.
    const firstMessage = messages[0]
    const lastReply = messages.findLast(isReplyMessage)
    const inReplyTo = lastReply && {
      inReplyTo: firstMessage,
    }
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
          messages={messages}
          supportedElements={props.supportedElements}
        />
      </MessageCanvas>
    )
  }

  if (isLoading) {
    return (
      <Box className="rustic-message-archive-loading">
        {props.loadingIcon ? props.loadingIcon : <CircularProgress />}
      </Box>
    )
  } else {
    return (
      <Box className="rustic-message-archive" data-cy="message-archive">
        {props.infoMessage && !error && (
          <Alert severity="warning" data-cy="info-message">
            {props.infoMessage}
          </Alert>
        )}
        {error && <Alert severity="error">{error}</Alert>}
        <Box
          ref={containerRef}
          className="rustic-message-container"
          data-cy="message-container"
        >
          {listItems.map((item, index) => {
            const ref =
              index === currentMessagesLength - 1 ? scrollEndRef : null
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
                className="rustic-scroll-down-button rustic-scroll-down-button-compact"
                size="medium"
                onClick={scrollDown}
                aria-label={scrollDownLabel}
                title={scrollDownLabel}
                label={<Icon name="arrow_downward" />}
              />
            )}
        </Box>
      </Box>
    )
  }
}
