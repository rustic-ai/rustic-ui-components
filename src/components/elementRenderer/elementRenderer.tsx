import Typography from '@mui/material/Typography'
import React, { useMemo } from 'react'

import {
  type ComponentMap,
  type Message,
  type MessageData,
  type Sender,
  UpdateType,
  type WebSocketClient,
} from '../types'

export interface ElementRendererProps {
  sender?: Sender
  ws?: WebSocketClient
  messages: Message[]
  supportedElements: ComponentMap
}

interface ResolvedUpdates {
  baseData: MessageData
  updateType?: UpdateType
  updatedData?: MessageData[]
}

/**
 * Collapses the update messages so components only need to handle the two cases of the `Updates` contract:
 * - `Replace`: `updatedData` holds a single entry which replaces the original data.
 * - `Append`: every entry in `updatedData` is appended to the original data.
 *
 * Anything before the last replace is discarded. If appends follow that replace, the replacement becomes
 * the base data and only the appends after it are passed as `updatedData`.
 */
function resolveUpdates(messages: Message[]): ResolvedUpdates {
  const rootData = messages[0].data
  const updates = messages.slice(1).map((message) => message.data)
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
