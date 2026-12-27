import Typography from '@mui/material/Typography'
import React, { useMemo } from 'react'

import { isReplyMessage } from '../helper'
import {
  type ComponentMap,
  type Message,
  type MessageData,
  type Sender,
  UpdateType,
  type WebSocketClient,
} from '../types'

/** The format a layout is shown under, once the `update` prefix is removed. */
export const LAYOUT_FORMAT = 'LayoutFormat'

export interface ElementRendererProps {
  sender?: Sender
  ws?: WebSocketClient
  messages: Message[]
  supportedElements: ComponentMap
}

export interface ResolvedUpdates {
  baseData: MessageData
  updateType?: UpdateType
  updatedData?: MessageData[]
}

/**
 * Collapses the update messages so components only need to handle the two cases of the `Updates` contract:
 * - `Replace`: `updatedData` holds a single entry which replaces the original data.
 * - `Append`: every entry in `updatedData` is appended to the original data.
 *
 * Replies in the group are skipped: they are not updates.
 * Anything before the last replace is discarded. If appends follow that replace, the replacement becomes
 * the base data and only the appends after it are passed as `updatedData`.
 */
function resolveUpdates(messages: Message[]): ResolvedUpdates {
  const rootData = messages[0].data
  const updates = messages
    .slice(1)
    .filter((message) => !isReplyMessage(message))
    .map((message) => message.data)
  return resolveDataUpdates(rootData, updates)
}

/** The same as `resolveUpdates`, for data that didn't arrive as whole messages, such as a part of a layout. */
export function resolveDataUpdates(
  rootData: MessageData,
  updates: MessageData[]
): ResolvedUpdates {
  if (updates.length === 0) {
    return { baseData: rootData }
  }

  const lastReplaceIndex = updates.findLastIndex(
    (data) => data.updateType === UpdateType.Replace
  )
  if (lastReplaceIndex === -1) {
    return {
      baseData: rootData,
      updateType: UpdateType.Append,
      updatedData: updates,
    }
  }
  if (lastReplaceIndex === updates.length - 1) {
    return {
      baseData: rootData,
      updateType: UpdateType.Replace,
      updatedData: [updates[lastReplaceIndex]],
    }
  }
  return {
    baseData: { ...rootData, ...updates[lastReplaceIndex] },
    updateType: UpdateType.Append,
    updatedData: updates.slice(lastReplaceIndex + 1),
  }
}

const ElementRenderer = (props: ElementRendererProps) => {
  const rootMessage = props.messages[0]
  const { baseData, updateType, updatedData } = useMemo(
    () => resolveUpdates(props.messages),
    [props.messages]
  )

  const msgFormat = rootMessage.format.replace(/^update/, '')

  // A layout applies updates and replies to its own parts, so it gets the group as it arrived.
  if (msgFormat === LAYOUT_FORMAT && props.supportedElements[msgFormat]) {
    return React.createElement(props.supportedElements[msgFormat], {
      sender: props.sender,
      ws: props.ws,
      conversationId: rootMessage.conversationId,
      messages: props.messages,
      supportedElements: props.supportedElements,
    })
  }

  const MaybeElement = props.supportedElements[msgFormat]
  return (
    <>
      {MaybeElement ? (
        React.createElement(MaybeElement, {
          sender: props.sender,
          ws: props.ws,
          messageId: rootMessage.id,
          conversationId: rootMessage.conversationId,
          ...baseData,
          ...(updatedData && { updateType, updatedData }),
        })
      ) : (
        <Typography variant="body2">
          Unsupported element format: {msgFormat}
        </Typography>
      )}
    </>
  )
}

export default ElementRenderer
